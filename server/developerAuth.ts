import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const SCRYPT_KEY_LEN = 64;
const MIN_PASSCODE_LENGTH = 8;

interface DeveloperSession {
  token: string;
  createdAt: number;
  expiresAt: number;
}

interface StoredClaimedCredential {
  saltHex: string;
  hashHex: string;
  claimedAt: number;
}

// Held strictly in server memory (never logged or returned to clients).
let claimedCredential: StoredClaimedCredential | null = null;
let claimInProgress = false;
const activeSessions = new Map<string, DeveloperSession>();

function pruneExpiredSessions(now = Date.now()): void {
  for (const [token, session] of activeSessions.entries()) {
    if (session.expiresAt <= now) {
      activeSessions.delete(token);
    }
  }
}

export function assertDeveloperPasscodeConfigured(isProduction: boolean): void {
  if (isProduction && !getEnvPasscode()) {
    throw new Error(
      'DEVELOPER_PASSCODE must be configured as a server-side secret before starting EduCore in production.',
    );
  }
}

function getEnvPasscode(): string | null {
  const raw = process.env.DEVELOPER_PASSCODE;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function scryptHash(passcode: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(passcode, saltHex, SCRYPT_KEY_LEN, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);
  return match ? match[1] : null;
}

function issueSession(): DeveloperSession {
  pruneExpiredSessions();
  const now = Date.now();
  const token = crypto.randomBytes(32).toString('hex');
  const session: DeveloperSession = {
    token,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  activeSessions.set(token, session);
  return session;
}

export function isDeveloperSessionValid(req: Request): boolean {
  pruneExpiredSessions();
  const token = extractBearerToken(req);
  if (!token) return false;
  const session = activeSessions.get(token);
  if (!session) return false;
  return session.expiresAt > Date.now();
}

export function getDeveloperStatus(req: Request): {
  configured: boolean;
  claimed: boolean;
  unlocked: boolean;
  expiresAt: number | null;
} {
  pruneExpiredSessions();
  const token = extractBearerToken(req);
  const session = token ? activeSessions.get(token) : undefined;
  const envPasscode = getEnvPasscode();
  return {
    configured: Boolean(envPasscode),
    claimed: Boolean(envPasscode) || Boolean(claimedCredential),
    unlocked: Boolean(session && session.expiresAt > Date.now()),
    expiresAt: session && session.expiresAt > Date.now() ? session.expiresAt : null,
  };
}

export async function claimInitialDeveloperPasscode(
  passcode: unknown,
): Promise<{ ok: true; token: string; expiresAt: number } | { ok: false; status: number; error: string }> {
  if (getEnvPasscode()) {
    return {
      ok: false,
      status: 409,
      error: 'Developer access is already configured via server environment secrets.',
    };
  }
  if (claimedCredential || claimInProgress) {
    return {
      ok: false,
      status: 409,
      error: 'Developer passcode has already been claimed or is being claimed on this server instance.',
    };
  }
  if (typeof passcode !== 'string' || passcode.trim().length < MIN_PASSCODE_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Choose a developer passcode of at least ${MIN_PASSCODE_LENGTH} characters.`,
    };
  }

  // Set this synchronously before the first await so concurrent requests cannot
  // both pass the first-run check while scrypt is deriving their hashes.
  claimInProgress = true;
  try {
    const saltHex = crypto.randomBytes(16).toString('hex');
    const derived = await scryptHash(passcode.trim(), saltHex);
    claimedCredential = {
      saltHex,
      hashHex: derived.toString('hex'),
      claimedAt: Date.now(),
    };

    const session = issueSession();
    return { ok: true, token: session.token, expiresAt: session.expiresAt };
  } finally {
    claimInProgress = false;
  }
}

export async function verifyAndUnlockDeveloper(
  passcode: unknown,
): Promise<{ ok: true; token: string; expiresAt: number } | { ok: false; status: number; error: string }> {
  if (typeof passcode !== 'string' || passcode.trim().length === 0) {
    return { ok: false, status: 400, error: 'Enter the developer passcode.' };
  }

  const candidate = passcode.trim();
  const envPasscode = getEnvPasscode();

  if (envPasscode) {
    const valid = timingSafeCompareStrings(candidate, envPasscode);
    if (!valid) {
      return { ok: false, status: 401, error: 'Incorrect developer passcode.' };
    }
    const session = issueSession();
    return { ok: true, token: session.token, expiresAt: session.expiresAt };
  }

  if (!claimedCredential) {
    return {
      ok: false,
      status: 409,
      error: 'No developer passcode has been set yet. Complete first-run setup first.',
    };
  }

  const derived = await scryptHash(candidate, claimedCredential.saltHex);
  const expected = Buffer.from(claimedCredential.hashHex, 'hex');
  const valid =
    derived.length === expected.length && crypto.timingSafeEqual(derived, expected);

  if (!valid) {
    return { ok: false, status: 401, error: 'Incorrect developer passcode.' };
  }

  const session = issueSession();
  return { ok: true, token: session.token, expiresAt: session.expiresAt };
}

export function revokeDeveloperSession(req: Request): void {
  const token = extractBearerToken(req);
  if (token) {
    activeSessions.delete(token);
  }
}

export function requireDeveloperAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isDeveloperSessionValid(req)) {
    res.status(401).json({ error: 'Developer authentication required.' });
    return;
  }
  next();
}
