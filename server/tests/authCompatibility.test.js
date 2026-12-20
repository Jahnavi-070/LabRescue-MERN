import assert from 'node:assert/strict';
import { test } from 'node:test';
import { login, recordLoginAttempt } from '../src/controllers/authController.js';

test('login attempt pipeline uses Mongoose 9 pipeline and after-document options', async () => {
  let captured;
  const expected = { ip: '127.0.0.1', count: 2, resetAt: new Date('2026-12-20T10:00:00Z') };
  const model = {
    findOneAndUpdate(filter, update, options) {
      captured = { filter, update, options };
      return { lean: async () => expected };
    }
  };
  const now = new Date('2026-12-20T09:45:00Z');

  const result = await recordLoginAttempt('127.0.0.1', now, model);

  assert.equal(result, expected);
  assert.deepEqual(captured.filter, { ip: '127.0.0.1' });
  assert.equal(Array.isArray(captured.update), true);
  assert.deepEqual(captured.options, {
    upsert: true,
    returnDocument: 'after',
    updatePipeline: true
  });
});

test('invalid login CSRF tokens do not consume or lock out the IP rate limit', async () => {
  let attemptsRecorded = false;
  const request = {
    ip: '192.0.2.8',
    headers: { cookie: 'labrescue_csrf=valid-token' },
    get: () => 'invalid-token',
    body: { username: 'admin@example.invalid', password: 'fictional-test-password' }
  };

  await assert.rejects(
    login(request, {}, {
      loginAttemptModel: {
        findOneAndUpdate() {
          attemptsRecorded = true;
          throw new Error('Rate-limit storage should not be called for invalid CSRF.');
        }
      }
    }),
    { status: 403, message: 'Invalid CSRF token.' }
  );
  assert.equal(attemptsRecorded, false);
});

test('proxy trust configuration rejects broad ranges and accepts explicit proxies', async () => {
  const previous = process.env.TRUST_PROXY;
  try {
    for (const [index, value] of ['*', '192.0.2.8/0'].entries()) {
      process.env.TRUST_PROXY = value;
      await assert.rejects(
        import(`../src/app.js?unsafe-proxy=${index}`),
        /TRUST_PROXY must list explicit trusted proxy addresses or subnets/
      );
    }
    process.env.TRUST_PROXY = '192.0.2.8, 198.51.100.0/24';
    const { default: app } = await import('../src/app.js?explicit-proxy-test');
    assert.equal(typeof app.get('trust proxy fn'), 'function');
  } finally {
    if (previous === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = previous;
  }
});
