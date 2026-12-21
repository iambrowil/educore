import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import {
  createConcurrencyGate,
  createRateLimiter,
  statusFromHttpError,
} from '../server/apiGuards';
import {
  MAX_TOTAL_CELLS,
  ReportValidationError,
  buildReportWorkbookBuffer,
} from '../server/reportWorkbookBuilder';

function fakeRes() {
  const handlers: Record<string, Array<() => void>> = {};
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(b: unknown) {
      this.body = b;
      return this;
    },
    on(evt: string, fn: () => void) {
      (handlers[evt] ||= []).push(fn);
    },
    emit(evt: string) {
      (handlers[evt] || []).forEach((fn) => fn());
    },
  };
  return res;
}

const req = (ip = '1.2.3.4') => ({ ip }) as unknown as Request;

describe('createRateLimiter', () => {
  it('allows up to max requests per window, then returns 429 with Retry-After', () => {
    let t = 1_000;
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, now: () => t });
    const next = vi.fn();

    for (let i = 0; i < 2; i += 1) limiter(req(), fakeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);

    const blocked = fakeRes();
    limiter(req(), blocked as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['Retry-After']).toBeDefined();

    t += 60_001; // window rolls over
    limiter(req(), fakeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(3);
  });

  it('tracks each IP separately', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
    const next = vi.fn();
    limiter(req('1.1.1.1'), fakeRes() as unknown as Response, next);
    limiter(req('2.2.2.2'), fakeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);
  });
});

describe('createConcurrencyGate', () => {
  it('rejects with 503 when full and frees the slot when the response finishes', () => {
    const gate = createConcurrencyGate(1);
    const next = vi.fn();

    const first = fakeRes();
    gate(req(), first as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(1);

    const second = fakeRes();
    gate(req(), second as unknown as Response, next);
    expect(second.statusCode).toBe(503);
    expect(next).toHaveBeenCalledTimes(1);

    first.emit('finish');
    first.emit('close'); // must not double-release
    gate(req(), fakeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);

    // Double release must not have opened a second slot.
    const third = fakeRes();
    gate(req(), third as unknown as Response, next);
    expect(third.statusCode).toBe(503);
  });
});

describe('statusFromHttpError', () => {
  it('maps body-parser errors to 413 and 400 instead of 500', () => {
    expect(statusFromHttpError({ type: 'entity.too.large', status: 413 })?.status).toBe(413);
    expect(statusFromHttpError({ type: 'entity.parse.failed', status: 400 })?.status).toBe(400);
  });

  it('ignores unknown and 5xx errors', () => {
    expect(statusFromHttpError(new Error('boom'))).toBeNull();
    expect(statusFromHttpError({ status: 500 })).toBeNull();
    expect(statusFromHttpError(null)).toBeNull();
  });
});

describe('report export size cap', () => {
  const sheet = (rows: number, cols: number) => ({
    name: 'Grades',
    headers: Array.from({ length: cols }, (_, i) => `h${i}`),
    rows: Array.from({ length: rows }, () => Array.from({ length: cols }, () => 0)),
  });

  it('rejects the 1.5M-cell payload that previously crashed the server, before building anything', async () => {
    const payload = { sheets: Array.from({ length: 10 }, () => sheet(5000, 30)) };
    await expect(buildReportWorkbookBuffer(payload)).rejects.toMatchObject({
      name: expect.anything(),
      statusCode: 413,
    });
    await expect(buildReportWorkbookBuffer(payload)).rejects.toBeInstanceOf(ReportValidationError);
  });

  it('still exports a realistic class record (60 learners x 25 columns)', async () => {
    const { buffer } = await buildReportWorkbookBuffer({
      reportTitle: 'Grade 6 - Math',
      sheets: [sheet(60, 25)],
    });
    expect(buffer.length).toBeGreaterThan(1000);
    expect(61 * 25).toBeLessThan(MAX_TOTAL_CELLS);
  });

  it('rejects a row that is not an array with a clean validation error, not a TypeError', async () => {
    await expect(
      buildReportWorkbookBuffer({ sheets: [{ name: 'a', headers: ['x'], rows: [null] }] }),
    ).rejects.toBeInstanceOf(ReportValidationError);
  });
});
