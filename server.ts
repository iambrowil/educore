import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  ReportValidationError,
  buildReportWorkbookBuffer,
} from './server/reportWorkbookBuilder.ts';
import {
  MAX_TEMPLATE_BYTES,
  TemplateValidationError,
  inspectXlsxBuffer,
} from './server/templateInspector.ts';
import {
  createConcurrencyGate,
  createRateLimiter,
  statusFromHttpError,
} from './server/apiGuards.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.API_PORT || process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_TEMPLATE_BYTES,
    files: 1,
  },
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  // Render sits behind a proxy; trust one hop so req.ip is the real client (needed for rate limiting).
  app.set('trust proxy', 1);

  // Stopgap abuse guards for the two expensive endpoints (see server/apiGuards.ts).
  const heavyRateLimit = createRateLimiter({ windowMs: 60_000, max: 20 });
  // One at a time: inspecting a real DepEd class record peaks near 170 MB above baseline (measured),
  // so two in parallel would not fit a 512 MB instance.
  const heavyGate = createConcurrencyGate(1);

  // Baseline response hardening headers (iframe embedding remains permitted for preview).
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'educore-api' });
  });

  // Read-only in-memory .xlsx structural inspection endpoint.
  // Uploaded bytes are never written to local disk and formulas/macros are never executed.
  app.post(
    '/api/templates/inspect',
    heavyRateLimit,
    heavyGate,
    upload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Attach a single .xlsx workbook under the "file" field.' });
          return;
        }

        const report = await inspectXlsxBuffer(req.file.buffer, req.file.originalname);
        res.status(report.inspection_status === 'rejected' ? 422 : 200).json(report);
      } catch (err) {
        next(err);
      }
    },
  );

  // Formatted .xlsx report generator for grading sheets, summaries, and consolidated reports.
  app.post(
    '/api/reports/xlsx',
    heavyRateLimit,
    heavyGate,
    express.json({ limit: '1mb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { buffer, filename } = await buildReportWorkbookBuffer(req.body);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.send(buffer);
      } catch (err) {
        next(err);
      }
    },
  );

  // Unknown API routes must return a JSON 404, not the SPA's index.html.
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found.' });
  });

  // API error handler — return safe, plain-language errors without stack traces.
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File exceeds the 10 MB upload limit.' });
        return;
      }
      res.status(400).json({ error: 'Invalid upload request. Attach one .xlsx file.' });
      return;
    }

    if (err instanceof TemplateValidationError || err instanceof ReportValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }

    const httpError = statusFromHttpError(err);
    if (httpError) {
      res.status(httpError.status).json({ error: httpError.message });
      return;
    }

    res.status(500).json({ error: 'Unexpected error while processing request.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EduCore server listening on http://localhost:${PORT}`);
  });
}

void startServer();
