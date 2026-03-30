import type { IncomingMessage, ServerResponse } from 'http';
import { getMetrics } from '../observability/metrics.js';
import { query } from '../db/connection.js';
import { listAllMemories, deleteMemory } from '../memory/semantic-memory.js';
import { getPreferences, addPreference, removePreference } from '../memory/preference-policy.js';
import { healthCheck } from '../db/connection.js';
import { redisHealthCheck } from '../db/redis.js';
import { createChildLogger } from '../observability/logger.js';
import { config } from '../config.js';

const log = createChildLogger('api');

function json(res: ServerResponse, status: number, data: unknown) {
  // CORS is now handled at the server level in index.ts
  if (!res.headersSent) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
  }
  res.end(JSON.stringify(data));
}

function parseUrl(url: string): { path: string; params: string[] } {
  const [fullPath] = url.split('?');
  const parts = fullPath.split('/').filter(Boolean);
  return { path: fullPath, params: parts };
}

const MAX_BODY_SIZE = 64 * 1024; // 64KB

async function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY_SIZE) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => resolve(body));
  });
}

function parseJsonBody(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const method = req.method || 'GET';
  const { path, params } = parseUrl(req.url || '/');

  // --- Liveness Probe (Kubernetes) ---
  if (path === '/live') {
    json(res, 200, { status: 'alive' });
    return true;
  }

  // --- Readiness Probe (Kubernetes) ---
  if (path === '/ready') {
    const dbOk = await healthCheck().catch(() => false);
    const redisOk = await redisHealthCheck().catch(() => false);
    const status = dbOk && redisOk ? 200 : 503;
    json(res, status, { status: status === 200 ? 'ready' : 'not_ready', database: dbOk, redis: redisOk });
    return true;
  }

  // --- Health (detailed) ---
  if (path === '/health') {
    const dbOk = await healthCheck().catch(() => false);
    const redisOk = await redisHealthCheck().catch(() => false);
    json(res, 200, {
      status: 'ok',
      uptime: process.uptime(),
      services: { database: dbOk, redis: redisOk },
    });
    return true;
  }

  // --- Metrics ---
  if (path === '/api/metrics') {
    const metrics = await getMetrics();
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(metrics);
    return true;
  }

  // --- Status (API key presence check) ---
  // GET /api/status
  if (path === '/api/status' && method === 'GET') {
    json(res, 200, {
      anthropic: !!config.anthropicApiKey,
      deepgram: !!config.deepgramApiKey,
      elevenlabs: !!config.elevenlabsApiKey,
      github: !!config.githubToken,
      openai: !!config.openaiApiKey,
      demoMode: !config.anthropicApiKey,
    });
    return true;
  }

  // --- Sessions ---
  // GET /api/sessions
  if (path === '/api/sessions' && method === 'GET') {
    const result = await query(
      'SELECT id, user_id, started_at, ended_at, summary FROM sessions ORDER BY started_at DESC LIMIT 50'
    );
    json(res, 200, { sessions: result.rows });
    return true;
  }

  // GET /api/sessions/:id
  if (params[0] === 'api' && params[1] === 'sessions' && params[2] && !params[3] && method === 'GET') {
    const sessionId = params[2];
    const sessionResult = await query('SELECT * FROM sessions WHERE id = $1', [sessionId]);
    if (sessionResult.rows.length === 0) {
      json(res, 404, { error: 'Session not found' });
      return true;
    }
    const messages = await query(
      'SELECT * FROM conversation_messages WHERE session_id = $1 ORDER BY created_at', [sessionId]
    );
    json(res, 200, { session: sessionResult.rows[0], messages: messages.rows });
    return true;
  }

  // GET /api/sessions/:id/transcript
  if (params[0] === 'api' && params[1] === 'sessions' && params[2] && params[3] === 'transcript' && method === 'GET') {
    const sessionId = params[2];
    const messages = await query(
      `SELECT role, content, created_at FROM conversation_messages
       WHERE session_id = $1 AND role IN ('user', 'assistant')
       ORDER BY created_at`, [sessionId]
    );
    const transcript = messages.rows.map((m: any) =>
      `[${new Date(m.created_at).toLocaleTimeString()}] ${m.role}: ${m.content}`
    ).join('\n');
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(transcript);
    return true;
  }

  // --- Memory ---
  // GET /api/memory/:userId
  if (params[0] === 'api' && params[1] === 'memory' && params[2] && !params[3] && method === 'GET') {
    const userId = params[2];
    try {
      const memories = await listAllMemories(userId);
      json(res, 200, { memories });
    } catch {
      json(res, 200, { memories: [], note: 'Embedding API not configured' });
    }
    return true;
  }

  // DELETE /api/memory/:userId/:memoryId
  if (params[0] === 'api' && params[1] === 'memory' && params[2] && params[3] && method === 'DELETE') {
    const memoryId = params[3];
    await deleteMemory(memoryId);
    json(res, 200, { deleted: true });
    return true;
  }

  // --- Preferences ---
  // GET /api/preferences/:userId
  if (params[0] === 'api' && params[1] === 'preferences' && params[2] && !params[3] && method === 'GET') {
    const userId = params[2];
    const prefs = await getPreferences(userId);
    json(res, 200, { preferences: prefs });
    return true;
  }

  // POST /api/preferences/:userId
  if (params[0] === 'api' && params[1] === 'preferences' && params[2] && !params[3] && method === 'POST') {
    const userId = params[2];
    const body = parseJsonBody(await readBody(req));
    if (!body || !body.rule) {
      json(res, 400, { error: 'Missing "rule" field' });
      return true;
    }
    const id = await addPreference(userId, body.rule, body.priority || 0);
    json(res, 201, { id, rule: body.rule });
    return true;
  }

  // DELETE /api/preferences/:userId/:prefId
  if (params[0] === 'api' && params[1] === 'preferences' && params[2] && params[3] && method === 'DELETE') {
    const prefId = params[3];
    await removePreference(prefId);
    json(res, 200, { deleted: true });
    return true;
  }

  return false; // Not handled
}
