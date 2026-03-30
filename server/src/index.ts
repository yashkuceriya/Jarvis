import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { ConnectionHandler } from './ws/connection-handler.js';
import { handleRequest } from './api/routes.js';
import { createChildLogger } from './observability/logger.js';
import { toolRegistry } from './tools/registry.js';
import { githubTools } from './tools/github/github-tool.js';
import { githubDryRunPR } from './tools/github/pr-builder.js';
import { dataTools } from './tools/data-api/data-tool.js';
import { memoryTools } from './tools/memory/memory-tool.js';
import { utilityTools } from './tools/utility/utility-tools.js';
import { pool } from './db/connection.js';

const log = createChildLogger('server');

// --- Tool Registration ---
for (const tool of githubTools) toolRegistry.register(tool);
toolRegistry.register(githubDryRunPR);
for (const tool of dataTools) toolRegistry.register(tool);
for (const tool of memoryTools) toolRegistry.register(tool);
for (const tool of utilityTools) toolRegistry.register(tool);
log.info({ tools: toolRegistry.listTools() }, 'Tools registered');

// --- Allowed Origins ---
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:4173,http://localhost:3131').split(',').map(s => s.trim());

// --- HTTP Server ---
const server = createServer(async (req, res) => {
  // CORS headers
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else if (config.nodeEnv === 'development') {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const handled = await handleRequest(req, res);
    if (!handled) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    }
  } catch (err: any) {
    log.error({ err, url: req.url }, 'Request error');
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal server error' }));
    }
  }
});

server.setTimeout(30000); // 30s request timeout

// --- WebSocket Server ---
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  // Origin validation in production
  if (config.nodeEnv === 'production') {
    const origin = req.headers.origin;
    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
      log.warn({ origin }, 'Rejected WebSocket from unauthorized origin');
      ws.close(1008, 'Unauthorized origin');
      return;
    }
  }

  const clientIp = req.socket.remoteAddress;
  log.info({ clientIp }, 'New WebSocket connection');
  new ConnectionHandler(ws);
});

wss.on('error', (err) => {
  log.error({ err }, 'WebSocket server error');
});

// --- Start ---
server.listen(config.port, () => {
  log.info({
    port: config.port,
    env: config.nodeEnv,
    tools: toolRegistry.listTools().length,
  }, `Jarvis server listening on port ${config.port}`);
});

// --- Graceful Shutdown ---
const SHUTDOWN_TIMEOUT = 15000;
let shuttingDown = false;

async function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info({ signal }, 'Graceful shutdown initiated');

  // Stop accepting new connections
  server.close();

  // Close all WebSocket clients
  for (const client of wss.clients) {
    client.close(1001, 'Server shutting down');
  }
  wss.close();

  // Close database pool
  try {
    await pool.end();
    log.info('Database pool closed');
  } catch (err) {
    log.error({ err }, 'Error closing database pool');
  }

  log.info('Shutdown complete');
  process.exit(0);
}

// Force exit after timeout
function forceExit() {
  if (shuttingDown) {
    log.warn('Graceful shutdown timeout, forcing exit');
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  setTimeout(forceExit, SHUTDOWN_TIMEOUT);
  gracefulShutdown('SIGTERM');
});
process.on('SIGINT', () => {
  setTimeout(forceExit, SHUTDOWN_TIMEOUT);
  gracefulShutdown('SIGINT');
});

// --- Uncaught Exception Handlers ---
process.on('uncaughtException', (err) => {
  log.fatal({ err }, 'Uncaught exception — shutting down');
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  log.fatal({ reason }, 'Unhandled promise rejection');
  // Don't exit — log and continue, but in production you may want to exit
  if (config.nodeEnv === 'production') {
    process.exit(1);
  }
});
