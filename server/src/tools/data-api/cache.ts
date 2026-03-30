import { createHash } from 'crypto';
import Redis from 'ioredis';
import { config } from '../../config.js';
import { createChildLogger } from '../../observability/logger.js';

const log = createChildLogger('data-cache');

interface CachedEntry {
  data: string;
  fetchedAt: string;
  ttl: number;
}

let redis: Redis | null = null;

function getRedis(): Redis {
  if (!redis) {
    redis = new Redis(config.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 3 });
    redis.on('error', (err) => log.error({ err }, 'Redis error'));
  }
  return redis;
}

function cacheKey(endpoint: string, params: Record<string, unknown>): string {
  const hash = createHash('sha256').update(JSON.stringify(params)).digest('hex').slice(0, 16);
  return `data:${endpoint}:${hash}`;
}

export async function getCachedData(
  endpoint: string,
  params: Record<string, unknown>
): Promise<{ data: string; fetchedAt: string; isStale: boolean } | null> {
  try {
    const r = getRedis();
    const key = cacheKey(endpoint, params);
    const raw = await r.get(key);
    if (!raw) return null;

    const entry: CachedEntry = JSON.parse(raw);
    const age = (Date.now() - new Date(entry.fetchedAt).getTime()) / 1000;
    const isStale = age > entry.ttl;

    return { data: entry.data, fetchedAt: entry.fetchedAt, isStale };
  } catch (err) {
    log.error({ err }, 'Cache read failed');
    return null;
  }
}

export async function setCachedData(
  endpoint: string,
  params: Record<string, unknown>,
  data: string
): Promise<void> {
  try {
    const r = getRedis();
    const key = cacheKey(endpoint, params);
    const entry: CachedEntry = {
      data,
      fetchedAt: new Date().toISOString(),
      ttl: config.dataCacheTtlSeconds,
    };
    // Set with Redis TTL slightly longer than our freshness window
    await r.set(key, JSON.stringify(entry), 'EX', config.dataCacheTtlSeconds * 2);
  } catch (err) {
    log.error({ err }, 'Cache write failed');
  }
}

export function formatFreshness(fetchedAt: string): string {
  const age = Math.round((Date.now() - new Date(fetchedAt).getTime()) / 1000);
  const remaining = Math.max(0, config.dataCacheTtlSeconds - age);
  const time = new Date(fetchedAt).toLocaleTimeString('en-US', { hour12: false });
  return `Data as of ${time}; next refresh in ~${remaining}s`;
}
