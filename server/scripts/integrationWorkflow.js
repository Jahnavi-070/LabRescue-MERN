import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { getTestDatabaseUri } from '../src/config/db.js';
import AdminAccount from '../src/models/AdminAccount.js';
import Equipment from '../src/models/Equipment.js';
import FaultReport from '../src/models/FaultReport.js';
import LoginAttempt from '../src/models/LoginAttempt.js';
import Session from '../src/models/Session.js';
import { calculatePriorityDistribution } from '../src/controllers/analyticsController.js';
import { calculateUnionDowntimeHours } from '../src/services/downtimeService.js';
import { hashPassword } from '../src/services/passwordService.js';

function databaseName(uri) {
  return decodeURIComponent(new URL(uri).pathname.replace(/^\/+/, '').split('/')[0] || '');
}

function setCookieHeaders(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const combined = headers.get('set-cookie');
  return combined ? combined.split(/,(?=\s*[^;,\s]+=)/) : [];
}

function applyCookies(headers, cookies) {
  for (const header of setCookieHeaders(headers)) {
    const [pair] = header.split(';');
    const separator = pair.indexOf('=');
    if (separator > 0) {
      const name = pair.slice(0, separator);
      const value = pair.slice(separator + 1);
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
  }
}

function prepareConfiguration() {
  const configuredUri = getTestDatabaseUri();
  const configuredName = databaseName(configuredUri);
  if (configuredName !== 'labrescue_test') {
    throw new Error('MONGODB_URI_TEST must use the dedicated database named exactly labrescue_test.');
  }

  const applicationUri = process.env.MONGODB_URI;
  if (applicationUri && databaseName(applicationUri) === configuredName) {
    throw new Error('MONGODB_URI_TEST must not use the application database.');
  }

  if (process.env.LABRESCUE_RUN_INTEGRATION_TESTS !== '1') {
    throw new Error('Set LABRESCUE_RUN_INTEGRATION_TESTS=1 to explicitly allow isolated integration-test database writes.');
  }

  const runId = crypto.randomUUID().replaceAll('-', '');
  return { uri: configuredUri, runId };
}

let configuration;
try {
  configuration = prepareConfiguration();
} catch (error) {
  console.error(`Integration workflow blocked before connecting or writing: ${error.message}`);
  process.exitCode = 2;
}

if (configuration) {
  const { uri, runId } = configuration;
  const cookies = new Map();
  const passed = [];
  const username = `fictional-e2e-${runId}@example.invalid`;
  const password = crypto.randomBytes(32).toString('base64url');
  const assetTag = `E2E-${runId.slice(0, 20)}`;
  const normalizedAssetTag = assetTag.toUpperCase();
  const reporterContact = `fictional-${runId}@example.invalid`;
  const clientIp = `2001:db8:${runId.slice(0, 4)}:${runId.slice(4, 8)}:${runId.slice(8, 12)}:${runId.slice(12, 16)}::1`;
  let loginAttemptIp;
  let server;
  let equipmentId;
  let faultId;

  async function check(name, action) {
    await action();
    passed.push(name);
    console.log(`PASS ${name}`);
  }

  async function request(path, { method = 'GET', body, csrf = true } = {}) {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    headers['x-forwarded-for'] = clientIp;
    if (cookies.size) {
      headers.cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    if (csrf && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) && csrfToken) {
      headers['x-csrf-token'] = csrfToken;
    }

    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    applyCookies(response.headers, cookies);
    const data = response.status === 204 ? null : await response.json();
    if (data?.csrfToken) csrfToken = data.csrfToken;
    return { response, data };
  }

  let csrfToken = '';
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') {
      throw new Error('The isolated MongoDB test deployment must support transactions (replica set or sharded cluster).');
    }
    await Promise.all([
      AdminAccount.init(),
      Equipment.init(),
      FaultReport.init(),
      LoginAttempt.init(),
      Session.init()
    ]);

    const { hash, salt } = hashPassword(password);
    await AdminAccount.create({ username, passwordHash: hash, passwordSalt: salt });
    app.set('trust proxy', 'loopback');
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    await check('authentication and protected-route rejection', async () => {
      for (const path of ['/api/auth/me', '/api/equipment', '/api/faults', '/api/analytics/summary']) {
        const { response, data } = await request(path);
        assert.equal(response.status, 401, `${path} should reject anonymous access`);
        assert.match(data.message, /Authentication required/);
      }
      const stateChange = await request('/api/equipment', {
        method: 'POST',
        body: {},
        csrf: false
      });
      assert.equal(stateChange.response.status, 401);
    });

    await check('CSRF bootstrap and login validation', async () => {
      const bootstrap = await request('/api/auth/csrf');
      assert.equal(bootstrap.response.status, 200);
      assert.match(bootstrap.data.csrfToken, /^[a-f0-9]{64}$/);
      csrfToken = bootstrap.data.csrfToken;
      assert.ok(cookies.has('labrescue_csrf'));

      const invalidLogin = await request('/api/auth/login', {
        method: 'POST',
        body: { username, password },
        csrf: false
      });
      loginAttemptIp = clientIp;
      assert.equal(invalidLogin.response.status, 403);

      const login = await request('/api/auth/login', {
        method: 'POST',
        body: { username, password }
      });
      assert.equal(login.response.status, 200);
      assert.equal(login.data.item.username, username);
      assert.ok(cookies.has('labrescue_session'));
      assert.match(setCookieHeaders(login.response.headers).join('; '), /labrescue_session=.*HttpOnly/);

      const me = await request('/api/auth/me');
      assert.equal(me.response.status, 200);
      assert.equal(me.data.item.username, username);
    });

    await check('equipment registration and duplicate asset-tag validation', async () => {
      const payload = {
        assetTag,
        name: `Fictional E2E microscope ${runId.slice(0, 8)}`,
        category: 'E2E verification equipment',
        labName: 'Fictional Integration Lab',
        location: 'Fictional Test Room',
        manufacturer: 'Fictional Instruments',
        model: 'E2E-1',
        criticality: 5
      };
      const created = await request('/api/equipment', { method: 'POST', body: payload });
      assert.equal(created.response.status, 201);
      equipmentId = created.data.item._id;
      assert.equal(created.data.item.assetTag, normalizedAssetTag);
      assert.equal(created.data.item.recordOrigin, 'operational');

      const duplicate = await request('/api/equipment', { method: 'POST', body: payload });
      assert.equal(duplicate.response.status, 409);

      const invalid = await request('/api/equipment', {
        method: 'POST',
        body: { ...payload, criticality: 8 }
      });
      assert.equal(invalid.response.status, 400);
    });

    await check('equipment editing and protected API validation', async () => {
      const edit = await request(`/api/equipment/${equipmentId}`, {
        method: 'PATCH',
        body: { name: `Edited fictional E2E equipment ${runId.slice(0, 8)}`, criticality: 5 }
      });
      assert.equal(edit.response.status, 200);
      assert.match(edit.data.item.name, /^Edited fictional E2E equipment/);

      const unknownField = await request(`/api/equipment/${equipmentId}`, {
        method: 'PATCH',
        body: { status: 'operational' }
      });
      assert.equal(unknownField.response.status, 400);
    });

    const downtimeStart = new Date(Date.now() - 2 * 60_000);
    await check('fault creation, duplicate prevention, and priority calculation', async () => {
      const payload = {
        equipment: equipmentId,
        title: `Fictional E2E fault ${runId.slice(0, 8)}`,
        description: 'Synthetic fault created only for the isolated integration workflow.',
        severity: 5,
        impact: 5,
        reporterName: 'Fictional E2E Reporter',
        reporterContact,
        downSince: downtimeStart.toISOString()
      };
      const created = await request('/api/faults', { method: 'POST', body: payload });
      assert.equal(created.response.status, 201);
      faultId = created.data.item._id;
      assert.equal(created.data.item.recordOrigin, 'operational');

      const equipment = await request(`/api/equipment/${equipmentId}`);
      assert.equal(equipment.response.status, 200);
      assert.equal(equipment.data.item.status, 'under_repair');

      const duplicate = await request('/api/faults', { method: 'POST', body: payload });
      assert.equal(duplicate.response.status, 409);

      const queue = await request(`/api/faults?equipmentId=${equipmentId}&limit=10`);
      assert.equal(queue.response.status, 200);
      assert.equal(queue.data.items.length, 1);
      assert.equal(queue.data.items[0]._id, faultId);
      assert.equal(queue.data.items[0].priorityBand, 'high');
      assert.ok(queue.data.items[0].priorityScore >= 70);
      assert.match(queue.data.items[0].priorityExplanation.summary, /priority is high/i);
    });

    await check('repair acknowledgement, transition validation, and status history', async () => {
      const invalidTransition = await request(`/api/faults/${faultId}/status`, {
        method: 'PATCH',
        body: { status: 'resolved' }
      });
      assert.equal(invalidTransition.response.status, 400);

      const acknowledged = await request(`/api/faults/${faultId}/status`, {
        method: 'PATCH',
        body: { status: 'acknowledged', note: 'Fictional E2E acknowledgement.' }
      });
      assert.equal(acknowledged.response.status, 200);
      assert.equal(acknowledged.data.item.status, 'acknowledged');
      assert.equal(acknowledged.data.item.statusHistory.length, 2);

      const inProgress = await request(`/api/faults/${faultId}/status`, {
        method: 'PATCH',
        body: { status: 'in_progress' }
      });
      assert.equal(inProgress.response.status, 200);
      assert.equal(inProgress.data.item.status, 'in_progress');

      const stillUnderRepair = await request(`/api/equipment/${equipmentId}`);
      assert.equal(stillUnderRepair.data.item.status, 'under_repair');
    });

    await check('fault resolution, closure, equipment synchronization, and repair history', async () => {
      const resolved = await request(`/api/faults/${faultId}/status`, {
        method: 'PATCH',
        body: { status: 'resolved' }
      });
      assert.equal(resolved.response.status, 200);
      assert.equal(resolved.data.item.active, false);
      assert.ok(new Date(resolved.data.item.resolvedAt).getTime() >= downtimeStart.getTime());

      const restored = await request(`/api/equipment/${equipmentId}`);
      assert.equal(restored.data.item.status, 'operational');

      const closed = await request(`/api/faults/${faultId}/status`, {
        method: 'PATCH',
        body: { status: 'closed' }
      });
      assert.equal(closed.response.status, 200);
      assert.deepEqual(
        closed.data.item.statusHistory.map((entry) => entry.status),
        ['reported', 'acknowledged', 'in_progress', 'resolved', 'closed']
      );

      const history = await request(`/api/faults?equipmentId=${equipmentId}&limit=10`);
      assert.equal(history.response.status, 200);
      assert.equal(history.data.items.length, 1);
      assert.equal(history.data.items[0]._id, faultId);
      assert.equal(history.data.items[0].status, 'closed');
    });

    await check('dashboard list and analytics summary consistency', async () => {
      const rangeFrom = new Date(downtimeStart.getTime() - 60_000);
      const rangeTo = new Date();
      const [equipmentList, ownFaultQueue, summary] = await Promise.all([
        request('/api/equipment?limit=100'),
        request(`/api/faults?equipmentId=${equipmentId}&limit=10`),
        request(`/api/analytics/summary?from=${encodeURIComponent(rangeFrom.toISOString())}&to=${encodeURIComponent(rangeTo.toISOString())}`)
      ]);
      assert.equal(equipmentList.response.status, 200);
      assert.equal(ownFaultQueue.response.status, 200);
      assert.equal(summary.response.status, 200);

      const analytics = summary.data.item;
      const allEquipment = await Equipment.find().select('status').lean();
      const expectedEquipment = { total: allEquipment.length, operational: 0, underRepair: 0, retired: 0 };
      for (const equipment of allEquipment) {
        if (equipment.status === 'under_repair') expectedEquipment.underRepair += 1;
        else if (equipment.status === 'retired') expectedEquipment.retired += 1;
        else expectedEquipment.operational += 1;
      }
      assert.equal(equipmentList.data.pagination.total, allEquipment.length);
      assert.deepEqual(analytics.equipment, expectedEquipment);

      const periodFaults = await FaultReport.find({
        downSince: { $lt: rangeTo },
        $or: [{ resolvedAt: null }, { resolvedAt: { $gt: rangeFrom } }]
      })
        .select('equipment downSince resolvedAt status active reportedAt severity impact recordOrigin')
        .populate('equipment', 'assetTag name criticality')
        .lean();
      const expectedStatusDistribution = {};
      for (const fault of periodFaults) {
        expectedStatusDistribution[fault.status] = (expectedStatusDistribution[fault.status] ?? 0) + 1;
      }
      const resolvedFaults = periodFaults.filter((fault) => fault.resolvedAt);
      const repairDurations = resolvedFaults.map((fault) =>
        Math.max(0, new Date(fault.resolvedAt).getTime() - new Date(fault.downSince).getTime()) / 3_600_000
      );
      const expectedAverageRepairHours = repairDurations.length
        ? repairDurations.reduce((sum, duration) => sum + duration, 0) / repairDurations.length
        : 0;
      assert.equal(analytics.activeFaults, periodFaults.filter((fault) => fault.active).length);
      assert.equal(analytics.resolvedFaults, resolvedFaults.length);
      assert.deepEqual(analytics.statusDistribution, expectedStatusDistribution);
      assert.deepEqual(
        analytics.priorityDistribution,
        calculatePriorityDistribution(periodFaults, rangeTo, rangeTo)
      );
      assert.equal(
        analytics.totalDowntimeHours,
        calculateUnionDowntimeHours(periodFaults, { from: rangeFrom, to: rangeTo })
      );
      assert.equal(analytics.averageRepairHours, expectedAverageRepairHours);

      assert.equal(ownFaultQueue.data.items.length, 1);
      assert.equal(ownFaultQueue.data.items[0]._id, faultId);
      assert.ok(analytics.priorityDistribution[ownFaultQueue.data.items[0].priorityBand] > 0);
      assert.ok(analytics.totalDowntimeHours > 0);
    });

    await check('logout invalidates the session and protected routes reject access', async () => {
      const logout = await request('/api/auth/logout', { method: 'POST' });
      assert.equal(logout.response.status, 204);
      cookies.clear();
      const protectedRequest = await request('/api/equipment');
      assert.equal(protectedRequest.response.status, 401);
    });

    console.log(`Completed ${passed.length} integration checks in isolated database "labrescue_test" (run ${runId}).`);
  } catch (error) {
    console.error(`Integration workflow failed after ${passed.length} checks: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (server) {
      server.close();
      await once(server, 'close');
    }
    if (mongoose.connection.readyState === 1) {
      try {
        if (faultId) await FaultReport.deleteOne({ _id: faultId });
        else if (equipmentId) await FaultReport.deleteMany({ equipment: equipmentId });
        if (equipmentId) await Equipment.deleteOne({ _id: equipmentId });
        else await Equipment.deleteOne({ assetTag: normalizedAssetTag });
        await Session.deleteMany({ username });
        await AdminAccount.deleteOne({ username });
        if (loginAttemptIp) await LoginAttempt.deleteOne({ ip: loginAttemptIp });
      } finally {
        await mongoose.disconnect();
      }
    }
  }
}
