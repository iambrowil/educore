# Task: apply a security + bug-fix patch to EduCore (do exactly this, nothing else)

You are editing an existing Express + Vite + React + TypeScript app (server in `server.ts` and `server/`, tests in `tests/` run with vitest). Apply ONLY the changes below. Do not refactor, rename, reformat, or touch any other file or any UI. Keep every existing export and route working. After editing, make sure `tsc --noEmit` would pass.

## Why (context, so you understand the intent)
1. The public API had no limits: a few large requests to `/api/reports/xlsx` or `/api/templates/inspect` could crash the server (out of memory). Add limits.
2. Uploading real DepEd class-record `.xlsx` files made `/api/templates/inspect` hang forever (100+ s, ~2 GB RAM). Cause: those files contain ~50 million cells of data-validation rules (e.g. `sqref="AC1:BE1048576"`), and ExcelJS expands every validated cell. Fix: strip `<dataValidations>` from the workbook XML before ExcelJS parses it.

## Step 0: dependency
Make sure `jszip` is listed in `package.json` dependencies (version `^3.10.1`). It is already installed through `exceljs`; this just makes it explicit. Add no other dependency (no express-rate-limit etc.).

## Step 1: create NEW file `server/apiGuards.ts` with exactly this content
```ts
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
```

## Step 2: edit `server.ts`, `server/reportWorkbookBuilder.ts`, `server/templateInspector.ts`
Apply these unified diffs. If a hunk does not apply cleanly, make the equivalent edit by hand; the intent of each hunk is described in the commit notes at the end.

```diff
diff --git a/server.ts b/server.ts
index a64d71f..532d56a 100644
--- a/server.ts
+++ b/server.ts
@@ -11,6 +11,11 @@ import {
   TemplateValidationError,
   inspectXlsxBuffer,
 } from './server/templateInspector.ts';
+import {
+  createConcurrencyGate,
+  createRateLimiter,
+  statusFromHttpError,
+} from './server/apiGuards.ts';
 
 const __filename = fileURLToPath(import.meta.url);
 const __dirname = path.dirname(__filename);
@@ -29,6 +34,14 @@ const upload = multer({
 async function startServer() {
   const app = express();
   app.disable('x-powered-by');
+  // Render sits behind a proxy; trust one hop so req.ip is the real client (needed for rate limiting).
+  app.set('trust proxy', 1);
+
+  // Stopgap abuse guards for the two expensive endpoints (see server/apiGuards.ts).
+  const heavyRateLimit = createRateLimiter({ windowMs: 60_000, max: 20 });
+  // One at a time: inspecting a real DepEd class record peaks near 170 MB above baseline (measured),
+  // so two in parallel would not fit a 512 MB instance.
+  const heavyGate = createConcurrencyGate(1);
 
   // Baseline response hardening headers (iframe embedding remains permitted for preview).
   app.use((_req, res, next) => {
@@ -45,6 +58,8 @@ async function startServer() {
   // Uploaded bytes are never written to local disk and formulas/macros are never executed.
   app.post(
     '/api/templates/inspect',
+    heavyRateLimit,
+    heavyGate,
     upload.single('file'),
     async (req: Request, res: Response, next: NextFunction) => {
       try {
@@ -64,7 +79,9 @@ async function startServer() {
   // Formatted .xlsx report generator for grading sheets, summaries, and consolidated reports.
   app.post(
     '/api/reports/xlsx',
-    express.json({ limit: '4mb' }),
+    heavyRateLimit,
+    heavyGate,
+    express.json({ limit: '1mb' }),
     async (req: Request, res: Response, next: NextFunction) => {
       try {
         const { buffer, filename } = await buildReportWorkbookBuffer(req.body);
@@ -81,6 +98,11 @@ async function startServer() {
     },
   );
 
+  // Unknown API routes must return a JSON 404, not the SPA's index.html.
+  app.all('/api/*', (_req: Request, res: Response) => {
+    res.status(404).json({ error: 'Not found.' });
+  });
+
   // API error handler — return safe, plain-language errors without stack traces.
   app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
     if (err instanceof multer.MulterError) {
@@ -97,6 +119,12 @@ async function startServer() {
       return;
     }
 
+    const httpError = statusFromHttpError(err);
+    if (httpError) {
+      res.status(httpError.status).json({ error: httpError.message });
+      return;
+    }
+
     res.status(500).json({ error: 'Unexpected error while processing request.' });
   });
 
diff --git a/server/reportWorkbookBuilder.ts b/server/reportWorkbookBuilder.ts
index 5438aae..e755da7 100644
--- a/server/reportWorkbookBuilder.ts
+++ b/server/reportWorkbookBuilder.ts
@@ -41,6 +41,8 @@ export class ReportValidationError extends Error {
 const MAX_SHEETS = 10;
 const MAX_COLUMNS = 30;
 const MAX_ROWS_PER_SHEET = 5000;
+// Total cells across all sheets. The old per-sheet limits allowed ~1.5M cells (1.6 GB RAM, 23 s event-loop block).
+export const MAX_TOTAL_CELLS = 50_000;
 
 export function sanitizeDownloadFilename(raw: string): string {
   const base = raw
@@ -90,6 +92,25 @@ export async function buildReportWorkbookBuffer(
     throw new ReportValidationError(`A maximum of ${MAX_SHEETS} worksheets is allowed per export.`);
   }
 
+  // Validate shape and total size BEFORE any workbook memory is allocated.
+  let totalCells = 0;
+  for (let i = 0; i < req.sheets.length; i += 1) {
+    const s = req.sheets[i];
+    if (!s || !Array.isArray(s.headers) || !Array.isArray(s.rows)) {
+      throw new ReportValidationError(`Worksheet #${i + 1} has invalid headers or rows.`);
+    }
+    if (s.rows.some((row) => !Array.isArray(row))) {
+      throw new ReportValidationError(`Worksheet #${i + 1} has a row that is not a list of cells.`);
+    }
+    totalCells += (s.rows.length + 1) * s.headers.length;
+    if (totalCells > MAX_TOTAL_CELLS) {
+      throw new ReportValidationError(
+        `Export is too large (limit ${MAX_TOTAL_CELLS.toLocaleString('en-US')} cells across all worksheets). Export fewer sections at a time.`,
+        413,
+      );
+    }
+  }
+
   const reportTitle = String(req.reportTitle ?? 'EduCore Report').slice(0, 140);
   const schoolName = String(req.schoolName ?? 'School').slice(0, 140);
   const brandDomain = String(req.brandDomain ?? 'educore.school').slice(0, 80);
