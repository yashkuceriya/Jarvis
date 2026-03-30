import Redis from 'ioredis';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('redis');

let redisClient: Redis | null = null;

export function getRedis(): Redis {
  if (!redisClient) {
    redisClient = new Redis(config.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 200, 2000);
      },
    });

    redisClient.on('connect', () => log.info('Redis connected'));
    redisClient.on('error', (err) => log.error({ err }, 'Redis error'));
  }
  return redisClient;
}

export async function redisHealthCheck(): Promise<boolean> {
  try {
    const r = getRedis();
    await r.ping();
    return true;
  } catch {
    return false;
  }
}
