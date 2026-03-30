import type { ToolDefinition } from '../base-tool.js';
import { queryDataAPI } from './data-client.js';
import { formatFreshness } from './cache.js';

export const dataQuery: ToolDefinition = {
  name: 'data_query',
  description: 'Query the Data API for real-time operational data. Returns data with freshness timestamp. Data refreshes every 3 minutes.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      endpoint: { type: 'string', description: 'API endpoint path (e.g., "/metrics", "/status")' },
      params: {
        type: 'object',
        additionalProperties: { type: 'string' },
        description: 'Query parameters',
      },
    },
    required: ['endpoint'],
  },
  timeoutMs: 15000,
  handler: async (input) => {
    const { endpoint, params } = input as { endpoint: string; params?: Record<string, unknown> };

    const result = await queryDataAPI(endpoint, params || {});
    const freshness = formatFreshness(result.fetchedAt);

    return {
      content: `${result.data}\n\n[${freshness}]`,
      evidence: `Data API: ${endpoint}`,
      freshness: {
        fetchedAt: result.fetchedAt,
        ttlSeconds: 180,
      },
    };
  },
};

export const dataGetFreshness: ToolDefinition = {
  name: 'data_get_freshness',
  description: 'Check the freshness of cached Data API responses. Use this to tell the user when data was last refreshed.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      endpoint: { type: 'string', description: 'API endpoint path to check' },
    },
    required: ['endpoint'],
  },
  timeoutMs: 5000,
  handler: async (input) => {
    const { endpoint } = input as { endpoint: string };
    // Quick check — just report the freshness of any cached data for this endpoint
    const result = await queryDataAPI(endpoint, {});
    return {
      content: formatFreshness(result.fetchedAt),
    };
  },
};

export const dataTools: ToolDefinition[] = [dataQuery, dataGetFreshness];
