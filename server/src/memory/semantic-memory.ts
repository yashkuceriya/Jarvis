import { query } from '../db/connection.js';
import { generateEmbedding } from './embedding-client.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('semantic-memory');

export interface MemoryEntry {
  id: string;
  userId: string;
  content: string;
  category: 'fact' | 'preference' | 'summary' | 'context';
  sourceSession?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export async function storeMemory(
  userId: string,
  content: string,
  category: 'fact' | 'preference' | 'summary' | 'context',
  sourceSession?: string,
  metadata?: Record<string, unknown>
): Promise<string> {
  const embedding = await generateEmbedding(content);
  const embeddingStr = `[${embedding.join(',')}]`;

  const result = await query(
    `INSERT INTO semantic_memory (user_id, content, category, embedding, source_session, metadata)
     VALUES ($1, $2, $3, $4::vector, $5, $6) RETURNING id`,
    [userId, content, category, embeddingStr, sourceSession ?? null, JSON.stringify(metadata ?? {})]
  );

  log.info({ userId, category, id: result.rows[0].id }, 'Memory stored');
  return String(result.rows[0].id);
}

export async function searchMemory(
  userId: string,
  queryText: string,
  limit = 5
): Promise<MemoryEntry[]> {
  const embedding = await generateEmbedding(queryText);
  const embeddingStr = `[${embedding.join(',')}]`;

  const result = await query(
    `SELECT id, user_id, content, category, source_session, metadata, created_at,
            1 - (embedding <=> $3::vector) AS similarity
     FROM semantic_memory
     WHERE user_id = $1 AND (expires_at IS NULL OR expires_at > NOW())
     ORDER BY embedding <=> $3::vector
     LIMIT $2`,
    [userId, limit, embeddingStr]
  );

  return result.rows.map(row => ({
    id: String(row.id),
    userId: row.user_id,
    content: row.content,
    category: row.category,
    sourceSession: row.source_session,
    metadata: row.metadata,
    createdAt: row.created_at.toISOString(),
  }));
}

export async function listAllMemories(userId: string): Promise<MemoryEntry[]> {
  const result = await query(
    `SELECT id, user_id, content, category, source_session, metadata, created_at
     FROM semantic_memory
     WHERE user_id = $1 AND (expires_at IS NULL OR expires_at > NOW())
     ORDER BY created_at DESC`,
    [userId]
  );

  return result.rows.map(row => ({
    id: String(row.id),
    userId: row.user_id,
    content: row.content,
    category: row.category,
    sourceSession: row.source_session,
    metadata: row.metadata,
    createdAt: row.created_at.toISOString(),
  }));
}

export async function deleteMemory(memoryId: string): Promise<void> {
  await query('DELETE FROM semantic_memory WHERE id = $1', [memoryId]);
}
