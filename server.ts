import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { provisionTeacherAccount, teacherInviteSchema } from './server/memberProvisioning.ts';
import { provisionStudentAccount, studentInviteSchema } from './server/studentProvisioning.ts';
import { calculateAndSubmitGradeBatch, GradeSubmissionError } from './server/gradeSubmission.ts';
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
  ReportValidationError,
  buildReportWorkbookBuffer,
} from './server/reportWorkbookBuilder.ts';
import {
  MAX_TEMPLATE_BYTES,
  TemplateValidationError,
  inspectXlsxBuffer,
} from './server/templateInspector.ts';
import { assertApiAuthConfigured, requireSchoolPermission } from './server/auth.ts';
import {
  createConcurrencyGate,
  createRateLimiter,
  statusFromHttpError,
} from './server/apiGuards.ts';
import {
  EcrUploadError,
  MAX_ECR_PDF_BYTES,
  storeEcrPdf,
} from './server/ecrUpload.ts';
import { runEcrExtractionWorker } from './server/ecrExtractionWorker.ts';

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

const ecrPdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ECR_PDF_BYTES,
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

  // Trusted grade calculation: source rows are read through the teacher's RLS-scoped client,
  // while the deterministic engine and computed-result writes run on the server.
  app.post(
    '/api/teacher/gradebook/submit',
    heavyRateLimit,
    requireSchoolPermission('assessments.manage_assigned', true),
    express.json({ limit: '32kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = z.object({ classOfferingId: z.string().uuid() }).safeParse(req.body);
        const schoolId = String(req.headers['x-educore-school-id'] ?? '');
        const authorization = req.headers.authorization;
        const tokenMatch = typeof authorization === 'string' ? authorization.match(/^Bearer\s+(.+)$/i) : null;
        if (!parsed.success || !/^[0-9a-f-]{36}$/i.test(schoolId) || !tokenMatch) {
          res.status(400).json({ error: 'Provide a valid active school and class offering.' });
          return;
        }
        const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
        const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
          || process.env.VITE_SUPABASE_ANON_KEY?.trim() || '';
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !publicKey || !serviceRoleKey) {
          res.status(503).json({ error: 'Trusted grade submission is not configured. Verify the server Supabase keys.' });
          return;
        }
        const userClient = createClient(supabaseUrl, publicKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          global: { headers: { Authorization: 'Bearer ' + tokenMatch[1] } },
        });
        const { data: authData, error: authError } = await userClient.auth.getUser(tokenMatch[1]);
        if (authError || !authData.user) {
          res.status(401).json({ error: 'Your Supabase session is invalid or expired.' });
          return;
        }
        const adminClient = createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const result = await calculateAndSubmitGradeBatch(
          userClient,
          adminClient,
          schoolId,
          parsed.data.classOfferingId,
        );
        res.status(201).json({ ok: true, ...result });
      } catch (err) {
        if (err instanceof GradeSubmissionError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        next(err);
      }
    },
  );



  // Original ECR PDFs remain in a private bucket. This endpoint returns a
  // 60-second signed URL only after the caller-scoped database access check.
  app.get(
    '/api/ecr/submissions/:submissionId/file',
    heavyRateLimit,
    async (req: Request, res: Response) => {
      try {
        const submissionId = String(req.params.submissionId ?? '');
        const authorization = req.headers.authorization;
        const tokenMatch = typeof authorization === 'string'
          ? authorization.match(/^Bearer\\s+(.+)$/i)
          : null;
        if (!/^[0-9a-f-]{36}$/i.test(submissionId) || !tokenMatch) {
          res.status(400).json({ error: 'Provide a valid session and ECR submission ID.' });
          return;
        }

        const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
        const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
          || process.env.VITE_SUPABASE_ANON_KEY?.trim() || '';
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !publicKey || !serviceRoleKey) {
          res.status(503).json({ error: 'Secure ECR file access is not configured.' });
          return;
        }

        const userClient = createClient(supabaseUrl, publicKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } },
        });
        const { data: authData, error: authError } = await userClient.auth.getUser(tokenMatch[1]);
        if (authError || !authData.user) {
          res.status(401).json({ error: 'Your Supabase session is invalid or expired.' });
          return;
        }

        const { data: accessRows, error: accessError } = await userClient.rpc(
          'get_ecr_submission_file_access',
          { p_submission_id: submissionId },
        );
        const access = Array.isArray(accessRows) ? accessRows[0] : accessRows;
        if (accessError || !access?.storage_bucket || !access?.storage_path) {
          res.status(403).json({ error: 'You are not authorized to access this original ECR PDF.' });
          return;
        }

        const adminClient = createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const { data: signed, error: signedError } = await adminClient.storage
          .from(access.storage_bucket)
          .createSignedUrl(access.storage_path, 60, { download: false });
        if (signedError || !signed?.signedUrl) {
          res.status(503).json({ error: 'The original ECR PDF could not be opened securely.' });
          return;
        }

        res.setHeader('Cache-Control', 'no-store');
        res.json({ url: signed.signedUrl, fileName: access.original_file_name });
      } catch {
        res.status(500).json({ error: 'Secure ECR file access failed.' });
      }
    },
  );

  // PDF-first ECR intake. The caller's JWT must pass a database authorization RPC
  // before the service-role client is allowed to write to the private storage bucket.
  app.post(
    '/api/teacher/ecr/upload',
    heavyRateLimit,
    heavyGate,
    ecrPdfUpload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Attach one PDF using the "file" field.' });
          return;
        }

        const schoolId = String(req.headers['x-educore-school-id'] ?? '');
        const authorization = req.headers.authorization;
        const tokenMatch = typeof authorization === 'string'
          ? authorization.match(/^Bearer\s+(.+)$/i)
          : null;
        const classOfferingId = String(req.body?.classOfferingId ?? '');
        if (!/^[0-9a-f-]{36}$/i.test(schoolId)
          || !/^[0-9a-f-]{36}$/i.test(classOfferingId)
          || !tokenMatch) {
          res.status(400).json({ error: 'Provide a valid session, active school, and subject offering.' });
          return;
        }
        if (!req.file.originalname.toLowerCase().endsWith('.pdf')) {
          res.status(415).json({ error: 'Only PDF ECR files are accepted.' });
          return;
        }

        const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
        const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
          || process.env.VITE_SUPABASE_ANON_KEY?.trim() || '';
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !publicKey || !serviceRoleKey) {
          res.status(503).json({ error: 'ECR upload is not configured. Verify the server-side Supabase keys.' });
          return;
        }

        const userClient = createClient(supabaseUrl, publicKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } },
        });
        const { data: authData, error: authError } = await userClient.auth.getUser(tokenMatch[1]);
        if (authError || !authData.user) {
          res.status(401).json({ error: 'Your Supabase session is invalid or expired.' });
          return;
        }

        const { data: allowed, error: accessError } = await userClient.rpc('assert_ecr_upload_access', {
          p_school_id: schoolId,
          p_class_offering_id: classOfferingId,
        });
        if (accessError || allowed !== true) {
          res.status(403).json({ error: 'You are not authorized to upload an ECR for this subject offering.' });
          return;
        }

        const adminClient = createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const stored = await storeEcrPdf({
          adminClient,
          schoolId,
          classOfferingId,
          uploadedBy: authData.user.id,
          originalFileName: req.file.originalname,
          buffer: req.file.buffer,
        });
        res.status(202).json({
          ok: true,
          ...stored,
          message: 'The original ECR PDF is stored privately and queued for extraction. No grade has been verified or published.',
        });
      } catch (err) {
        if (err instanceof EcrUploadError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        next(err);
      }
    },
  );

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

  // Formatted .xlsx report generator for grading sheets, summaries, and consolidated reports.
  app.post(
    '/api/reports/xlsx',
    requireSchoolPermission('results.read_school', isProduction),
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
        res.status(413).json({ error: 'Uploaded file exceeds the configured upload size limit.' });
        return;
      }
      res.status(400).json({ error: 'Invalid upload request. Attach one supported file.' });
      return;
    }

    if (err instanceof EcrUploadError || err instanceof TemplateValidationError || err instanceof ReportValidationError) {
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

  const extractionSupabaseUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
  const extractionServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  if (process.env.ECR_GEMINI_EXTRACTION_ENABLED?.trim().toLowerCase() === 'true'
    && process.env.GEMINI_API_KEY?.trim()
    && extractionSupabaseUrl
    && extractionServiceKey) {
    const extractionAdminClient = createClient(extractionSupabaseUrl, extractionServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    void runEcrExtractionWorker(extractionAdminClient);
  }
}

void startServer();
