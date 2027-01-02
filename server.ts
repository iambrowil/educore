import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { provisionTeacherAccount, teacherInviteSchema } from './server/memberProvisioning.ts';
import { provisionStudentAccount, studentInviteSchema } from './server/studentProvisioning.ts';
import multer from 'multer';
import { z } from 'zod';
import {
  assertDeveloperPasscodeConfigured,
  claimInitialDeveloperPasscode,
  getDeveloperStatus,
  revokeDeveloperSession,
  verifyAndUnlockDeveloper,
} from './server/developerAuth.ts';
import {
  MAX_TEMPLATE_BYTES,
  TemplateValidationError,
  inspectXlsxBuffer,
} from './server/templateInspector.ts';
import { assertApiAuthConfigured, requirePlatformSuperAdmin, requireSchoolPermission } from './server/auth.ts';
import {
  createConcurrencyGate,
  createRateLimiter,
  statusFromHttpError,
} from './server/apiGuards.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.API_PORT || process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const legacyBatchDispositionRequestSchema = z.object({
  schoolId: z.string().uuid(),
  batchIds: z.array(z.string().uuid()).min(1).max(500),
  reason: z.string().trim().min(5).max(500),
  changeReference: z.string().trim().min(1).max(200),
});

const legacyBatchDispositionCorrectionSchema = z.object({
  dispositionId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
  changeReference: z.string().trim().min(1).max(200),
  correctionDetails: z.record(z.string(), z.unknown()).default({}),
});


const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_TEMPLATE_BYTES,
    files: 1,
  },
});

/**
 * Rejects cross-site browser POST requests to /api/* while remaining compatible with
 * reverse proxies and same-origin SPA calls.
 */
function enforceSameOriginPost(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }

  const fetchSite = req.headers['sec-fetch-site'];
  if (fetchSite === 'cross-site') {
    res.status(403).json({ error: 'Cross-site requests to this API are blocked.' });
    return;
  }

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim().length > 0 && origin !== 'null') {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const forwardedHost =
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
          : '';
      const requestHost = (forwardedHost || req.headers.host || '').toLowerCase();

      if (requestHost && originHost !== requestHost) {
        res.status(403).json({ error: 'Request origin is not permitted for this API.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid request origin header.' });
      return;
    }
  }

  next();
}

