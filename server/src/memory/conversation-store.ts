import { query } from '../db/connection.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('conversation-store');

export interface ConversationEntry {
  sessionId: string;
  role: string;
  content: string;
  toolName?: string;
  toolCallId?: string;
  toolInput?: Record<string, unknown>;
  latencyMs?: number;
}

export async function createSessionRecord(sessionId: string, userId?: string): Promise<void> {
  await query(
    'INSERT INTO sessions (id, user_id) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
    [sessionId, userId]
  );
}

export async function endSessionRecord(sessionId: string, summary?: string): Promise<void> {
  await query(
    'UPDATE sessions SET ended_at = NOW(), summary = $2 WHERE id = $1',
    [sessionId, summary]
  );
}

export async function storeMessage(entry: ConversationEntry): Promise<number> {
  const result = await query(
    `INSERT INTO conversation_messages (session_id, role, content, tool_name, tool_call_id, tool_input, latency_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      entry.sessionId,
      entry.role,
      entry.content,
      entry.toolName ?? null,
      entry.toolCallId ?? null,
      entry.toolInput ? JSON.stringify(entry.toolInput) : null,
      entry.latencyMs ?? null,
    ]
  );
  if (!result.rows?.[0]?.id) {
    throw new Error('Failed to store message: no rows returned');
  }
  return result.rows[0].id;
}

export async function storeToolTrace(
  sessionId: string,
  messageId: number | null,
  toolName: string,
  input: Record<string, unknown>,
  output: string,
  evidenceUrl: string | undefined,
  durationMs: number,
  success: boolean,
  error?: string
): Promise<void> {
  await query(
    `INSERT INTO tool_traces (session_id, message_id, tool_name, input, output, evidence_url, duration_ms, success, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [sessionId, messageId, toolName, JSON.stringify(input), output, evidenceUrl, durationMs, success, error]
  );
}

export async function getSessionHistory(sessionId: string): Promise<ConversationEntry[]> {
  const result = await query(
    `SELECT session_id, role, content, tool_name, tool_call_id, tool_input, latency_ms
     FROM conversation_messages WHERE session_id = $1 ORDER BY created_at`,
    [sessionId]
  );
  return result.rows.map(row => ({
    sessionId: row.session_id,
    role: row.role,
    content: row.content,
    toolName: row.tool_name,
    toolCallId: row.tool_call_id,
    toolInput: row.tool_input,
    latencyMs: row.latency_ms,
  }));
}

export async function getRecentSessions(userId: string, limit = 10) {
  const result = await query(
    `SELECT id, started_at, ended_at, summary FROM sessions
     WHERE user_id = $1 ORDER BY started_at DESC LIMIT $2`,
    [userId, limit]
  );
  return result.rows;
}
