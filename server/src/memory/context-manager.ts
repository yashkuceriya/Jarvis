import type Anthropic from '@anthropic-ai/sdk';
import { searchMemory, listAllMemories } from './semantic-memory.js';
import { getPreferences, preferencesToPromptRules } from './preference-policy.js';
import { getRecentSessions, getSessionHistory } from './conversation-store.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('context-manager');

/**
 * Maximum conversation history messages before compressing.
 * Each turn = 1 user + 1 assistant = 2 messages.
 * 30 messages ≈ 15 turns — enough for detailed conversation, small enough for token budget.
 */
const MAX_HISTORY_MESSAGES = 30;

/**
 * Number of recent session summaries to load for cross-session continuity.
 */
const RECENT_SESSIONS_LIMIT = 5;

/**
 * Max memories to include in context.
 */
const MAX_MEMORY_RESULTS = 8;

export interface LoadedContext {
  memoryContext: string | undefined;
  preferences: string[] | undefined;
}

/**
 * Loads user's semantic memories relevant to the current query,
 * plus recent session summaries for cross-session continuity.
 */
export async function loadMemoryContext(
  userId: string | undefined,
  currentQuery: string
): Promise<string | undefined> {
  if (!userId) return undefined;

  try {
    const parts: string[] = [];

    // 1. Search for memories relevant to current query
    const relevant = await searchMemory(userId, currentQuery, MAX_MEMORY_RESULTS);
    if (relevant.length > 0) {
      const memoryLines = relevant.map(m => {
        const age = getAge(m.createdAt);
        return `[${m.category}] ${m.content} (${age})`;
      });
      parts.push('Relevant memories:\n' + memoryLines.join('\n'));
    }

    // 2. Load recent session summaries for continuity
    const recentSessions = await getRecentSessions(userId, RECENT_SESSIONS_LIMIT);
    const summaries = recentSessions
      .filter(s => s.summary)
      .map(s => {
        const age = getAge(s.started_at.toISOString());
        return `[${age}] ${s.summary}`;
      });

    if (summaries.length > 0) {
      parts.push('Recent conversation summaries:\n' + summaries.join('\n'));
    }

    if (parts.length === 0) return undefined;

    log.info({ userId, memories: relevant.length, summaries: summaries.length }, 'Context loaded');
    return parts.join('\n\n');
  } catch (err) {
    log.warn({ err, userId }, 'Failed to load memory context (continuing without)');
    return undefined;
  }
}

/**
 * Loads user preferences as prompt rules.
 */
export async function loadPreferences(userId: string | undefined): Promise<string[] | undefined> {
  if (!userId) return undefined;

  try {
    const prefs = await getPreferences(userId);
    if (prefs.length === 0) return undefined;

    log.info({ userId, count: prefs.length }, 'Preferences loaded');
    return preferencesToPromptRules(prefs);
  } catch (err) {
    log.warn({ err, userId }, 'Failed to load preferences (continuing without)');
    return undefined;
  }
}

/**
 * Loads both memory context and preferences in parallel.
 */
export async function loadFullContext(
  userId: string | undefined,
  currentQuery: string
): Promise<LoadedContext> {
  const [memoryContext, preferences] = await Promise.all([
    loadMemoryContext(userId, currentQuery),
    loadPreferences(userId),
  ]);
  return { memoryContext, preferences };
}

/**
 * Compresses conversation history when it exceeds MAX_HISTORY_MESSAGES.
 * Strategy: Keep the first 2 messages (initial context) and the last N messages.
 * Middle messages are compressed into a summary message.
 */
export function compressHistory(
  history: Anthropic.MessageParam[]
): Anthropic.MessageParam[] {
  if (history.length <= MAX_HISTORY_MESSAGES) return history;

  const keepRecent = 20; // Keep last 20 messages (10 turns)
  const keepEarly = 2;   // Keep first exchange for context

  const early = history.slice(0, keepEarly);
  const middle = history.slice(keepEarly, history.length - keepRecent);
  const recent = history.slice(history.length - keepRecent);

  // Summarize the middle section
  const middleSummary = middle
    .filter(m => typeof m.content === 'string')
    .map(m => `${m.role}: ${(m.content as string).slice(0, 100)}`)
    .join(' | ');

  const compressed: Anthropic.MessageParam[] = [
    ...early,
    {
      role: 'user',
      content: `[Earlier in this conversation, we discussed: ${middleSummary.slice(0, 500)}]`,
    },
    { role: 'assistant', content: 'Got it, I remember our earlier discussion.' },
    ...recent,
  ];

  log.info({
    original: history.length,
    compressed: compressed.length,
    dropped: middle.length,
  }, 'Conversation history compressed');

  return compressed;
}

function getAge(isoDate: string): string {
  const ms = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
