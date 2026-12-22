import Redis from 'ioredis';
import { RedisConfig } from '../config/env';

export class RedisCache {
  private client: Redis;
  private defaultTtlSeconds: number;

  constructor(config: RedisConfig) {
    this.defaultTtlSeconds = config.defaultTtlSeconds;
    this.client = new Redis({
      host: config.host,
      port: config.port,
      password: config.password,
      db: config.db,
      // Reconnect automatically with bounded backoff
      retryStrategy: (times) => Math.min(times * 100, 3000),
      lazyConnect: true,
    });

    this.client.on('error', (err) => {
      console.error('[Redis] connection error:', err.message);
    });
  }

  /** Connect to Redis. Call once during application startup. */
  async connect(): Promise<void> {
    await this.client.connect();
  }

  /** Disconnect cleanly. Call during application shutdown. */
  async disconnect(): Promise<void> {
    await this.client.quit();
  }

  /** Retrieve a cached value by key. Returns null on miss or error. */
  async get<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    if (raw === null) return null;
    return JSON.parse(raw) as T;
  }

  /**
   * Store a value under the given key.
   * @param ttlSeconds - override the instance default TTL (seconds)
   */
  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const ttl = ttlSeconds ?? this.defaultTtlSeconds;
    await this.client.set(key, JSON.stringify(value), 'EX', ttl);
  }

  /** Delete a single key. */
  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  /**
   * Delete all keys matching a glob-style pattern using SCAN + DEL.
   * Uses SCAN to avoid blocking the server on large key spaces.
   */
  async invalidatePattern(pattern: string, matches?: (key: string) => boolean): Promise<void> {
    let cursor = '0';
    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      const affected = matches ? keys.filter(matches) : keys;
      if (affected.length > 0) {
        await this.client.del(...affected);
      }
    } while (cursor !== '0');
  }

  /** Expose the underlying ioredis client for advanced use cases. */
  get ioredis(): Redis {
    return this.client;
  }
}

// Module-level singleton — initialised lazily so tests can skip Redis entirely.
let _instance: RedisCache | null = null;

export function getRedisCache(config?: RedisConfig): RedisCache {
  if (!_instance) {
    if (!config) {
      throw new Error(
        'RedisCache has not been initialised. Pass a RedisConfig on first call.',
      );
    }
    _instance = new RedisCache(config);
  }
  return _instance;
}

/** Reset the singleton — used in tests only. */
export function resetRedisCacheInstance(): void {
  _instance = null;
}
