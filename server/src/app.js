
import express from 'express';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asyncHandler } from './middleware/asyncHandler.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import analyticsRouter from './routes/analytics.js';
import equipmentRouter from './routes/equipment.js';
import faultsRouter from './routes/faults.js';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import { requireAuth, requireCsrf } from './middleware/auth.js';

const app = express();

const trustedProxies = (process.env.TRUST_PROXY || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

if (trustedProxies.some((value) =>
  ['*', 'all', 'true'].includes(value.toLowerCase()) || /\/0$/.test(value)
)) {
  throw new Error('TRUST_PROXY must list explicit trusted proxy addresses or subnets; wildcard trust is not allowed.');
}

if (trustedProxies.length) app.set('trust proxy', trustedProxies);

app.use(express.json());

const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.get('origin');

  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    return res.sendStatus(204);
  }

  next();
});

const authenticated = asyncHandler(requireAuth);

app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/analytics', authenticated, requireCsrf, analyticsRouter);
app.use('/api/equipment', authenticated, requireCsrf, equipmentRouter);
app.use('/api/faults', authenticated, requireCsrf, faultsRouter);

// Preserve JSON error responses for unknown API routes.
app.use('/api', notFoundHandler);

// Serve the React frontend in production.
if (process.env.NODE_ENV === 'production') {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const clientDist = resolve(currentDir, '../../client/dist');

  app.use(express.static(clientDist));

  app.get('*', (req, res, next) => {
    if (!req.accepts('html')) return next();

    res.sendFile(resolve(clientDist, 'index.html'));
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
