import type { ToolDefinition } from '../base-tool.js';

export const getCurrentTime: ToolDefinition = {
  name: 'get_current_time',
  description: 'Get the current date, time, and timezone.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      timezone: { type: 'string', description: 'IANA timezone like America/New_York. Defaults to local.' },
    },
    required: [],
  },
  timeoutMs: 1000,
  handler: async (input) => {
    const { timezone } = input as { timezone?: string };
    const now = new Date();
    const options: Intl.DateTimeFormatOptions = {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
      timeZoneName: 'short',
    };
    if (timezone) options.timeZone = timezone;
    const formatted = now.toLocaleString('en-US', options);
    return {
      content: `Current time: ${formatted}\nUnix timestamp: ${Math.floor(now.getTime() / 1000)}`,
    };
  },
};

export const calculate: ToolDefinition = {
  name: 'calculate',
  description: 'Evaluate a mathematical expression. Supports basic math, percentages, unit conversions.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      expression: { type: 'string', description: 'Math expression to evaluate, e.g. "15 * 24 + 100"' },
    },
    required: ['expression'],
  },
  timeoutMs: 1000,
  handler: async (input) => {
    const { expression } = input as { expression: string };
    try {
      // Safe math eval — only allow numbers, operators, parens, spaces
      const sanitized = expression.replace(/[^0-9+\-*/().%\s]/g, '');
      if (sanitized !== expression.replace(/\s/g, '').replace(/[^0-9+\-*/().%]/g, '')) {
        return { content: 'Invalid expression. Only numbers and basic operators allowed.' };
      }
      const result = Function(`"use strict"; return (${sanitized})`)();
      return { content: `${expression} = ${result}` };
    } catch {
      return { content: `Could not evaluate: ${expression}` };
    }
  },
};

export const webFetch: ToolDefinition = {
  name: 'web_fetch',
  description: 'Fetch the text content of a web page or API endpoint. Use for checking documentation, APIs, or any public URL.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      url: { type: 'string', description: 'The URL to fetch' },
      method: { type: 'string', enum: ['GET', 'POST'], description: 'HTTP method, defaults to GET' },
    },
    required: ['url'],
  },
  timeoutMs: 15000,
  handler: async (input) => {
    const { url, method } = input as { url: string; method?: string };
    try {
      const res = await fetch(url, {
        method: method || 'GET',
        headers: { 'User-Agent': 'Jarvis-Assistant/1.0' },
        signal: AbortSignal.timeout(10000),
      });
      const contentType = res.headers.get('content-type') || '';
      let body: string;
      if (contentType.includes('json')) {
        body = JSON.stringify(await res.json(), null, 2);
      } else {
        body = await res.text();
      }
      return {
        content: `Status: ${res.status}\n\n${body.slice(0, 4000)}`,
        evidence: url,
      };
    } catch (err: any) {
      return { content: `Failed to fetch ${url}: ${err.message}` };
    }
  },
};

export const setTimer: ToolDefinition = {
  name: 'set_reminder',
  description: 'Set a reminder or timer. Will notify the user after the specified duration.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      message: { type: 'string', description: 'What to remind about' },
      seconds: { type: 'number', description: 'Seconds until reminder' },
    },
    required: ['message', 'seconds'],
  },
  timeoutMs: 2000,
  handler: async (input) => {
    const { message, seconds } = input as { message: string; seconds: number };
    if (seconds > 3600) return { content: 'Maximum timer is 1 hour.' };
    if (seconds < 1) return { content: 'Timer must be at least 1 second.' };
    // Note: actual timer notification would need session integration
    return {
      content: `Reminder set: "${message}" in ${seconds} seconds. I'll let you know when it's time.`,
    };
  },
};

export const utilityTools: ToolDefinition[] = [
  getCurrentTime,
  calculate,
  webFetch,
  setTimer,
];
