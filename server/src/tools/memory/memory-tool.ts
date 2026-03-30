import type { ToolDefinition } from '../base-tool.js';
import { storeMemory, searchMemory, listAllMemories } from '../../memory/semantic-memory.js';
import { addPreference } from '../../memory/preference-policy.js';

export const memoryRecall: ToolDefinition = {
  name: 'memory_recall',
  description: 'Search your memory for information relevant to a query. Use this when the user asks something that might relate to past conversations or stored facts.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      query: { type: 'string', description: 'What to search for in memory' },
      user_id: { type: 'string', description: 'User ID to search memories for' },
    },
    required: ['query', 'user_id'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { query, user_id } = input as { query: string; user_id: string };
    const results = await searchMemory(user_id, query, 5);

    if (results.length === 0) {
      return { content: 'No relevant memories found.' };
    }

    const formatted = results.map(r =>
      `[${r.category}] ${r.content} (stored: ${new Date(r.createdAt).toLocaleDateString()})`
    ).join('\n');

    return { content: `Found ${results.length} relevant memories:\n${formatted}` };
  },
};

export const memoryWhatDoYouRemember: ToolDefinition = {
  name: 'memory_what_do_you_remember',
  description: 'List all stored facts, preferences, and summaries about the user. Use this when the user asks "what do you remember about me?"',
  inputSchema: {
    type: 'object' as const,
    properties: {
      user_id: { type: 'string', description: 'User ID' },
    },
    required: ['user_id'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { user_id } = input as { user_id: string };
    const memories = await listAllMemories(user_id);

    if (memories.length === 0) {
      return { content: 'I don\'t have any stored memories about you yet.' };
    }

    const byCategory = {
      preference: memories.filter(m => m.category === 'preference'),
      fact: memories.filter(m => m.category === 'fact'),
      summary: memories.filter(m => m.category === 'summary'),
      context: memories.filter(m => m.category === 'context'),
    };

    let content = '';
    if (byCategory.preference.length > 0) {
      content += `Preferences:\n${byCategory.preference.map(m => `- ${m.content}`).join('\n')}\n\n`;
    }
    if (byCategory.fact.length > 0) {
      content += `Facts:\n${byCategory.fact.map(m => `- ${m.content}`).join('\n')}\n\n`;
    }
    if (byCategory.summary.length > 0) {
      content += `Past conversations:\n${byCategory.summary.map(m => `- ${m.content}`).join('\n')}\n\n`;
    }

    return { content: content.trim() };
  },
};

export const memoryStoreFact: ToolDefinition = {
  name: 'memory_store_fact',
  description: 'Store a fact or preference that the user explicitly asks you to remember. Use this when the user says "remember that..." or "I prefer..."',
  inputSchema: {
    type: 'object' as const,
    properties: {
      user_id: { type: 'string', description: 'User ID' },
      content: { type: 'string', description: 'The fact or preference to remember' },
      category: {
        type: 'string',
        enum: ['fact', 'preference'],
        description: 'Whether this is a factual detail or a preference/constraint',
      },
      session_id: { type: 'string', description: 'Current session ID for provenance' },
    },
    required: ['user_id', 'content', 'category'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { user_id, content, category, session_id } = input as any;

    if (category === 'preference') {
      // Store as both semantic memory and preference policy
      await storeMemory(user_id, content, 'preference', session_id);
      await addPreference(user_id, content, 0, session_id);
      return { content: `I'll remember your preference: "${content}"` };
    }

    await storeMemory(user_id, content, 'fact', session_id);
    return { content: `Got it, I'll remember: "${content}"` };
  },
};

export const memoryTools: ToolDefinition[] = [
  memoryRecall,
  memoryWhatDoYouRemember,
  memoryStoreFact,
];
