import type Anthropic from '@anthropic-ai/sdk';
import type { ToolDefinition, ToolContext, ToolResult } from './base-tool.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('tool-registry');

export class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();

  register(tool: ToolDefinition) {
    this.tools.set(tool.name, tool);
    log.info({ tool: tool.name }, 'Tool registered');
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  getAnthropicTools(): Anthropic.Tool[] {
    return Array.from(this.tools.values()).map(t => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema,
    }));
  }

  async execute(name: string, input: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      return { content: `Unknown tool: ${name}` };
    }

    log.info({ tool: name, input }, 'Executing tool');
    const start = Date.now();

    // Set up timeout — combine with the caller's abort signal
    const timeoutController = new AbortController();
    const timeout = setTimeout(() => timeoutController.abort(), tool.timeoutMs);

    // If caller aborts, also abort the timeout controller
    const onCallerAbort = () => timeoutController.abort();
    ctx.abortSignal.addEventListener('abort', onCallerAbort);

    try {
      const result = await tool.handler(input, {
        ...ctx,
        abortSignal: timeoutController.signal,
      });
      const durationMs = Date.now() - start;
      log.info({ tool: name, durationMs }, 'Tool completed');
      return result;
    } catch (err: any) {
      const durationMs = Date.now() - start;
      log.error({ tool: name, err, durationMs }, 'Tool failed');
      return { content: `Tool ${name} failed: ${err.message}` };
    } finally {
      clearTimeout(timeout);
      ctx.abortSignal.removeEventListener('abort', onCallerAbort);
    }
  }

  listTools(): string[] {
    return Array.from(this.tools.keys());
  }
}

// Singleton registry
export const toolRegistry = new ToolRegistry();
