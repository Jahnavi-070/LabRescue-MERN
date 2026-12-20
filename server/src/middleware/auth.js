import crypto from 'node:crypto';
import Session from '../models/Session.js';
import { AppError } from './AppError.js';

export const SESSION_COOKIE = 'labrescue_session';
export const CSRF_COOKIE = 'labrescue_csrf';

export function hashToken(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const separator = part.indexOf('=');
        if (separator === -1) return [part, ''];
        try {
          return [part.slice(0, separator), decodeURIComponent(part.slice(separator + 1))];
        } catch {
          throw new AppError(400, 'Malformed cookie header.');
        }
      })
  );
}

export function cookieValue(name, value, options = {}) {
  const secure = process.env.NODE_ENV === 'production';
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax'
  ];
  if (secure) parts.push('Secure');
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge / 1000)}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  return parts.join('; ');
}

export function csrfCookieValue(token) {
  const secure = process.env.NODE_ENV === 'production';
  const parts = [
    `${CSRF_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'SameSite=Lax'
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export async function requireAuth(req, _res, next) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return next(new AppError(401, 'Authentication required.'));

  const session = await Session.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() }
  }).lean();
  if (!session) return next(new AppError(401, 'Authentication required.'));

  req.auth = { username: session.username, sessionId: String(session._id), csrfToken: session.csrfToken };
  next();
}

export function requireCsrf(req, _res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[CSRF_COOKIE];
  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken || !req.auth ||
    cookieToken.length !== req.auth.csrfToken.length ||
    headerToken.length !== req.auth.csrfToken.length ||
    !crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(req.auth.csrfToken)) ||
    !crypto.timingSafeEqual(Buffer.from(headerToken), Buffer.from(req.auth.csrfToken))) {
    return next(new AppError(403, 'Invalid CSRF token.'));
  }
  next();
}
