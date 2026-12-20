import mongoose from 'mongoose';
import { AppError } from '../middleware/AppError.js';

const terminalStatuses = new Set(['resolved', 'closed']);
const nextStatuses = {
  reported: new Set(['acknowledged']),
  acknowledged: new Set(['in_progress']),
  in_progress: new Set(['resolved']),
  resolved: new Set(['closed']),
  closed: new Set()
};

async function inTransaction(mongooseClient, callback) {
  const session = await mongooseClient.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export async function createEquipment(input, Equipment) {
  const [equipment] = await Equipment.create([{
    ...input,
    recordOrigin: 'operational'
  }]);
  return equipment;
}

export async function updateEquipment(id, input, { Equipment, FaultReport, mongooseClient = mongoose }) {
  const allowedFields = [
    'assetTag', 'name', 'category', 'labName', 'location',
    'manufacturer', 'model', 'serialNumber', 'criticality'
  ];
  const updates = Object.fromEntries(
    allowedFields.filter((field) => input[field] !== undefined).map((field) => [field, input[field]])
  );

  return inTransaction(mongooseClient, async (session) => {
    const equipment = await Equipment.findById(id).session(session);
    if (!equipment) {
      throw new AppError(404, 'Equipment was not found.');
    }

    if (input.status !== undefined && input.status !== 'retired') {
      throw new AppError(400, 'Equipment status is managed by the repair lifecycle; only retirement can be requested directly.');
    }

    if (input.status === 'retired') {
      const activeFault = await FaultReport.findOne({ equipment: id, active: true }).session(session);
      if (activeFault) {
        throw new AppError(409, 'Resolve the active fault before retiring this equipment.');
      }
      equipment.status = 'retired';
    }

    Object.assign(equipment, updates);
    await equipment.save({ session });
    return equipment;
  });
}

export async function createFaultReport(input, { Equipment, FaultReport, mongooseClient = mongoose }) {
  return inTransaction(mongooseClient, async (session) => {
    const equipment = await Equipment.findById(input.equipment).session(session);
    if (!equipment) {
      throw new AppError(404, 'Equipment was not found.');
    }
    if (equipment.status === 'retired') {
      throw new AppError(409, 'A fault cannot be reported for retired equipment.');
    }
    const activeFault = await FaultReport.findOne({
      equipment: input.equipment,
      active: true
    }).session(session);
    if (activeFault) {
      throw new AppError(409, 'An active fault report already exists for this equipment.');
    }

    const reportedAt = new Date();
    const downSince = input.downSince === undefined ? reportedAt : new Date(input.downSince);
    if (Number.isNaN(downSince.getTime()) || downSince > reportedAt) {
      throw new AppError(400, 'Downtime start must be a valid timestamp no later than now.');
    }

    const [fault] = await FaultReport.create([{
      ...input,
      recordOrigin: 'operational',
      downSince,
      reportedAt,
      status: 'reported',
      active: true,
      statusHistory: [{ status: 'reported', changedAt: reportedAt, note: 'Fault reported.' }]
    }], { session });

    equipment.status = 'under_repair';
    await equipment.save({ session });
    return fault;
  });
}

export async function changeFaultStatus(id, input, { Equipment, FaultReport, mongooseClient = mongoose }) {
  return inTransaction(mongooseClient, async (session) => {
    const fault = await FaultReport.findById(id).session(session);
    if (!fault) {
      throw new AppError(404, 'Fault report was not found.');
    }
    if (!nextStatuses[fault.status]?.has(input.status)) {
      throw new AppError(400, `Cannot change fault status from ${fault.status} to ${input.status}.`);
    }

    const changedAt = new Date();
    if (terminalStatuses.has(input.status) && changedAt < fault.downSince) {
      throw new AppError(400, 'Resolution time cannot be before downtime started.');
    }

    fault.status = input.status;
    fault.statusHistory.push({ status: input.status, changedAt, note: input.note ?? '' });
    if (terminalStatuses.has(input.status)) {
      fault.active = false;
    }
    if (input.status === 'resolved') {
      fault.resolvedAt = changedAt;
    }
    await fault.save({ session });

    if (terminalStatuses.has(input.status)) {
      const remainingActive = await FaultReport.findOne({
        equipment: fault.equipment,
        active: true,
        _id: { $ne: fault._id }
      }).session(session);
      if (!remainingActive) {
        await Equipment.updateOne(
          { _id: fault.equipment, status: { $ne: 'retired' } },
          { $set: { status: 'operational' } },
          { session }
        );
      }
    }

    return fault;
  });
}
