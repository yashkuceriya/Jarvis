import { query } from '../db/connection.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('preferences');

export interface UserPreference {
  id: string;
  rule: string;
  priority: number;
}

export async function getPreferences(userId: string): Promise<UserPreference[]> {
  const result = await query(
    `SELECT id, rule, priority FROM user_preferences
     WHERE user_id = $1 AND active = true
     ORDER BY priority DESC`,
    [userId]
  );

  return result.rows.map(row => ({
    id: String(row.id),
    rule: row.rule,
    priority: row.priority,
  }));
}

export async function addPreference(
  userId: string,
  rule: string,
  priority = 0,
  sourceSession?: string
): Promise<string> {
  const result = await query(
    `INSERT INTO user_preferences (user_id, rule, priority, source_session)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [userId, rule, priority, sourceSession ?? null]
  );
  log.info({ userId, rule }, 'Preference added');
  return String(result.rows[0].id);
}

export async function removePreference(prefId: string): Promise<void> {
  await query(
    'UPDATE user_preferences SET active = false WHERE id = $1',
    [prefId]
  );
}

export function preferencesToPromptRules(prefs: UserPreference[]): string[] {
  return prefs.map(p => p.rule);
}
