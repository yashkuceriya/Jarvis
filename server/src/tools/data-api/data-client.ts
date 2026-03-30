import { config } from '../../config.js';
import { createChildLogger } from '../../observability/logger.js';
import { getCachedData, setCachedData } from './cache.js';

const log = createChildLogger('data-client');

export interface DataQueryResult {
  data: string;
  fetchedAt: string;
  fromCache: boolean;
}

export async function queryDataAPI(
  endpoint: string,
  params: Record<string, unknown> = {}
): Promise<DataQueryResult> {
  // Check cache first
  const cached = await getCachedData(endpoint, params);
  if (cached && !cached.isStale) {
    log.debug({ endpoint, age: 'fresh' }, 'Using cached data');
    return { data: cached.data, fetchedAt: cached.fetchedAt, fromCache: true };
  }

  // Fetch fresh data
  if (!config.dataApiBaseUrl) {
    throw new Error('DATA_API_BASE_URL is not configured');
  }

  const url = new URL(endpoint, config.dataApiBaseUrl);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }

  log.info({ url: url.toString() }, 'Fetching from Data API');

  const headers: Record<string, string> = {
    'Accept': 'application/json',
  };
  if (config.dataApiKey) {
    headers['Authorization'] = `Bearer ${config.dataApiKey}`;
  }

  const response = await fetch(url.toString(), { headers });

  if (!response.ok) {
    throw new Error(`Data API returned ${response.status}: ${response.statusText}`);
  }

  const data = await response.text();
  const fetchedAt = new Date().toISOString();

  // Update cache
  await setCachedData(endpoint, params, data);

  return { data, fetchedAt, fromCache: false };
}
