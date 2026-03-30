import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { storeMemory } from './semantic-memory.js';
import { getSessionHistory } from './conversation-store.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('summarizer');

const client = new Anthropic({ apiKey: config.anthropicApiKey });

export async function summarizeSession(sessionId: string, userId: string): Promise<string | null> {
  const history = await getSessionHistory(sessionId);
  if (history.length < 2) return null;

  const transcript = history
    .map(h => `${h.role}: ${h.content}`)
    .join('\n')
    .slice(0, 4000); // limit context

  try {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      system: 'Summarize this conversation in 2-3 sentences. Also extract any key facts or preferences the user stated. Format: SUMMARY: <summary>\nFACTS: <comma-separated facts or "none">',
      messages: [{ role: 'user', content: transcript }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';

    // Parse summary and facts
    const summaryMatch = text.match(/SUMMARY:\s*(.+?)(?=\nFACTS:|$)/s);
    const factsMatch = text.match(/FACTS:\s*(.+)/s);

    const summary = summaryMatch?.[1]?.trim() || text;
    const factsStr = factsMatch?.[1]?.trim();

    // Store summary as semantic memory
    await storeMemory(userId, summary, 'summary', sessionId);

    // Store individual facts
    if (factsStr && factsStr.toLowerCase() !== 'none') {
      const facts = factsStr.split(',').map(f => f.trim()).filter(Boolean);
      for (const fact of facts) {
        await storeMemory(userId, fact, 'fact', sessionId);
      }
    }

    log.info({ sessionId, summaryLength: summary.length }, 'Session summarized');
    return summary;
  } catch (err) {
    log.error({ err, sessionId }, 'Failed to summarize session');
    return null;
  }
}
