import Redis from 'ioredis';
import { RedisCache, resetRedisCacheInstance } from '../redis';
import type { RedisConfig } from '../../config/env';

// Spy on ioredis so tests run without a live Redis server
jest.mock('ioredis');

const MockRedis = Redis as jest.MockedClass<typeof Redis>;

const testConfig: RedisConfig = {
  host: 'localhost',
  port: 6379,
  password: undefined,
  db: 0,
  defaultTtlSeconds: 60,
};

describe('RedisCache', () => {
  let cache: RedisCache;
  let mockClient: jest.Mocked<Redis>;

  beforeEach(() => {
    MockRedis.mockClear();
    resetRedisCacheInstance();

    // Build mock client methods before constructing cache
    const clientMethods: Partial<jest.Mocked<Redis>> = {
      connect: jest.fn().mockResolvedValue(undefined),
      quit: jest.fn().mockResolvedValue('OK'),
      get: jest.fn(),
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
      scan: jest.fn(),
      on: jest.fn().mockReturnThis(),
    };

    MockRedis.mockImplementation(() => clientMethods as unknown as Redis);
    cache = new RedisCache(testConfig);
    mockClient = (cache as unknown as { client: jest.Mocked<Redis> }).client;
  });

  describe('get', () => {
    it('returns null on cache miss', async () => {
      mockClient.get.mockResolvedValueOnce(null);
      const result = await cache.get('missing-key');
      expect(result).toBeNull();
      expect(mockClient.get).toHaveBeenCalledWith('missing-key');
    });

    it('deserializes a stored object on cache hit', async () => {
      const stored = { foo: 'bar', count: 42 };
      mockClient.get.mockResolvedValueOnce(JSON.stringify(stored));
      const result = await cache.get<typeof stored>('my-key');
      expect(result).toEqual(stored);
    });

    it('deserializes primitive values correctly', async () => {
      mockClient.get.mockResolvedValueOnce(JSON.stringify(123));
      expect(await cache.get<number>('num')).toBe(123);

      mockClient.get.mockResolvedValueOnce(JSON.stringify(true));
      expect(await cache.get<boolean>('bool')).toBe(true);
    });
  });

  describe('set', () => {
    it('serializes the value and stores it with the default TTL', async () => {
      const value = { id: '1', name: 'test' };
      await cache.set('key1', value);
      expect(mockClient.set).toHaveBeenCalledWith(
        'key1',
        JSON.stringify(value),
        'EX',
        testConfig.defaultTtlSeconds,
      );
    });

    it('uses the provided TTL override when supplied', async () => {
      await cache.set('key2', 'hello', 300);
      expect(mockClient.set).toHaveBeenCalledWith(
        'key2',
        JSON.stringify('hello'),
        'EX',
        300,
      );
    });
  });

  describe('del', () => {
    it('deletes the key from the cache', async () => {
      await cache.del('key-to-delete');
      expect(mockClient.del).toHaveBeenCalledWith('key-to-delete');
    });
  });

  describe('invalidatePattern', () => {
    it('deletes all keys matching the pattern across multiple SCAN pages', async () => {
      // First SCAN page: cursor '5', two keys
      // Second SCAN page: cursor '0', one key (end of iteration)
      mockClient.scan
        .mockResolvedValueOnce(['5', ['key:1', 'key:2']])
        .mockResolvedValueOnce(['0', ['key:3']]);

      await cache.invalidatePattern('key:*');

      expect(mockClient.scan).toHaveBeenCalledTimes(2);
      expect(mockClient.del).toHaveBeenCalledWith('key:1', 'key:2');
      expect(mockClient.del).toHaveBeenCalledWith('key:3');
    });

    it('does nothing when no keys match the pattern', async () => {
      mockClient.scan.mockResolvedValueOnce(['0', []]);
      await cache.invalidatePattern('no-match:*');
      expect(mockClient.del).not.toHaveBeenCalled();
    });
  });

  describe('TTL behaviour', () => {
    it('set with TTL=0 still calls redis SET with EX 0', async () => {
      await cache.set('expiring', 'value', 0);
      expect(mockClient.set).toHaveBeenCalledWith(
        'expiring',
        JSON.stringify('value'),
        'EX',
        0,
      );
    });

    it('default TTL from config is applied when no override given', async () => {
      const shortTtlConfig: RedisConfig = { ...testConfig, defaultTtlSeconds: 5 };
      const shortCache = new RedisCache(shortTtlConfig);
      const innerClient = (shortCache as unknown as { client: jest.Mocked<Redis> }).client;

      await shortCache.set('k', 'v');
      expect(innerClient.set).toHaveBeenCalledWith('k', JSON.stringify('v'), 'EX', 5);
    });
  });
});
