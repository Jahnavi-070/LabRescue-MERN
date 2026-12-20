import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import app from '../src/app.js';
import Equipment from '../src/models/Equipment.js';
import FaultReport from '../src/models/FaultReport.js';
import {
  createEquipment,
  changeFaultStatus,
  createFaultReport
} from '../src/services/equipmentFaultService.js';
import { getTestDatabaseUri } from '../src/config/db.js';

const equipmentId = '507f1f77bcf86cd799439011';
const faultId = '507f1f77bcf86cd799439012';

function fakeMongo() {
  const state = { committed: false, rolledBack: false, ended: false };
  return {
    state,
    client: {
      async startSession() {
        return {
          async withTransaction(callback) {
            try {
              await callback(this);
              state.committed = true;
            } catch (error) {
              state.rolledBack = true;
              throw error;
            }
          },
          async endSession() {
            state.ended = true;
          }
        };
      }
    }
  };
}

function sessionQuery(value) {
  return { session: async () => value };
}

test('equipment validation rejects criticality outside 1-5', async () => {
  const equipment = new Equipment({
    assetTag: 'BAD-001',
    name: 'Microscope',
    category: 'Imaging',
    labName: 'Demo Lab',
    location: 'Room 1',
    criticality: 6
  });

  await assert.rejects(equipment.validate(), /criticality/);
});

test('new equipment API service records operational provenance', async () => {
  let inserted;
  const result = await createEquipment(
    { name: 'Fictional test asset', recordOrigin: 'verification' },
    {
      async create(documents) {
        inserted = documents[0];
        return documents;
      }
    }
  );
  assert.equal(inserted.recordOrigin, 'operational');
  assert.equal(result.recordOrigin, 'operational');
});

test('fault validation rejects future downtime and negative duration', async () => {
  const base = {
    equipment: equipmentId,
    title: 'Unit failure',
    description: 'It failed.',
    severity: 3,
    impact: 2,
    reporterName: 'Demo Person',
    reporterContact: 'demo@example.invalid'
  };
  const futureStart = new FaultReport({
    ...base,
    downSince: new Date(Date.now() + 60_000),
    reportedAt: new Date()
  });
  await assert.rejects(futureStart.validate(), /downSince/);

  const negativeDuration = new FaultReport({
    ...base,
    downSince: new Date(Date.now() - 60_000),
    reportedAt: new Date(),
    status: 'resolved',
    active: false,
    resolvedAt: new Date(Date.now() - 120_000)
  });
  await assert.rejects(negativeDuration.validate(), /resolvedAt/);
});

test('active faults have a unique partial equipment index', () => {
  const equipmentIndexes = FaultReport.schema.indexes()
    .filter(([keys]) => keys.equipment === 1);
  assert.equal(equipmentIndexes.length, 1);
  assert.equal(equipmentIndexes[0][1].unique, true);
  assert.deepEqual(equipmentIndexes[0][1].partialFilterExpression, { active: true });
});

test('fault creation rolls back if equipment status update fails', async () => {
  const mongo = fakeMongo();
  let createdFault;
  const equipment = {
    _id: equipmentId,
    status: 'operational',
    async save() {
      throw new Error('simulated equipment write failure');
    }
  };
  const EquipmentModel = { findById: () => sessionQuery(equipment) };
  const FaultReportModel = {
    findOne: () => sessionQuery(null),
    async create(documents) {
      createdFault = documents[0];
      return [{ _id: faultId }];
    }
  };

  await assert.rejects(
    createFaultReport({
      equipment: equipmentId,
      title: 'Fault',
      description: 'Test',
      severity: 3,
      impact: 2,
      reporterName: 'Demo',
      reporterContact: 'demo@example.invalid'
    }, { Equipment: EquipmentModel, FaultReport: FaultReportModel, mongooseClient: mongo.client }),
    /simulated equipment write failure/
  );
  assert.deepEqual(mongo.state, { committed: false, rolledBack: true, ended: true });
  assert.equal(createdFault.recordOrigin, 'operational');
});

