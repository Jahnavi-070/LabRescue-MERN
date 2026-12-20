import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/db.js';
import Equipment from '../src/models/Equipment.js';
import FaultReport from '../src/models/FaultReport.js';

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env') });

const now = new Date();
const equipmentFixtures = [
  { assetTag: 'LAB-CEN-001', name: 'Centrifuge', category: 'Sample preparation', labName: 'North Research Lab', location: 'Room 204', manufacturer: 'Fictional Instruments', model: 'SpinPro 4', criticality: 4, status: 'under_repair' },
  { assetTag: 'LAB-BSC-002', name: 'Biosafety Cabinet', category: 'Safety equipment', labName: 'North Research Lab', location: 'Room 206', manufacturer: 'Fictional Instruments', model: 'SafeFlow II', criticality: 5, status: 'under_repair' },
  { assetTag: 'LAB-AUT-003', name: 'Autoclave', category: 'Sterilization', labName: 'North Research Lab', location: 'Room 201', manufacturer: 'Fictional Instruments', model: 'SteamSafe 80', criticality: 5, status: 'operational' },
  { assetTag: 'LAB-INC-004', name: 'Incubator', category: 'Cell culture', labName: 'North Research Lab', location: 'Room 208', manufacturer: 'Fictional Instruments', model: 'CultureTemp 3', criticality: 4, status: 'operational' },
  { assetTag: 'LAB-SPC-005', name: 'Spectrophotometer', category: 'Analysis', labName: 'North Research Lab', location: 'Room 203', manufacturer: 'Fictional Instruments', model: 'OptiRead 1', criticality: 3, status: 'operational' },
  { assetTag: 'LAB-PHM-006', name: 'Benchtop pH Meter', category: 'Measurement', labName: 'North Research Lab', location: 'Room 202', manufacturer: 'Fictional Instruments', model: 'pHCheck 2', criticality: 2, status: 'operational' }
];

const faultFixtures = [
  {
    seedKey: 'demo-centrifuge-vibration',
    assetTag: 'LAB-CEN-001',
    title: 'Unusual vibration at high speed',
    description: 'The unit vibrates strongly above 8,000 rpm and was taken out of service.',
    severity: 4,
    impact: 4,
    reporterName: 'Alex Demo',
    reporterContact: 'alex.demo@example.invalid',
    downSince: new Date(now.getTime() - 9 * 60 * 60 * 1000),
    status: 'in_progress',
    active: true,
    resolvedAt: null
  },
  {
    seedKey: 'demo-bsc-airflow',
    assetTag: 'LAB-BSC-002',
    title: 'Low airflow alarm',
    description: 'Airflow alarm persists after the routine pre-use check.',
    severity: 5,
    impact: 5,
    reporterName: 'Morgan Sample',
    reporterContact: 'morgan.sample@example.invalid',
    downSince: new Date(now.getTime() - 3 * 60 * 60 * 1000),
    status: 'acknowledged',
    active: true,
    resolvedAt: null
  },
  {
    seedKey: 'demo-autoclave-door-seal',
    assetTag: 'LAB-AUT-003',
    title: 'Door seal inspection completed',
    description: 'A scheduled inspection identified a worn seal; replacement is complete.',
    severity: 2,
    impact: 2,
    reporterName: 'Taylor Example',
    reporterContact: 'taylor.example@example.invalid',
    downSince: new Date(now.getTime() - 7 * 60 * 60 * 1000),
    status: 'resolved',
    active: false,
    resolvedAt: new Date(now.getTime() - 4 * 60 * 60 * 1000)
  }
];

async function seed() {
  await connectDatabase();
  const session = await mongoose.startSession();

  try {
    if (mongoose.connection.name.toLowerCase() !== 'labrescue') {
      throw new Error('Seeding is restricted to the LabRescue database.');
    }

    await session.withTransaction(async () => {
      const equipmentByTag = new Map();
      for (const fixture of equipmentFixtures) {
        const equipment = await Equipment.findOneAndUpdate(
          { seedKey: `demo-equipment-${fixture.assetTag.toLowerCase()}` },
          {
            $set: fixture,
            $setOnInsert: {
              seedKey: `demo-equipment-${fixture.assetTag.toLowerCase()}`,
              recordOrigin: 'demo'
            }
          },
          { upsert: true, returnDocument: 'after', runValidators: true, session }
        );
        equipmentByTag.set(fixture.assetTag, equipment);
      }

      for (const fixture of faultFixtures) {
        const equipment = equipmentByTag.get(fixture.assetTag);
        const reportTime = fixture.resolvedAt ?? now;
        const history = [{ status: 'reported', changedAt: reportTime, note: 'Fictional seeded demonstration report.' }];
        if (fixture.status !== 'reported') {
          history.push({ status: fixture.status, changedAt: reportTime, note: 'Fictional demonstration status.' });
        }

        await FaultReport.findOneAndUpdate(
          { seedKey: fixture.seedKey },
          {
            $set: {
              equipment: equipment._id,
              title: fixture.title,
              description: fixture.description,
              severity: fixture.severity,
              impact: fixture.impact,
              reporterName: fixture.reporterName,
              reporterContact: fixture.reporterContact,
              downSince: fixture.downSince,
              reportedAt: reportTime,
              status: fixture.status,
              active: fixture.active,
              resolvedAt: fixture.resolvedAt,
              statusHistory: history
            },
            $setOnInsert: { seedKey: fixture.seedKey, recordOrigin: 'demo' }
          },
          { upsert: true, returnDocument: 'after', runValidators: true, session }
        );
      }

      for (const equipment of equipmentByTag.values()) {
        if (equipment.status === 'retired') continue;
        const activeFault = await FaultReport.exists({
          equipment: equipment._id,
          active: true
        }).session(session);
        equipment.status = activeFault ? 'under_repair' : 'operational';
        await equipment.save({ session });
      }
    });
    console.log(`Seeded ${equipmentFixtures.length} equipment records and ${faultFixtures.length} fictional fault reports.`);
  } finally {
    await session.endSession();
    await mongoose.disconnect();
  }
}

seed().catch((error) => {
  console.error(`Seed failed: ${error.message}`);
  process.exitCode = 1;
});
