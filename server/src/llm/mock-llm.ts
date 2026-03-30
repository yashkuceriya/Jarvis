import type Anthropic from '@anthropic-ai/sdk';
import type { LLMEvent } from './claude-client.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('mock-llm');

// Simulates Claude streaming responses for demo/testing without an API key.
// Responds to common queries with canned answers, streamed word-by-word.

const RESPONSES: Record<string, string> = {
  default: "I'm Jarvis, your voice assistant. I'm running in demo mode right now, so I'm using simulated responses. Once you configure your API keys, I'll be able to help you with real queries about your GitHub repos, data pipelines, and more.",
  hello: "Hey there! I'm doing great, thanks for asking. I'm currently running in demo mode. What would you like to try?",
  pull_request: "In demo mode, I can't query GitHub directly. But once configured, I'll check open PRs, show diffs, list reviewers, and even help draft new PRs. Try saying 'what PRs are open on owner/repo' after adding your GitHub token.",
  deployment: "I'd normally check your Data API for deployment status, but I'm in demo mode. Once you set your DATA_API_BASE_URL, I'll fetch live data with freshness timestamps, like 'Data as of 14:32:10, next refresh in 45 seconds.'",
  remember: "In demo mode, I don't have database access for persistent memory. Once PostgreSQL is running, I'll store facts, preferences, and conversation summaries. You'll be able to ask 'what do you remember about me?' anytime.",
  preference: "I've noted that preference! In production mode, this would be stored in the database and enforced in all future conversations. I'd also add it to my preference policy layer so it's checked before every response.",
  changed: "I'd normally check your GitHub repos and Data API for recent changes. In demo mode, I'll simulate: there were 3 new PRs merged yesterday, 2 open issues flagged as high priority, and the data pipeline had a brief hiccup at 03:00 UTC but recovered automatically.",
};

function matchResponse(transcript: string): string {
  const lower = transcript.toLowerCase();
  if (lower.includes('hello') || lower.includes('how are you')) return RESPONSES.hello;
  if (lower.includes('pull request') || lower.includes('pr')) return RESPONSES.pull_request;
  if (lower.includes('deploy') || lower.includes('status')) return RESPONSES.deployment;
  if (lower.includes('remember about')) return RESPONSES.remember;
  if (lower.includes('remember') || lower.includes('prefer')) return RESPONSES.preference;
  if (lower.includes('change') || lower.includes('yesterday')) return RESPONSES.changed;
  return RESPONSES.default;
}

export class MockClaudeClient {
  async *streamResponse(
    _systemPrompt: string,
    messages: Anthropic.MessageParam[],
    _tools: Anthropic.Tool[],
    abortSignal: AbortSignal
  ): AsyncGenerator<LLMEvent> {
    // Get the last user message
    const lastMsg = messages[messages.length - 1];
    const userText = typeof lastMsg?.content === 'string'
      ? lastMsg.content
      : '';

    log.info({ userText: userText.slice(0, 80) }, 'Mock LLM responding');

    const response = matchResponse(userText);
    const words = response.split(' ');

    // Stream word-by-word with realistic delays
    for (let i = 0; i < words.length; i++) {
      if (abortSignal.aborted) break;

      const word = (i === 0 ? '' : ' ') + words[i];
      yield { type: 'text_delta', text: word };

      // Simulate token generation time (30-80ms per token)
      await sleep(30 + Math.random() * 50);
    }

    yield {
      type: 'done',
      stopReason: 'end_turn',
      usage: { inputTokens: userText.length, outputTokens: response.length },
    };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
