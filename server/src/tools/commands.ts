import type { SessionState } from '../orchestrator/session.js';
import { toolRegistry } from './registry.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('commands');

export interface CommandResult {
  handled: boolean;
  response?: string;
}

// Track verification mode per session
const verifyModeMap = new Map<string, boolean>();

export function isVerifyMode(sessionId: string): boolean {
  return verifyModeMap.get(sessionId) ?? false;
}

export function consumeVerifyMode(sessionId: string): boolean {
  const active = verifyModeMap.get(sessionId) ?? false;
  if (active) {
    verifyModeMap.delete(sessionId);
  }
  return active;
}

export function handleCommand(
  text: string,
  session: SessionState,
  tools: string[]
): CommandResult {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) {
    return { handled: false };
  }

  const [command] = trimmed.split(/\s+/);
  const cmd = command.toLowerCase();

  log.info({ command: cmd, sessionId: session.id }, 'Handling command');

  switch (cmd) {
    case '/clear':
      return handleClear(session);
    case '/help':
      return handleHelp();
    case '/tools':
      return handleTools();
    case '/verify':
      return handleVerify(session);
    case '/status':
      return handleStatus(session);
    case '/demo':
      return handleDemo();
    default:
      return {
        handled: true,
        response: `Unknown command: ${cmd}. Type /help to see available commands.`,
      };
  }
}

function handleClear(session: SessionState): CommandResult {
  const messageCount = session.conversationHistory.length;
  session.conversationHistory.length = 0;
  log.info({ sessionId: session.id, cleared: messageCount }, 'Conversation history cleared');
  return {
    handled: true,
    response: `Conversation cleared. Removed ${messageCount} messages. Starting fresh.`,
  };
}

function handleHelp(): CommandResult {
  const helpText = [
    'Jarvis Command Reference',
    '========================',
    '',
    '/clear    — Clear conversation history and start fresh',
    '/demo     — Show the guided demo scenario (shift handoff)',
    '/help     — Show this help message',
    '/tools    — List all registered tools and their descriptions',
    '/verify   — Toggle verification mode for the next response',
    '/status   — Show current pipeline status and session info',
    '',
    'You can also just talk or type naturally. Jarvis can:',
    '- Answer questions using connected tools and knowledge',
    '- Look up GitHub repos, PRs, and issues',
    '- Query data APIs and databases',
    '- Remember facts from your conversations',
    '- Process voice commands in real time',
  ].join('\n');

  return { handled: true, response: helpText };
}

function handleTools(): CommandResult {
  const anthropicTools = toolRegistry.getAnthropicTools();

  if (anthropicTools.length === 0) {
    return {
      handled: true,
      response: 'No tools are currently registered.',
    };
  }

  const lines = ['Registered Tools', '================', ''];
  for (const tool of anthropicTools) {
    lines.push(`${tool.name}`);
    lines.push(`  ${tool.description}`);
    lines.push('');
  }

  return { handled: true, response: lines.join('\n') };
}

function handleVerify(session: SessionState): CommandResult {
  const current = verifyModeMap.get(session.id) ?? false;
  const next = !current;
  verifyModeMap.set(session.id, next);

  if (next) {
    return {
      handled: true,
      response:
        'Verification mode ON. The next response will include confidence levels, source citations, and caveats. It will automatically turn off after one response.',
    };
  } else {
    return {
      handled: true,
      response: 'Verification mode OFF.',
    };
  }
}

function handleStatus(session: SessionState): CommandResult {
  const uptime = Math.floor((Date.now() - session.createdAt.getTime()) / 1000);
  const minutes = Math.floor(uptime / 60);
  const seconds = uptime % 60;

  const tools = toolRegistry.getAnthropicTools();
  const latencyReport = session.latencyTracker.getReport();
  const detailedStats = session.latencyTracker.getDetailedStats();

  const lines = [
    'Pipeline Status',
    '===============',
    '',
    `Session ID:    ${session.id}`,
    `User ID:       ${session.userId ?? 'anonymous'}`,
    `Uptime:        ${minutes}m ${seconds}s`,
    `History:       ${session.conversationHistory.length} messages`,
    `Tools:         ${tools.length} registered`,
    `Verify mode:   ${verifyModeMap.get(session.id) ? 'ON' : 'OFF'}`,
  ];

  if (latencyReport) {
    lines.push('');
    lines.push('Last Latency');
    lines.push('------------');
    lines.push(`  STT:         ${latencyReport.sttMs}ms`);
    lines.push(`  LLM TTFT:    ${latencyReport.llmTtftMs}ms`);
    lines.push(`  TTS first:   ${latencyReport.ttsFirstChunkMs}ms`);
    lines.push(`  Total E2E:   ${latencyReport.totalMs}ms`);
  }

  if (Object.keys(detailedStats).length > 0) {
    lines.push('');
    lines.push('Latency Percentiles');
    lines.push('-------------------');
    for (const [stage, stats] of Object.entries(detailedStats)) {
      lines.push(`  ${stage}: P50=${stats.p50}ms P95=${stats.p95}ms (${stats.samples} samples)`);
    }
  }

  return { handled: true, response: lines.join('\n') };
}

function handleDemo(): CommandResult {
  const demoText = [
    'Shift Handoff Demo',
    '==================',
    '',
    'Run these queries in sequence to demo the full pipeline:',
    '',
    '1. "Hey Jarvis, what PRs were merged on facebook/react recently?"',
    '   -> Tests: GitHub tool call, grounded response, TTS playback',
    '',
    '2. "Tell me more about the first one"',
    '   -> Tests: Conversation context, follow-up tool call',
    '',
    '3. "Are there any open issues labeled bug on nodejs/node?"',
    '   -> Tests: Label filtering, different repo',
    '',
    '4. (Interrupt Jarvis mid-answer by sending another message)',
    '   -> Tests: Barge-in, context preservation',
    '',
    '5. "Remember that I prefer TypeScript and my team uses Next.js"',
    '   -> Tests: Memory storage, preference tracking',
    '',
    '6. "/verify"  then  "What do you remember about me?"',
    '   -> Tests: Verification mode, memory recall, confidence citation',
    '',
    '7. "/status"',
    '   -> Tests: Pipeline diagnostics, latency P50/P95',
    '',
    'Audio engineering features visible in the Audio Health Panel:',
    '- Spectral analyzer (FFT)',
    '- AGC gain, noise floor, clipping detection',
    '- Network RTT and jitter',
    '- Adaptive jitter buffer metrics',
  ].join('\n');

  return { handled: true, response: demoText };
}
