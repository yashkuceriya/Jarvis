import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('llm');

export type LLMEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'done'; stopReason: string; usage: { inputTokens: number; outputTokens: number } };

export class ClaudeClient {
  private client: Anthropic | null = null;

  constructor() {
    if (config.anthropicApiKey) {
      this.client = new Anthropic({ apiKey: config.anthropicApiKey });
    } else {
      log.warn('ANTHROPIC_API_KEY not set — LLM will not function');
    }
  }

  async *streamResponse(
    systemPrompt: string,
    messages: Anthropic.MessageParam[],
    tools: Anthropic.Tool[],
    abortSignal: AbortSignal
  ): AsyncGenerator<LLMEvent> {
    if (!this.client) {
      yield { type: 'text_delta', text: 'I cannot respond right now — no API key configured.' };
      yield { type: 'done', stopReason: 'end_turn', usage: { inputTokens: 0, outputTokens: 0 } };
      return;
    }
    log.debug({ messageCount: messages.length, toolCount: tools.length }, 'Starting LLM stream');

    const params: Anthropic.MessageCreateParamsStreaming = {
      model: config.claudeModel,
      max_tokens: config.claudeMaxTokens,
      system: systemPrompt,
      messages,
      stream: true,
    };

    if (tools.length > 0) {
      params.tools = tools;
    }

    const stream = this.client.messages.stream(params, {
      signal: abortSignal,
    });

    let currentToolUse: { id: string; name: string; inputJson: string } | null = null;

    for await (const event of stream) {
      if (abortSignal.aborted) break;

      switch (event.type) {
        case 'content_block_start':
          if (event.content_block.type === 'tool_use') {
            currentToolUse = {
              id: event.content_block.id,
              name: event.content_block.name,
              inputJson: '',
            };
          }
          break;

        case 'content_block_delta':
          if (event.delta.type === 'text_delta') {
            yield { type: 'text_delta', text: event.delta.text };
          } else if (event.delta.type === 'input_json_delta' && currentToolUse) {
            currentToolUse.inputJson += event.delta.partial_json;
          }
          break;

        case 'content_block_stop':
          if (currentToolUse) {
            let input: Record<string, unknown> = {};
            try {
              input = JSON.parse(currentToolUse.inputJson || '{}');
            } catch {
              log.error('Failed to parse tool input JSON');
            }
            yield {
              type: 'tool_use',
              id: currentToolUse.id,
              name: currentToolUse.name,
              input,
            };
            currentToolUse = null;
          }
          break;

        case 'message_stop':
          break;
      }
    }

    const finalMessage = await stream.finalMessage();
    yield {
      type: 'done',
      stopReason: finalMessage.stop_reason ?? 'end_turn',
      usage: {
        inputTokens: finalMessage.usage.input_tokens,
        outputTokens: finalMessage.usage.output_tokens,
      },
    };
  }
}
