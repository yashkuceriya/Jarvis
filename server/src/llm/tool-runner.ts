import type Anthropic from '@anthropic-ai/sdk';
import type { ServerMessage } from '@jarvis/shared';
import { ClaudeClient, type LLMEvent } from './claude-client.js';
import { buildPrompt } from './prompt-builder.js';
import { TruthGuard, type EvidenceEntry } from './truth-guard.js';
import { toolRegistry } from '../tools/registry.js';
import { addAssistantMessage, addAssistantToolUse, addToolResult, type SessionState } from '../orchestrator/session.js';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';
import { groundedResponses, ungroundedResponses, preferenceViolations } from '../observability/metrics.js';

const log = createChildLogger('tool-runner');

export interface ToolRunnerCallbacks {
  onTextDelta: (delta: string, snapshot: string) => void;
  onToolStart: (toolName: string, toolCallId: string) => void;
  onToolResult: (toolCallId: string, summary: string, durationMs: number) => void;
  onWorkingCue: (action: 'start' | 'stop') => void;
  onDone: (fullText: string) => void;
}

export async function runToolLoop(
  session: SessionState,
  callbacks: ToolRunnerCallbacks,
  abortSignal: AbortSignal,
  memoryContext?: string,
  preferences?: string[],
  verifyMode?: boolean
): Promise<string> {
  const claude = new ClaudeClient();
  const truthGuard = new TruthGuard();
  if (preferences) truthGuard.setPreferences(preferences);

  const systemPrompt = buildPrompt(memoryContext, preferences, verifyMode);
  const tools = toolRegistry.getAnthropicTools();
  let fullText = '';
  let iterations = 0;

  while (iterations < config.maxToolIterations) {
    iterations++;
    if (abortSignal.aborted) break;

    let hasToolUse = false;
    const toolUseBlocks: Anthropic.ContentBlockParam[] = [];
    const textBlocks: Anthropic.ContentBlockParam[] = [];
    let iterationText = '';

    const stream = claude.streamResponse(
      systemPrompt,
      session.conversationHistory,
      tools,
      abortSignal
    );

    for await (const event of stream) {
      if (abortSignal.aborted) break;

      if (event.type === 'text_delta') {
        iterationText += event.text;
        fullText += event.text;
        callbacks.onTextDelta(event.text, fullText);
      } else if (event.type === 'tool_use') {
        hasToolUse = true;

        // Record tool use in content blocks
        toolUseBlocks.push({
          type: 'tool_use',
          id: event.id,
          name: event.name,
          input: event.input,
        });

        // Execute the tool
        callbacks.onToolStart(event.name, event.id);
        const startTime = Date.now();

        // Schedule working cue for long-running tools
        const cueTimer = setTimeout(() => {
          if (!abortSignal.aborted) callbacks.onWorkingCue('start');
        }, config.workingCueDelayMs);

        const result = await toolRegistry.execute(event.name, event.input, {
          sessionId: session.id,
          abortSignal,
          emitWorkingCue: () => callbacks.onWorkingCue('start'),
        });

        clearTimeout(cueTimer);
        callbacks.onWorkingCue('stop');

        const durationMs = Date.now() - startTime;
        const summary = result.content.slice(0, 100);
        callbacks.onToolResult(event.id, summary, durationMs);

        // Track evidence for truth guard
        if (result.evidence) {
          truthGuard.addEvidence({
            toolName: event.name,
            toolCallId: event.id,
            sourceUrl: result.evidence,
            snippet: result.content.slice(0, 200),
          });
        }

        // Add tool use + result to conversation
        if (iterationText) {
          textBlocks.push({ type: 'text', text: iterationText });
        }
        addAssistantToolUse(session, [...textBlocks, ...toolUseBlocks]);
        addToolResult(session, event.id, result.content);

        iterationText = '';
        textBlocks.length = 0;
        toolUseBlocks.length = 0;
      }
    }

    // If there were text blocks but no tool use, store the assistant message
    if (iterationText && !hasToolUse) {
      // Run truth check and record metrics
      const truthResult = truthGuard.checkGrounding(fullText);
      if (truthResult.grounded) {
        groundedResponses.inc();
      } else {
        ungroundedResponses.inc();
      }
      if (truthResult.violations.length > 0) {
        preferenceViolations.inc(truthResult.violations.length);
      }
      addAssistantMessage(session, fullText);
    }

    // If no tool was called, we're done
    if (!hasToolUse) break;

    log.info({ iteration: iterations }, 'Tool loop continuing');
  }

  if (iterations >= config.maxToolIterations) {
    log.warn('Tool loop reached max iterations');
  }

  callbacks.onDone(fullText);
  return fullText;
}
