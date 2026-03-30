import type Anthropic from '@anthropic-ai/sdk';
import { nanoid } from 'nanoid';
import { LatencyTracker } from '../observability/latency-tracker.js';

export interface SessionState {
  id: string;
  userId?: string;
  conversationHistory: Anthropic.MessageParam[];
  latencyTracker: LatencyTracker;
  createdAt: Date;
  abortController: AbortController;
}

export function createSession(sessionId?: string, userId?: string): SessionState {
  return {
    id: sessionId || nanoid(),
    userId,
    conversationHistory: [],
    latencyTracker: new LatencyTracker(),
    createdAt: new Date(),
    abortController: new AbortController(),
  };
}

export function addUserMessage(session: SessionState, text: string) {
  session.conversationHistory.push({ role: 'user', content: text });
}

export function addAssistantMessage(session: SessionState, text: string) {
  session.conversationHistory.push({ role: 'assistant', content: text });
}

export function addAssistantToolUse(
  session: SessionState,
  content: Anthropic.ContentBlockParam[]
) {
  session.conversationHistory.push({ role: 'assistant', content });
}

export function addToolResult(
  session: SessionState,
  toolUseId: string,
  result: string
) {
  session.conversationHistory.push({
    role: 'user',
    content: [{ type: 'tool_result', tool_use_id: toolUseId, content: result }],
  });
}

export function markInterrupted(session: SessionState) {
  const last = session.conversationHistory[session.conversationHistory.length - 1];
  if (last?.role === 'assistant' && typeof last.content === 'string') {
    last.content += ' [interrupted]';
  }
}
