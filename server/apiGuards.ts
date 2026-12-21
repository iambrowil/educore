import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Small, dependency-free abuse guards for the public API.
 * These are a stopgap until the API verifies a Supabase JWT on every request.
 */

interface RateLimiterOptions {
  windowMs: number;
  max: number;
  now?: () => number;
}

/**
 * Fixed-window, in-memory rate limiter keyed by client IP.
 * Requires `app.set('trust proxy', 1)` behind Render so req.ip is the real client.
 */
export function createRateLimiter({ windowMs, max, now = Date.now }: RateLimiterOptions): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const t = now();

    // Opportunistic cleanup so the map cannot grow without bound.
    if (hits.size > 5000) {
      for (const [key, entry] of hits) {
        if (entry.resetAt <= t) hits.delete(key);
      }
    }

    const key = req.ip || 'unknown';
    const entry = hits.get(key);

    if (!entry || entry.resetAt <= t) {
      hits.set(key, { count: 1, resetAt: t + windowMs });
      next();
      return;
    }

    entry.count += 1;
    if (entry.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - t) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }

    next();
  };
}

/**
 * Caps how many expensive requests (workbook build / inspection) run at once.
 * Excess requests get a fast 503 instead of piling up in memory.
 */
export function createConcurrencyGate(maxConcurrent: number): RequestHandler {
  let inFlight = 0;

  return (_req: Request, res: Response, next: NextFunction) => {
    if (inFlight >= maxConcurrent) {
      res.setHeader('Retry-After', '5');
      res.status(503).json({ error: 'The server is busy processing other files. Try again in a few seconds.' });
      return;
    }

    inFlight += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      inFlight -= 1;
    };
    res.on('finish', release);
    res.on('close', release);
    next();
  };
}

/** Maps body-parser / HTTP errors (which carry `status` and `type`) to correct 4xx responses. */
export function statusFromHttpError(err: unknown): { status: number; message: string } | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as { type?: unknown; status?: unknown };

  if (e.type === 'entity.too.large') {
    return { status: 413, message: 'Request body is too large.' };
  }
  if (e.type === 'entity.parse.failed') {
    return { status: 400, message: 'Request body is not valid JSON.' };
  }
  if (typeof e.status === 'number' && e.status >= 400 && e.status < 500) {
    return { status: e.status, message: 'Invalid request.' };
  }
  return null;
}
