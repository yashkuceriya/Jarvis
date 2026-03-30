#!/usr/bin/env npx tsx

// Seed default preference policies for testing

import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://jarvis:jarvis@localhost:5432/jarvis',
});

const DEFAULT_PREFERENCES = [
  { rule: 'Keep responses concise and suitable for voice output', priority: 10 },
  { rule: 'Always include data freshness timestamps when reporting data', priority: 5 },
  { rule: 'When unsure, say "I don\'t know" rather than guessing', priority: 10 },
];

async function seed() {
  const userId = process.argv[2] || 'default';
  console.log(`Seeding preferences for user: ${userId}`);

  for (const pref of DEFAULT_PREFERENCES) {
    await pool.query(
      `INSERT INTO user_preferences (user_id, rule, priority)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [userId, pref.rule, pref.priority]
    );
    console.log(`  Added: ${pref.rule}`);
  }

  console.log('Done.');
  await pool.end();
}

seed().catch(console.error);