async function startServer() {
  // Never expose first-run developer setup on a public production deployment.
  // Fail closed rather than allowing the first visitor to claim owner access.
  assertDeveloperPasscodeConfigured(isProduction);
  assertApiAuthConfigured(isProduction);

  const app = express();
  app.disable('x-powered-by');
  // Render sits behind a proxy; trust one hop so req.ip is the real client (needed for rate limiting).
  app.set('trust proxy', 1);

  const generalApiLimiter = createRateLimiter({ windowMs: 60_000, max: 90 });
  const developerAuthLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 10 });
  const memberProvisioningLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 8 });
  const platformOperationLimiter = createRateLimiter({ windowMs: 60_000, max: 5 });

  // Stopgap abuse guards for the two expensive endpoints (see server/apiGuards.ts).
  const heavyRateLimit = createRateLimiter({ windowMs: 60_000, max: 20 });
  // One at a time: inspecting a real DepEd class record peaks near 170 MB above baseline (measured),
  // so two in parallel would not fit a 512 MB instance.
  const heavyGate = createConcurrencyGate(1);

  // Baseline response hardening headers (iframe embedding remains permitted for preview).
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    const forwardedProto = req.headers['x-forwarded-proto'];
    if (isProduction && (req.secure || forwardedProto === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Apply general rate limit and no-store cache headers to all API routes.
  app.use('/api', generalApiLimiter, enforceSameOriginPost, (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'educore-api' });
  });

  // Named platform-operator workflow for retiring legacy grade batches.
  // The browser supplies only the user's JWT and reviewed inputs; the actor ID comes
  // from verified middleware, and the service-role key never leaves this server.
  app.post(
    '/api/platform/legacy-batch-dispositions',
    platformOperationLimiter,
    requirePlatformSuperAdmin(),
    express.json({ limit: '32kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = legacyBatchDispositionRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Provide a school, reviewed batch IDs, reason, and change reference.' });
          return;
        }
        const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !serviceRoleKey) {
          res.status(503).json({ error: 'The server-side disposition operation is not configured.' });
          return;
        }
        const admin = createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const { data, error } = await admin.rpc('dispose_legacy_grade_batches', {
          p_actor_id: String(res.locals.platformOperatorId),
          p_school_id: parsed.data.schoolId,
          p_batch_ids: parsed.data.batchIds,
          p_reason: parsed.data.reason,
          p_change_reference: parsed.data.changeReference,
        });
        if (error) {
          const status = error.code === '42501' ? 403
            : error.code === 'P0002' ? 404
              : error.code === '55000' ? 409
                : error.code === '22023' ? 400 : 500;
          res.status(status).json({ error: 'The legacy batch disposition operation was rejected.', code: error.code });
          return;
        }
        res.status(200).json(data);
      } catch (err) {
        next(err);
      }
    },
  );

  app.post(
    '/api/platform/legacy-batch-disposition-corrections',
    platformOperationLimiter,
    requirePlatformSuperAdmin(),
    express.json({ limit: '32kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = legacyBatchDispositionCorrectionSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Provide a disposition, correction reason, change reference, and object details.' });
          return;
        }
        const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !serviceRoleKey) {
          res.status(503).json({ error: 'The server-side correction operation is not configured.' });
          return;
        }
        const admin = createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const { data, error } = await admin.rpc('record_legacy_batch_disposition_correction', {
          p_actor_id: String(res.locals.platformOperatorId),
          p_disposition_id: parsed.data.dispositionId,
          p_reason: parsed.data.reason,
          p_change_reference: parsed.data.changeReference,
          p_correction_details: parsed.data.correctionDetails,
        });
        if (error) {
          const status = error.code === '42501' ? 403
            : error.code === 'P0002' ? 404
              : error.code === '55000' ? 409
                : error.code === '22023' ? 400 : 500;
          res.status(status).json({ error: 'The disposition correction was rejected.', code: error.code });
          return;
        }
        res.status(200).json({ correctionId: data });
      } catch (err) {
        next(err);
      }
    },
  );

  // Trusted teacher invitation and school-membership provisioning.
  // This route always verifies a real JWT + memberships.manage permission, even in preview.
  app.post(
    '/api/admin/teachers/invite',
    memberProvisioningLimiter,
    requireSchoolPermission('memberships.manage', true),
    express.json({ limit: '16kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = teacherInviteSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Check the teacher name, email, employee number, and position title.' });
          return;
        }

        const schoolId = String(req.headers['x-educore-school-id'] ?? '');
        const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !serviceRoleKey) {
          res.status(503).json({ error: 'Teacher invitations are not configured. Add the server-only SUPABASE_SERVICE_ROLE_KEY.' });
          return;
        }

        const admin = createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const result = await provisionTeacherAccount(admin, schoolId, parsed.data);
        if (!result.ok) {
          res.status(result.status ?? 500).json({ error: result.error ?? 'Could not provision teacher.' });
          return;
        }
        res.status(201).json({ ok: true, teacherId: result.teacherId, invitationSent: true });
      } catch (err) {
        next(err);
      }
    },
  );

  // Invite an existing learner record without granting staff membership or permissions.
  app.post(
    '/api/admin/students/invite',
    memberProvisioningLimiter,
    requireSchoolPermission('academics.manage', true),
    express.json({ limit: '8kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = studentInviteSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Provide a valid learner record ID and email address.' });
          return;
        }

        const schoolId = String(req.headers['x-educore-school-id'] ?? '');
        const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !serviceRoleKey) {
          res.status(503).json({ error: 'Student invitations are not configured. Add the server-only SUPABASE_SERVICE_ROLE_KEY.' });
          return;
        }

        const admin = createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const result = await provisionStudentAccount(admin, schoolId, parsed.data);
        if (!result.ok) {
          res.status(result.status ?? 500).json({ error: result.error ?? 'Could not provision learner account.' });
          return;
        }
        res.status(201).json({ ok: true, studentId: result.studentId, invitationSent: true });
      } catch (err) {
        next(err);
      }
    },
  );

  // Retired 2026-12-29: EduCore does not compute grades (see migration 0044).
  app.post('/api/teacher/gradebook/submit', (_req: Request, res: Response) => {
    res.status(410).json({ error: 'Score entry and grade calculation have been retired. EduCore records teacher-issued grades only.' });
  });

  // Hidden Original Owner / Developer passcode verification routes.
  app.get('/api/developer/status', (req: Request, res: Response) => {
    res.json(getDeveloperStatus(req));
  });

  app.post(
    '/api/developer/setup',
    developerAuthLimiter,
    express.json({ limit: '8kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (isProduction) {
          res.status(404).json({ error: 'Developer first-run setup is disabled in production.' });
          return;
        }
        const result = await claimInitialDeveloperPasscode(req.body?.passcode);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.status(201).json({
          unlocked: true,
          token: result.token,
          expiresAt: result.expiresAt,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.post(
    '/api/developer/unlock',
    developerAuthLimiter,
    express.json({ limit: '8kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await verifyAndUnlockDeveloper(req.body?.passcode);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({
          unlocked: true,
          token: result.token,
          expiresAt: result.expiresAt,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.post('/api/developer/lock', (req: Request, res: Response) => {
    revokeDeveloperSession(req);
    res.json({ unlocked: false });
  });

  // Read-only in-memory .xlsx structural inspection endpoint.
  // Uploaded bytes are never written to local disk and formulas/macros are never executed.
  app.post(
    '/api/templates/inspect',
    requireSchoolPermission('templates.manage', isProduction),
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

  // Disabled for the pilot: browser-supplied worksheet rows are not an authorized export source.
  // Re-enable only after the server builds exports from authorized official database rows.
  app.post('/api/reports/xlsx', (_req: Request, res: Response) => {
    res.status(410).json({ error: 'Browser-supplied spreadsheet exports are disabled for the pilot.' });
  });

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

    if (err instanceof TemplateValidationError) {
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
