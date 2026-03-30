#!/usr/bin/env npx tsx

import { createSessionRecord, endSessionRecord, storeMessage, getSessionHistory } from '../server/src/memory/conversation-store.js';
import { addPreference, getPreferences } from '../server/src/memory/preference-policy.js';
import { pool } from '../server/src/db/connection.js';

async function test() {
  const sid = 'test-session-001';
  const userId = 'test-user';

  console.log('=== DB Integration Test ===\n');

  // 1. Create session
  await createSessionRecord(sid, userId);
  console.log('[PASS] Session created');

  // 2. Store messages
  const id1 = await storeMessage({ sessionId: sid, role: 'user', content: 'Hello Jarvis' });
  const id2 = await storeMessage({ sessionId: sid, role: 'assistant', content: 'Hey there! How can I help?' });
  const id3 = await storeMessage({
    sessionId: sid,
    role: 'tool_call',
    content: 'Calling github_list_prs',
    toolName: 'github_list_prs',
    toolCallId: 'tc_001',
    toolInput: { owner: 'test', repo: 'repo' },
  });
  console.log(`[PASS] 3 messages stored (IDs: ${id1}, ${id2}, ${id3})`);

  // 3. Retrieve history
  const history = await getSessionHistory(sid);
  console.log(`[PASS] History retrieved: ${history.length} entries`);
  if (history.length !== 3) throw new Error(`Expected 3 entries, got ${history.length}`);

  // 4. End session
  await endSessionRecord(sid, 'Test session about PRs');
  console.log('[PASS] Session ended with summary');

  // 5. Test preferences
  const prefId = await addPreference(userId, 'Always use metric units', 5, sid);
  await addPreference(userId, 'Keep responses concise', 10, sid);
  console.log(`[PASS] 2 preferences stored (first ID: ${prefId})`);

  const prefs = await getPreferences(userId);
  console.log(`[PASS] Preferences retrieved: ${prefs.length} entries`);
  if (prefs.length !== 2) throw new Error(`Expected 2 prefs, got ${prefs.length}`);
  console.log(`  - "${prefs[0].rule}" (priority: ${prefs[0].priority})`);
  console.log(`  - "${prefs[1].rule}" (priority: ${prefs[1].priority})`);

  // 6. Redis connectivity
  const { getRedis } = await import('../server/src/db/redis.js');
  const redis = getRedis();
  await redis.set('test:key', 'jarvis-alive');
  const val = await redis.get('test:key');
  if (val !== 'jarvis-alive') throw new Error('Redis read/write failed');
  await redis.del('test:key');
  console.log('[PASS] Redis read/write works');

  // Cleanup test data
  await pool.query('DELETE FROM conversation_messages WHERE session_id = $1', [sid]);
  await pool.query('DELETE FROM user_preferences WHERE user_id = $1', [userId]);
  await pool.query('DELETE FROM sessions WHERE id = $1', [sid]);
  console.log('\n[CLEANUP] Test data removed');

  console.log('\n=== All DB tests passed! ===');
  await pool.end();
  await redis.quit();
  process.exit(0);
}

test().catch(e => {
  console.error('\n[FAIL]', e.message);
  process.exit(1);
});
