import type Anthropic from '@anthropic-ai/sdk';

export interface ToolContext {
  sessionId: string;
  abortSignal: AbortSignal;
  emitWorkingCue: () => void;
}

export interface ToolResult {
  content: string;
  evidence?: string;
  freshness?: { fetchedAt: string; ttlSeconds: number };
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Anthropic.Tool['input_schema'];
  timeoutMs: number;
  handler: (input: Record<string, unknown>, ctx: ToolContext) => Promise<ToolResult>;
}
