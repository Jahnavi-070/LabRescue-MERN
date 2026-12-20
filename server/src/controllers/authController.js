import crypto from 'node:crypto';
import AdminAccount from '../models/AdminAccount.js';
import Session from '../models/Session.js';
import LoginAttempt from '../models/LoginAttempt.js';
import { AppError } from '../middleware/AppError.js';
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  csrfCookieValue,
  cookieValue,
  hashToken,
  parseCookies
} from '../middleware/auth.js';
import { hashPassword } from '../services/passwordService.js';

const SESSION_TTL_MS = Math.min(
  24,
  Math.max(1, Number(process.env.SESSION_TTL_HOURS) || 8)
) * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function secureEqual(left, right) {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

export async function recordLoginAttempt(
  ip,
  now = new Date(),
  loginAttemptModel = LoginAttempt
) {
  const resetAt = new Date(now.getTime() + RATE_WINDOW_MS);
  return loginAttemptModel.findOneAndUpdate(
    { ip },
    [{
      $set: {
        ip,
        count: {
          $cond: [
            { $and: [{ $ne: ['$resetAt', null] }, { $gt: ['$resetAt', now] }] },
            { $add: [{ $ifNull: ['$count', 0] }, 1] },
            1
          ]
        },
        resetAt: {
          $cond: [
            { $and: [{ $ne: ['$resetAt', null] }, { $gt: ['$resetAt', now] }] },
            '$resetAt',
            resetAt
          ]
        }
      }
    }],
    { upsert: true, returnDocument: 'after', updatePipeline: true }
  ).lean();
}

export async function ensureAdminAccount(AdminAccountModel = AdminAccount) {
  const username = process.env.ADMIN_USERNAME;
  if (!username) {
    throw new Error('ADMIN_USERNAME is required for administrator bootstrap.');
  }
  const normalized = username.trim().toLowerCase();
  const existing = await AdminAccountModel.findOne({ username: normalized });
  if (existing) return existing;

  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    throw new Error('ADMIN_PASSWORD is required to create the initial administrator account.');
  }
  const { hash: passwordHash, salt: passwordSalt } = hashPassword(password);
  return AdminAccountModel.create({
    username: normalized,
    passwordHash,
    passwordSalt
  });
}

export function getCsrf(_req, res) {
  const token = crypto.randomBytes(32).toString('hex');
  res.setHeader('Set-Cookie', csrfCookieValue(token));
  res.json({ csrfToken: token });
}

export async function login(req, res, { loginAttemptModel = LoginAttempt } = {}) {
  const cookies = parseCookies(req.headers.cookie);
  const headerToken = req.get('x-csrf-token');
  if (!cookies[CSRF_COOKIE] || !headerToken ||
    cookies[CSRF_COOKIE] !== headerToken) {
    throw new AppError(403, 'Invalid CSRF token.');
  }

  const username = typeof req.body?.username === 'string'
    ? req.body.username.trim().toLowerCase()
    : '';
  const password = typeof req.body?.password === 'string'
    ? req.body.password
    : '';
  if (!username || !password) throw new AppError(400, 'Username and password are required.');

  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const attempts = await recordLoginAttempt(ip, new Date(), loginAttemptModel);
  if (attempts.count > MAX_ATTEMPTS) {
    throw new AppError(429, 'Too many login attempts. Try again later.');
  }

  const account = await AdminAccount.findOne({ username });
  const valid = account &&
    secureEqual(hashPassword(password, account.passwordSalt).hash, account.passwordHash);

  if (!valid) {
    throw new AppError(401, 'Invalid username or password.');
  }

  await LoginAttempt.deleteOne({ ip });
  const existingCookies = parseCookies(req.headers.cookie);
  if (existingCookies[SESSION_COOKIE]) {
    await Session.deleteOne({ tokenHash: hashToken(existingCookies[SESSION_COOKIE]) });
  }
  const sessionToken = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await Session.create({
    tokenHash: hashToken(sessionToken),
    csrfToken,
    username,
    expiresAt
  });

  res.setHeader('Set-Cookie', [
    cookieValue(SESSION_COOKIE, sessionToken, { expires: expiresAt, maxAge: SESSION_TTL_MS }),
    csrfCookieValue(csrfToken)
  ]);
  res.json({ item: { username }, csrfToken });
}

export async function me(req, res) {
  res.json({ item: { username: req.auth.username, csrfToken: req.auth.csrfToken } });
}

export async function logout(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE]) {
    await Session.deleteOne({ tokenHash: hashToken(cookies[SESSION_COOKIE]) });
  }
  const expired = new Date(0);
  res.setHeader('Set-Cookie', [
    cookieValue(SESSION_COOKIE, '', { expires: expired, maxAge: 0 }),
    csrfCookieValue('')
  ]);
  res.status(204).end();
}
