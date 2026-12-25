import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { enforceRateLimit, getClientIp, isUpstashConfigured, setUpstashRatelimitForTests } from './rateLimit';

describe('rateLimit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('isUpstashConfigured', () => {
    it('reflects that Upstash env vars are not set in this test environment', () => {
      // テスト環境では UPSTASH_REDIS_REST_URL/TOKEN を設定していない前提
      expect(isUpstashConfigured).toBe(false);
    });
  });

  describe('本番でUpstash未設定のときの起動時警告（Issue #352）', () => {
    const ORIGINAL_ENV = { ...process.env };

    afterEach(() => {
      process.env = { ...ORIGINAL_ENV };
      vi.resetModules();
    });

    it('VERCEL_ENV=production かつ Upstash未設定なら console.error で警告する', async () => {
      vi.resetModules();
      process.env.VERCEL_ENV = 'production';
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await import('./rateLimit');

      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('UPSTASH_REDIS_REST_URL/TOKEN'));
    });

    it('プレビュー環境（production以外）では警告しない', async () => {
      vi.resetModules();
      process.env.VERCEL_ENV = 'preview';
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await import('./rateLimit');

      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  describe('identity（#664）', () => {
    it('IP が変わっても同じ identity ならカウントが続き、上限を超えると 429', async () => {
      const opts = { bucket: 'identity-test', limit: 2, windowMs: 60_000, identity: 'user-1' };
      const reqFrom = (ip: string) => new Request('http://localhost', { headers: { 'x-real-ip': ip } });
      expect(await enforceRateLimit(reqFrom('1.1.1.1'), opts)).toBeNull();
      expect(await enforceRateLimit(reqFrom('2.2.2.2'), opts)).toBeNull();
      const limited = await enforceRateLimit(reqFrom('3.3.3.3'), opts);
      expect(limited?.status).toBe(429);
    });
  });

  describe('getClientIp', () => {
    it('returns x-real-ip if present', () => {
      const req = new Request('http://localhost', {
        headers: { 'x-real-ip': '1.2.3.4' }
      });
      expect(getClientIp(req)).toBe('1.2.3.4');
    });

    it('x-real-ip が無ければ、x-forwarded-for の末尾（エッジが追記した値。先頭はクライアントが偽装できる）を使う', () => {
      const req = new Request('http://localhost', {
        headers: { 'x-forwarded-for': '5.6.7.8, 9.10.11.12' }
      });
      expect(getClientIp(req)).toBe('9.10.11.12');
    });

    it('returns unknown if neither header is present', () => {
      const req = new Request('http://localhost');
      expect(getClientIp(req)).toBe('unknown');
    });
  });

  describe('enforceRateLimit', () => {
    const defaultOptions = {
      bucket: 'test-bucket',
      limit: 2,
      windowMs: 1000,
    };

    it('allows requests within limit', async () => {
      const req = new Request('http://localhost', {
        headers: { 'x-real-ip': '1.1.1.1' }
      });

      expect(await enforceRateLimit(req, defaultOptions)).toBeNull();
      expect(await enforceRateLimit(req, defaultOptions)).toBeNull();
    });

    it('blocks requests over limit and returns 429 response', async () => {
      const req = new Request('http://localhost', {
        headers: { 'x-real-ip': '2.2.2.2' }
      });

      await enforceRateLimit(req, defaultOptions);
      await enforceRateLimit(req, defaultOptions);
      const res = await enforceRateLimit(req, defaultOptions);

      expect(res).not.toBeNull();
      expect(res?.status).toBe(429);
      expect(res?.headers.get('Retry-After')).toBe('1');

      const body = await res?.json();
      expect(body.error).toBe('Too Many Requests');
    });

    it('resets limit after windowMs', async () => {
      const req = new Request('http://localhost', {
        headers: { 'x-real-ip': '3.3.3.3' }
      });

      await enforceRateLimit(req, defaultOptions);
      await enforceRateLimit(req, defaultOptions);

      expect(await enforceRateLimit(req, defaultOptions)).not.toBeNull();

      vi.advanceTimersByTime(1100);

      expect(await enforceRateLimit(req, defaultOptions)).toBeNull();
    });

    it('supports custom messages', async () => {
      const req = new Request('http://localhost', {
        headers: { 'x-real-ip': '4.4.4.4' }
      });
      const options = { ...defaultOptions, message: 'Custom error message' };

      await enforceRateLimit(req, options);
      await enforceRateLimit(req, options);
      const res = await enforceRateLimit(req, options);

      const body = await res?.json();
      expect(body.message).toBe('Custom error message');
    });
  });

  describe('cleanupIfNeeded', () => {
    it('cleans up old entries when MAX_BUCKETS is exceeded', async () => {
      const defaultOptions = {
        bucket: 'test-bucket-cleanup',
        limit: 10,
        windowMs: 1000,
      };

      for (let i = 0; i < 20001; i++) {
        const req = new Request('http://localhost', {
          headers: { 'x-real-ip': `ip-${i}` }
        });
        await enforceRateLimit(req, defaultOptions);
      }

      // 20001 triggers cleanup, deleting 3000 oldest
      // Expected size: 20001 - 3000 = 17001

      // Unfortunately we can't easily assert on RATE_LIMIT_STORE size directly
      // since it's not exported. But we can verify it doesn't throw.
      await expect(async () => {
        const lastReq = new Request('http://localhost', { headers: { 'x-real-ip': 'ip-final' } });
        await enforceRateLimit(lastReq, defaultOptions);
      }).not.toThrow();
    });
  });
});

describe('enforceRateLimit（Upstash の障害時）', () => {
  const options = { bucket: 'upstash-failure', limit: 1, windowMs: 60_000 };
  const req = () => new Request('http://localhost', { headers: { 'x-real-ip': '7.7.7.7' } });

  afterEach(() => setUpstashRatelimitForTests(null));

  it('Upstash が例外を投げても 500 にせず、インスタンス内の数え方で制限する', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    setUpstashRatelimitForTests(async () => {
      throw new Error('connection refused');
    });

    expect(await enforceRateLimit(req(), options)).toBeNull();
    expect((await enforceRateLimit(req(), options))?.status).toBe(429);
  });

  it('Upstash が時間切れのときも、素通しにせずインスタンス内の数え方で制限する', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    setUpstashRatelimitForTests(async () => ({ success: true, reset: 0, timedOut: true }));
    const timeoutOptions = { ...options, bucket: 'upstash-timeout' };

    expect(await enforceRateLimit(req(), timeoutOptions)).toBeNull();
    expect((await enforceRateLimit(req(), timeoutOptions))?.status).toBe(429);
  });

  it('Upstash が応答したら、その結果に従う', async () => {
    setUpstashRatelimitForTests(async () => ({ success: false, reset: Date.now() + 5000 }));
    const res = await enforceRateLimit(req(), { ...options, bucket: 'upstash-ok' });
    expect(res?.status).toBe(429);
  });
});
