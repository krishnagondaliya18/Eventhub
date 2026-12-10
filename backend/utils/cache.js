const Redis = require('ioredis');

const MAX_MEMORY_KEYS = 500;

class CacheManager {
  constructor() {
    this.redis = null;
    this.redisConnected = false;
    this.memoryStore = new Map();
    this.inFlight = new Map();
    this.stats = {
      hits: 0,
      misses: 0,
      coalesced: 0,
      sets: 0,
      invalidations: 0
    };

    this._initRedis();
  }

  _initRedis() {
    if (process.env.NODE_ENV === 'test') return;

    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) return;

    try {
      this.redis = new Redis(redisUrl, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 4000,
        retryStrategy: (times) => {
          if (times > 5) return null; // stop retrying and stay on memory fallback
          return Math.min(times * 500, 3000);
        }
      });

      this.redis.on('ready', () => {
        this.redisConnected = true;
        console.log('⚡ Redis Cache Connected (Distributed Scaling Active)');
      });

      this.redis.on('close', () => {
        this.redisConnected = false;
      });

      this.redis.on('error', (err) => {
        this.redisConnected = false;
        if (!this._warnedOnce) {
          this._warnedOnce = true;
          console.warn(`[REDIS FALLBACK] Using in-memory L1 cache (${err.message})`);
        }
      });
    } catch (err) {
      console.warn('[REDIS INIT] Falling back to in-memory cache:', err.message);
      this.redis = null;
      this.redisConnected = false;
    }
  }

  _getMemory(key) {
    const entry = this.memoryStore.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryStore.delete(key);
      return null;
    }
    // Refresh LRU order
    this.memoryStore.delete(key);
    this.memoryStore.set(key, entry);
    return entry.value;
  }

  _setMemory(key, value, ttlSeconds) {
    if (this.memoryStore.size >= MAX_MEMORY_KEYS) {
      const oldestKey = this.memoryStore.keys().next().value;
      if (oldestKey) this.memoryStore.delete(oldestKey);
    }
    this.memoryStore.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000
    });
  }

  async get(key) {
    // Check L1 memory first for sub-millisecond reads
    const memHit = this._getMemory(key);
    if (memHit !== null) {
      this.stats.hits += 1;
      return memHit;
    }

    if (this.redis && this.redisConnected) {
      try {
        const raw = await this.redis.get(key);
        if (raw !== null) {
          const parsed = JSON.parse(raw);
          this._setMemory(key, parsed, 15); // brief L1 mirror
          this.stats.hits += 1;
          return parsed;
        }
      } catch {
        // Fall through to miss
      }
    }

    this.stats.misses += 1;
    return null;
  }

  async set(key, value, ttlSeconds = 60) {
    this.stats.sets += 1;
    this._setMemory(key, value, ttlSeconds);

    if (this.redis && this.redisConnected) {
      try {
        await this.redis.set(key, JSON.stringify(value), 'EX', Math.max(1, Math.round(ttlSeconds)));
      } catch {
        // Non-blocking fallback already populated in memoryStore
      }
    }
  }

  async del(key) {
    this.stats.invalidations += 1;
    this.memoryStore.delete(key);
    if (this.redis && this.redisConnected) {
      try {
        await this.redis.del(key);
      } catch {}
    }
  }

  async delByPrefix(prefix) {
    this.stats.invalidations += 1;
    for (const k of this.memoryStore.keys()) {
      if (k.startsWith(prefix)) {
        this.memoryStore.delete(k);
      }
    }

    if (this.redis && this.redisConnected) {
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await this.redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
          cursor = nextCursor;
          if (keys.length > 0) {
            await this.redis.del(...keys);
          }
        } while (cursor !== '0');
      } catch {}
    }
  }

  /**
   * Cache-Aside with Request Coalescing (Stampede Protection):
   * Concurrent requests for the same cold key share one DB query.
   */
  async getOrSet(key, ttlSeconds, fetcher) {
    const cached = await this.get(key);
    if (cached !== null) {
      return { value: cached, hit: true, engine: this.getEngineName() };
    }

    if (this.inFlight.has(key)) {
      this.stats.coalesced += 1;
      const value = await this.inFlight.get(key);
      return { value, hit: true, engine: this.getEngineName() };
    }

    const promise = (async () => {
      try {
        const fresh = await fetcher();
        if (fresh !== undefined && fresh !== null) {
          await this.set(key, fresh, ttlSeconds);
        }
        return fresh;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    const value = await promise;
    return { value, hit: false, engine: this.getEngineName() };
  }

  async invalidateEventCaches(eventId = null) {
    const tasks = [
      this.delByPrefix('events:'),
      this.delByPrefix('suggestions:'),
      this.delByPrefix('ai:events:'),
      this.del('admin:stats')
    ];
    if (eventId) {
      tasks.push(this.del(`event:${eventId}`));
    } else {
      tasks.push(this.delByPrefix('event:'));
    }
    await Promise.all(tasks);
  }

  getEngineName() {
    return (this.redis && this.redisConnected) ? 'redis' : 'memory-fallback';
  }

  getMetrics() {
    const total = this.stats.hits + this.stats.misses;
    const hitRatePercent = total > 0 ? Number(((this.stats.hits / total) * 100).toFixed(2)) : 0;
    return {
      engine: this.getEngineName(),
      redisConfigured: Boolean(process.env.REDIS_URL),
      redisConnected: this.redisConnected,
      hits: this.stats.hits,
      misses: this.stats.misses,
      coalesced: this.stats.coalesced,
      sets: this.stats.sets,
      invalidations: this.stats.invalidations,
      hitRatePercent,
      memoryKeys: this.memoryStore.size
    };
  }

  async close() {
    this.memoryStore.clear();
    this.inFlight.clear();
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
      this.redisConnected = false;
    }
  }
}

module.exports = new CacheManager();