diff --git a/server/templateInspector.ts b/server/templateInspector.ts
index 412f16b..ea93c4f 100644
--- a/server/templateInspector.ts
+++ b/server/templateInspector.ts
@@ -1,12 +1,15 @@
 import crypto from 'node:crypto';
 import ExcelJS from 'exceljs';
+import JSZip from 'jszip';
 
 export const MAX_TEMPLATE_BYTES = 10 * 1024 * 1024; // 10 MB
 export const ALLOWED_XLSX_MIME =
   'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 
 const MAX_ZIP_ENTRIES = 500;
-const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB zip-bomb guard
+// Zip-bomb guard. A 5 MB upload that expanded to 38 MB pushed the server from 105 MB to 766 MB RAM,
+// so the old 50 MB cap was too generous for a small instance. Real class-record templates are far smaller.
+const MAX_UNCOMPRESSED_BYTES = 15 * 1024 * 1024;
 const MAX_SCAN_ROWS = 100;
 const MAX_SCAN_COLS = 60;
 const MAX_HEADER_CANDIDATES = 5;
@@ -174,7 +177,7 @@ function scanZipCentralDirectory(buffer: Buffer): ZipScanSummary {
 
     if (totalUncompressedBytes > MAX_UNCOMPRESSED_BYTES) {
       throw new TemplateValidationError(
-        'Workbook exceeds the 50 MB safe uncompressed inspection limit (possible zip bomb).',
+        'Workbook exceeds the 15 MB safe uncompressed inspection limit (possible zip bomb).',
         422,
       );
     }
@@ -246,6 +249,40 @@ function readCellFormulaText(cell: ExcelJS.Cell): string | null {
   return null;
 }
 
+/**
+ * Removes <dataValidations> blocks from every worksheet before ExcelJS parses the file.
+ *
+ * Why: ExcelJS expands every data-validation range into per-cell objects, so load time and memory grow
+ * with the total number of validated cells. DepEd class-record templates carry thousands of stray rules
+ * left by years of copy-paste, including whole-column ones (e.g. sqref="AC1:BE1048576"). The 2024-25 TLE
+ * record has 264,027 ranges covering ~50 million cells: ExcelJS spun for 100+ s at ~2 GB RAM and never
+ * finished. With validations removed it loads in 0.3 s. Inspection never reads validations, so
+ * dropping them loses nothing the inspector reports. The uploaded original is not modified.
+ */
+export async function stripDataValidations(
+  buffer: Buffer,
+): Promise<{ buffer: Buffer; removedCount: number }> {
+  const zip = await JSZip.loadAsync(buffer);
+  let removedCount = 0;
+
+  const sheetPaths = Object.keys(zip.files).filter((name) =>
+    /^xl\/worksheets\/[^/]+\.xml$/i.test(name),
+  );
+
+  for (const path of sheetPaths) {
+    const xml = await zip.file(path)!.async('string');
+    if (!xml.includes('<dataValidations')) continue;
+
+    removedCount += (xml.match(/<dataValidation\s/g) ?? []).length;
+    zip.file(path, xml.replace(/<dataValidations\b[\s\S]*?<\/dataValidations>/g, ''));
+  }
+
+  if (removedCount === 0) return { buffer, removedCount: 0 };
+
+  const rebuilt = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
+  return { buffer: rebuilt, removedCount };
+}
+
 export async function inspectXlsxBuffer(
   buffer: Buffer,
   rawFilename: string,
@@ -332,7 +369,15 @@ export async function inspectXlsxBuffer(
 
   const workbook = new ExcelJS.Workbook();
   try {
-    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
+    const { buffer: parseable, removedCount } = await stripDataValidations(buffer);
+    if (removedCount > 0) {
+      findings.push({
+        severity: 'info',
+        code: 'DATA_VALIDATIONS_IGNORED',
+        message: `${removedCount} data-validation rule(s) (dropdown/entry restrictions) were skipped during inspection. Your uploaded file is not changed.`,
+      });
+    }
+    await workbook.xlsx.load(parseable as unknown as ArrayBuffer);
   } catch {
     throw new TemplateValidationError(
       'ExcelJS could not read this .xlsx workbook structure. Confirm the file is not password-protected or corrupted.',
```

## Step 3: create NEW test files (vitest). Keep them exactly as given
### `tests/apiGuards.test.ts`
```ts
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
```
### `tests/templateInspector.test.ts`
```ts
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { inspectXlsxBuffer, stripDataValidations } from '../server/templateInspector';

/**
 * Builds a small, valid class-record-like workbook, then injects the kind of data validations found in
 * real DepEd templates, including a whole-column rule (A1:C1048576, ~3M cells). Raw ExcelJS needs seconds
 * and hundreds of MB to expand that; the real TLE template has ~50M such cells and never finishes.
 */
async function buildWorkbookWithStrayValidations(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('INPUT DATA');
  ws.addRow(['LRN', 'Learner Name', 'Sex']);
  ws.addRow(['100000000001', 'DELA CRUZ, JUAN', 'M']);
  ws.addRow(['100000000002', 'SANTOS, MARIA', 'F']);
  ws.getCell('D2').value = { formula: 'SUM(1,2)', result: 3 };
  const clean = Buffer.from(await wb.xlsx.writeBuffer());

  const zip = await JSZip.loadAsync(clean);
  const sheetPath = 'xl/worksheets/sheet1.xml';
  const xml = await zip.file(sheetPath)!.async('string');
  const validations =
    '<dataValidations count="2">' +
    '<dataValidation type="list" allowBlank="1" sqref="A1:C1048576 WWI983052:WWI983152 JW12:JW112"><formula1>"M,F"</formula1></dataValidation>' +
    '<dataValidation type="whole" allowBlank="1" sqref="C2:C3"><formula1>0</formula1><formula2>100</formula2></dataValidation>' +
    '</dataValidations>';
  zip.file(sheetPath, xml.replace('</sheetData>', `</sheetData>${validations}`));
  return Buffer.from(await zip.generateAsync({ type: 'nodebuffer' }));
}

describe('stripDataValidations', () => {
  it('removes every validation block and reports how many rules were dropped', async () => {
    const input = await buildWorkbookWithStrayValidations();
    const { buffer, removedCount } = await stripDataValidations(input);

    expect(removedCount).toBe(2);
    const xml = await (await JSZip.loadAsync(buffer)).file('xl/worksheets/sheet1.xml')!.async('string');
    expect(xml).not.toContain('dataValidation');
    expect(xml).toContain('<sheetData>'); // real content is untouched
  });

  it('returns the original buffer untouched when there are no validations', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('A').addRow(['x']);
    const input = Buffer.from(await wb.xlsx.writeBuffer());

    const { buffer, removedCount } = await stripDataValidations(input);
    expect(removedCount).toBe(0);
    expect(buffer).toBe(input);
  });
});

describe('inspectXlsxBuffer with stray DepEd-style validations', () => {
  it('inspects normally, keeps real cell data, and reports the skipped rules', async () => {
    const input = await buildWorkbookWithStrayValidations();
    const started = Date.now();
    const report = await inspectXlsxBuffer(input, 'class-record.xlsx');
    const elapsedMs = Date.now() - started;

    // Fast path. Without the fix this fixture alone takes seconds (the real templates never finish).
    expect(elapsedMs).toBeLessThan(1500);
    expect(report.inspection_status).toBe('inspected');
    expect(report.sheet_count).toBe(1);
    expect(report.sheets[0].row_count).toBeLessThan(100);
    expect(report.sheets[0].column_count).toBeLessThan(100);
    expect(report.formula_count).toBe(1);
    expect(report.sheets[0].header_candidates[0].cells.map((c) => c.value)).toContain('Learner Name');
    expect(report.findings.some((f) => f.code === 'DATA_VALIDATIONS_IGNORED')).toBe(true);
  });
});
```

## Behaviour that must be true afterwards (verify by reading your own code)
- `POST /api/reports/xlsx` and `POST /api/templates/inspect` are each protected by: rate limit (20 requests/min per IP, then HTTP 429 with `Retry-After`) and a concurrency gate of 1 (a second simultaneous request gets HTTP 503).
- `/api/reports/xlsx` JSON body limit is `1mb`; an oversize body returns 413 and malformed JSON returns 400 (not 500), both as `{ "error": "..." }`.
- An export with more than 50,000 total cells across all sheets is rejected with `ReportValidationError` status 413 before any workbook is built; a row that is not an array is rejected with a clean validation error.
- Unknown `/api/*` routes return JSON `404 { "error": "Not found." }` (the 404 handler must be registered BEFORE the SPA catch-all and BEFORE the API error handler).
- `app.set('trust proxy', 1)` is set so rate limiting sees the real client IP behind Render.
- `inspectXlsxBuffer` calls `stripDataValidations(buffer)` before `workbook.xlsx.load(...)` and, when rules were removed, adds an info finding with code `DATA_VALIDATIONS_IGNORED`. The user's uploaded file is never modified.
- The uncompressed zip-bomb cap is 15 MB (message updated to say 15 MB).
- A realistic export (60 learners x 25 columns) still works; the DepEd class-record `.xlsx` files (about 6-8 MB uncompressed, 7 sheets, hidden sheets) must inspect successfully in a couple of seconds.

## Commit notes (what each change is for)
- `server.ts`: import the three guards; `app.set('trust proxy', 1)`; create `heavyRateLimit = createRateLimiter({ windowMs: 60_000, max: 20 })` and `heavyGate = createConcurrencyGate(1)`; put both before the handlers of the two heavy routes (before `upload.single('file')` and before `express.json`); lower JSON limit to `1mb`; add the `/api/*` JSON 404; in the API error handler, return `statusFromHttpError(err)` results before the generic 500.
- `reportWorkbookBuilder.ts`: add exported `MAX_TOTAL_CELLS = 50_000` and validate sheet shapes + total cells before building.
- `templateInspector.ts`: import JSZip, add exported `stripDataValidations`, use it before the ExcelJS load, lower the zip-bomb cap.

When finished, list the files you changed and confirm nothing else was modified.
