import pg from 'pg';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('db');

const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  log.error({ err }, 'Unexpected pool error');
});

export async function query(text: string, params?: any[]): Promise<pg.QueryResult> {
  const start = Date.now();
  const result = await pool.query(text, params);
  const duration = Date.now() - start;
  log.debug({ query: text.slice(0, 80), duration, rows: result.rowCount }, 'Query executed');
  return result;
}

export async function getClient(): Promise<pg.PoolClient> {
  return pool.connect();
}

export async function healthCheck(): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

export { pool };