test('fault creation rejects an existing active report before inserting another', async () => {
  const mongo = fakeMongo();
  const equipment = { _id: equipmentId, status: 'under_repair' };
  let inserted = false;
  const EquipmentModel = { findById: () => sessionQuery(equipment) };
  const FaultReportModel = {
    findOne: () => sessionQuery({ _id: faultId, active: true }),
    async create() {
      inserted = true;
      return [{ _id: 'unexpected' }];
    }
  };

  await assert.rejects(
    createFaultReport({
      equipment: equipmentId,
      title: 'Duplicate',
      description: 'Should not be inserted.',
      severity: 3,
      impact: 3,
      reporterName: 'Demo',
      reporterContact: 'demo@example.invalid'
    }, { Equipment: EquipmentModel, FaultReport: FaultReportModel, mongooseClient: mongo.client }),
    { status: 409, message: 'An active fault report already exists for this equipment.' }
  );
  assert.equal(inserted, false);
  assert.deepEqual(mongo.state, { committed: false, rolledBack: true, ended: true });
});

test('fault resolution rolls back if equipment synchronization fails', async () => {
  const mongo = fakeMongo();
  const fault = {
    _id: faultId,
    equipment: equipmentId,
    status: 'in_progress',
    active: true,
    downSince: new Date(Date.now() - 60_000),
    statusHistory: [],
    async save() {}
  };
  const FaultReportModel = {
    findById: () => sessionQuery(fault),
    findOne: () => sessionQuery(null)
  };
  const EquipmentModel = {
    updateOne: async () => {
      throw new Error('simulated equipment write failure');
    }
  };

  await assert.rejects(
    changeFaultStatus(faultId, { status: 'resolved' }, {
      Equipment: EquipmentModel,
      FaultReport: FaultReportModel,
      mongooseClient: mongo.client
    }),
    /simulated equipment write failure/
  );
  assert.deepEqual(mongo.state, { committed: false, rolledBack: true, ended: true });
});

test('protected fault endpoint rejects unauthenticated requests', async () => {
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/faults`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Incomplete report' })
    });
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.match(body.message, /Authentication required/);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('protected equipment list rejects unauthenticated requests before pagination', async () => {
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/equipment?page=0&limit=101`
    );
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.match(body.message, /Authentication required/);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('malformed auth cookies return a client error without an unhandled auth rejection', async () => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/equipment`, {
      headers: { cookie: 'labrescue_session=%E0%A4%A' }
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.match(body.message, /Malformed cookie header/);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('CSRF bootstrap is public and protected session endpoint rejects anonymous access', async () => {
  const server = app.listen(0);
  await once(server, 'listening');
  try {
    const csrfResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/csrf`);
    const csrfBody = await csrfResponse.json();
    assert.equal(csrfResponse.status, 200);
    assert.match(csrfBody.csrfToken, /^[a-f0-9]{64}$/);
    assert.match(csrfResponse.headers.get('set-cookie') || '', /labrescue_csrf=/);

    const meResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/me`);
    const meBody = await meResponse.json();
    assert.equal(meResponse.status, 401);
    assert.match(meBody.message, /Authentication required/);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('test database URI fails closed when it is missing or application-like', () => {
  const originalTest = process.env.MONGODB_URI_TEST;
  const originalApp = process.env.MONGODB_URI;
  try {
    delete process.env.MONGODB_URI_TEST;
    assert.throws(() => getTestDatabaseUri(), /MONGODB_URI_TEST is required/);
    process.env.MONGODB_URI_TEST = 'mongodb://127.0.0.1:27017/labrescue';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/labrescue';
    assert.throws(() => getTestDatabaseUri(), /must not equal MONGODB_URI/);
  } finally {
    if (originalTest === undefined) delete process.env.MONGODB_URI_TEST;
    else process.env.MONGODB_URI_TEST = originalTest;
    if (originalApp === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = originalApp;
  }
});
