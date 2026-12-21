import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  countAdminUsers,
  createUserAccount,
  getAuthUserByEmail,
  getAuthUserById,
  DEFAULT_USER_PROFILE
} from './db.js';
import { AuthUser, UserRole } from '../types/index.js';

// Runtime secret: uses process.env.JWT_SECRET if set, otherwise cryptographically random per-process secret.
const RUNTIME_JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const JWT_EXPIRY = '12h';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    },
    RUNTIME_JWT_SECRET,
    { expiresIn: JWT_EXPIRY }
  );
}

export function verifyAuthToken(token: string): { sub: string; role: UserRole } | null {
  try {
    const decoded = jwt.verify(token, RUNTIME_JWT_SECRET) as { sub?: string; role?: UserRole };
    if (!decoded?.sub || (decoded.role !== 'ADMIN' && decoded.role !== 'USER')) {
      return null;
    }
    return { sub: decoded.sub, role: decoded.role };
  } catch {
    return null;
  }
}

export async function optionalAuthMiddleware(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const payload = verifyAuthToken(token);
    if (payload) {
      const user = await getAuthUserById(payload.sub);
      if (user) {
        req.user = user;
      }
    }
  }
  next();
}

export async function requireAuthMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Provide a valid Bearer token.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
    return;
  }
  const user = await getAuthUserById(payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  req.user = user;
  next();
}

export function requireAdminMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.role !== 'ADMIN') {
    res.status(403).json({ error: 'Admin privileges required to perform this action.' });
    return;
  }
  next();
}

export function resolveEffectiveUserId(req: AuthenticatedRequest): string {
  return req.user ? req.user.id : DEFAULT_USER_PROFILE.id;
}

export async function registerStandardUser(params: {
  name: string;
  email: string;
  password: string;
  piiConsentAi?: boolean;
}): Promise<{ user: AuthUser; token: string }> {
  const existing = await getAuthUserByEmail(params.email);
  if (existing) {
    throw new Error('An account with this email already exists.');
  }
  const passwordHash = await bcrypt.hash(params.password, 10);
  // Strictly assign USER role on public registration — never accept role from request body!
  const user = await createUserAccount({
    name: params.name,
    email: params.email,
    passwordHash,
    role: 'USER',
    piiConsentAi: Boolean(params.piiConsentAi)
  });
  const token = signAuthToken(user);
  return { user, token };
}

export async function loginUserWithCredentials(params: {
  email: string;
  password: string;
}): Promise<{ user: AuthUser; token: string }> {
  const existing = await getAuthUserByEmail(params.email);
  if (!existing) {
    throw new Error('Invalid email or password.');
  }
  const match = await bcrypt.compare(params.password, existing.passwordHash);
  if (!match) {
    throw new Error('Invalid email or password.');
  }
  const user: AuthUser = {
    id: existing.id,
    email: existing.email,
    name: existing.name,
    role: existing.role,
    piiConsentAi: existing.piiConsentAi,
    createdAt: existing.createdAt
  };
  const token = signAuthToken(user);
  return { user, token };
}

const AUTH_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const AUTH_ATTEMPT_MAX = 20;
const authAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkAuthRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(key, { count: 1, resetAt: now + AUTH_ATTEMPT_WINDOW_MS });
    return true;
  }
  if (entry.count >= AUTH_ATTEMPT_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

function constantTimeSecretEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export async function bootstrapInitialAdmin(params: {
  name: string;
  email: string;
  password: string;
  passcode?: string;
  adminPasscode?: string;
}): Promise<{ user: AuthUser; token: string }> {
  const adminCount = await countAdminUsers();
  if (adminCount > 0) {
    throw new Error('Admin account already exists. Ask an existing Admin or sign in.');
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    const providedPasscode = (params.passcode ?? params.adminPasscode ?? '').trim();
    if (!providedPasscode || !constantTimeSecretEqual(providedPasscode, envPasscode)) {
      throw new Error('Invalid admin verification passcode.');
    }
  }

  const existingEmail = await getAuthUserByEmail(params.email);
  if (existingEmail) {
    throw new Error('This email is already registered.');
  }

  const passwordHash = await bcrypt.hash(params.password, 10);
  const user = await createUserAccount({
    name: params.name,
    email: params.email,
    passwordHash,
    role: 'ADMIN',
    piiConsentAi: false
  });
  const token = signAuthToken(user);
  return { user, token };
}
