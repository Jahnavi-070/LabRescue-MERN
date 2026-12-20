import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ensureAdminAccount } from '../src/controllers/authController.js';
import { rotateAdministratorPassword } from '../src/services/adminService.js';

function fakeMongo() {
  const state = { committed: false, ended: false, deletedSessions: null };
  const session = {
    async withTransaction(callback) {
      await callback();
      state.committed = true;
    },
    async endSession() {
      state.ended = true;
    }
  };
  const account = {
    username: 'admin@example.invalid',
    passwordHash: 'old-hash',
    passwordSalt: 'old-salt',
    async save(options) {
      assert.equal(options.session, session);
    }
  };
  return {
    state,
    session,
    account,
    mongooseClient: { async startSession() { return session; } }
  };
}

test('password rotation rehashes the password and invalidates account sessions transactionally', async () => {
  const mongo = fakeMongo();
  const result = await rotateAdministratorPassword({
    username: ' Admin@Example.Invalid ',
    password: 'a new strong password value',
    mongooseClient: mongo.mongooseClient,
    AdminAccount: {
      findOne(filter) {
        assert.deepEqual(filter, { username: 'admin@example.invalid' });
        return { session: async () => mongo.account };
      }
    },
    Session: {
      async deleteMany(filter, options) {
        mongo.state.deletedSessions = { filter, session: options.session };
      }
    }
  });

  assert.deepEqual(result, { username: 'admin@example.invalid' });
  assert.notEqual(mongo.account.passwordHash, 'old-hash');
  assert.notEqual(mongo.account.passwordSalt, 'old-salt');
  assert.equal(mongo.state.deletedSessions.session, mongo.session);
  assert.deepEqual(mongo.state.deletedSessions.filter, { username: 'admin@example.invalid' });
  assert.equal(mongo.state.committed, true);
  assert.equal(mongo.state.ended, true);
});

test('password rotation rejects weak passwords and missing administrator accounts', async () => {
  await assert.rejects(
    rotateAdministratorPassword({
      username: 'admin',
      password: 'too-short',
      AdminAccount: {},
      Session: {}
    }),
    /at least 16 characters/
  );

  const mongo = fakeMongo();
  await assert.rejects(
    rotateAdministratorPassword({
      username: 'admin@example.invalid',
      password: 'a new strong password value',
      mongooseClient: mongo.mongooseClient,
      AdminAccount: { findOne: () => ({ session: async () => null }) },
      Session: { deleteMany: async () => {} }
    }),
    { status: 404 }
  );
  assert.equal(mongo.state.committed, false);
  assert.equal(mongo.state.ended, true);
});

test('existing administrator startup does not require the bootstrap password', async () => {
  const originalUsername = process.env.ADMIN_USERNAME;
  const originalPassword = process.env.ADMIN_PASSWORD;
  const existing = { username: 'admin@example.invalid' };
  try {
    process.env.ADMIN_USERNAME = ' Admin@Example.Invalid ';
    delete process.env.ADMIN_PASSWORD;

    const result = await ensureAdminAccount({
      async findOne(filter) {
        assert.deepEqual(filter, { username: 'admin@example.invalid' });
        return existing;
      }
    });

    assert.equal(result, existing);
  } finally {
    if (originalUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = originalUsername;
    if (originalPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = originalPassword;
  }
});

test('initial administrator creation still requires a bootstrap password', async () => {
  const originalUsername = process.env.ADMIN_USERNAME;
  const originalPassword = process.env.ADMIN_PASSWORD;
  try {
    process.env.ADMIN_USERNAME = 'new-admin@example.invalid';
    delete process.env.ADMIN_PASSWORD;

    await assert.rejects(
      ensureAdminAccount({
        async findOne() { return null; },
        async create() { assert.fail('Must not create an administrator without a password.'); }
      }),
      /ADMIN_PASSWORD is required to create the initial administrator account/
    );
  } finally {
    if (originalUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = originalUsername;
    if (originalPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = originalPassword;
  }
});
