import Equipment from '../models/Equipment.js';
import FaultReport from '../models/FaultReport.js';
import { AppError } from '../middleware/AppError.js';
import { calculateUnionDowntimeHours } from '../services/downtimeService.js';
import { getPriorityDetails } from '../services/priorityService.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function queryDate(value, fallback, field) {
  if (value === undefined) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, `${field} must be a valid timestamp.`);
  }
  return date;
}

export function calculatePriorityDistribution(faults, to, now = new Date()) {
  const priorityDistribution = { high: 0, medium: 0, low: 0 };
  const priorityNow = new Date(Math.min(to.getTime(), now.getTime()));
  for (const fault of faults) {
    const criticality = fault.equipment?.criticality ?? 3;
    const details = getPriorityDetails(fault, criticality, priorityNow);
    priorityDistribution[details.priorityBand] += 1;
  }
  return priorityDistribution;
}

function emptyOriginCounts() {
  return { operational: 0, demo: 0, verification: 0, unclassified: 0 };
}

export function getRecordOriginCounts(records) {
  const counts = emptyOriginCounts();
  for (const record of records) {
    const origin = record.recordOrigin || record._id || 'unclassified';
    counts[origin] = (counts[origin] ?? 0) + (record.count ?? 1);
  }
  return counts;
}

export async function getAnalyticsSummary(req, res) {
  const to = queryDate(req.query.to, new Date(), 'to');
  const from = queryDate(req.query.from, new Date(to.getTime() - 30 * DAY_MS), 'from');
  if (to < from) {
    throw new AppError(400, 'to must be on or after from.');
  }

  const [equipmentCounts, equipmentOrigins, faults] = await Promise.all([
    Equipment.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Equipment.aggregate([
      {
        $group: {
          _id: { $ifNull: ['$recordOrigin', 'unclassified'] },
          count: { $sum: 1 }
        }
      }
    ]),
    FaultReport.find({
      downSince: { $lt: to },
      $or: [{ resolvedAt: null }, { resolvedAt: { $gt: from } }]
    }).select('equipment downSince resolvedAt status active reportedAt severity impact recordOrigin')
      .populate('equipment', 'assetTag name criticality')
      .lean()
  ]);

  const equipment = { total: 0, operational: 0, underRepair: 0, retired: 0 };
  for (const row of equipmentCounts) {
    equipment.total += row.count;
    if (row._id === 'under_repair') equipment.underRepair = row.count;
    else if (row._id === 'retired') equipment.retired = row.count;
    else equipment.operational += row.count;
  }

  const activeFaults = faults.filter((fault) => fault.active);
  const resolvedFaults = faults.filter((fault) => fault.resolvedAt);
  const repairDurations = resolvedFaults.map((fault) =>
    Math.max(0, fault.resolvedAt.getTime() - fault.downSince.getTime()) / 3_600_000
  );
  const averageRepairHours = repairDurations.length
    ? repairDurations.reduce((sum, duration) => sum + duration, 0) / repairDurations.length
    : 0;
  const statusDistribution = {};
  for (const fault of faults) {
    statusDistribution[fault.status] = (statusDistribution[fault.status] ?? 0) + 1;
  }
  const priorityDistribution = calculatePriorityDistribution(faults, to);

  res.json({
    item: {
      range: { from, to },
      equipment,
      activeFaults: activeFaults.length,
      resolvedFaults: resolvedFaults.length,
      totalDowntimeHours: calculateUnionDowntimeHours(faults, { from, to }),
      averageRepairHours,
      priorityDistribution,
      statusDistribution,
      recordOrigins: {
        equipment: getRecordOriginCounts(equipmentOrigins),
        faults: getRecordOriginCounts(faults)
      }
    }
  });
}
