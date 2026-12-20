import { AppError } from '../middleware/AppError.js';

function validDate(value, label) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, `${label} must be a valid timestamp.`);
  }
  return date;
}

function equipmentKey(equipment) {
  return String(equipment?._id ?? equipment);
}

export function calculateUnionDowntimeHours(faults, { from, to = new Date() }) {
  const rangeStart = validDate(from, 'from').getTime();
  const requestedRangeEnd = validDate(to, 'to').getTime();
  if (requestedRangeEnd < rangeStart) {
    throw new AppError(400, 'to must be on or after from.');
  }
  const rangeEnd = Math.min(requestedRangeEnd, Date.now());

  const intervalsByEquipment = new Map();
  for (const fault of faults) {
    const start = validDate(fault.downSince, 'downSince').getTime();
    const rawEnd = fault.resolvedAt == null
      ? rangeEnd
      : validDate(fault.resolvedAt, 'resolvedAt').getTime();
    if (rawEnd < start) {
      throw new AppError(400, 'A fault resolution cannot be before its downtime start.');
    }

    const clippedStart = Math.max(start, rangeStart);
    const clippedEnd = Math.min(rawEnd, rangeEnd);
    if (clippedEnd <= clippedStart) continue;

    const key = equipmentKey(fault.equipment);
    const intervals = intervalsByEquipment.get(key) ?? [];
    intervals.push([clippedStart, clippedEnd]);
    intervalsByEquipment.set(key, intervals);
  }

  let totalMilliseconds = 0;
  for (const intervals of intervalsByEquipment.values()) {
    intervals.sort((a, b) => a[0] - b[0]);
    let [currentStart, currentEnd] = intervals[0];
    for (const [nextStart, nextEnd] of intervals.slice(1)) {
      if (nextStart <= currentEnd) {
        currentEnd = Math.max(currentEnd, nextEnd);
      } else {
        totalMilliseconds += currentEnd - currentStart;
        [currentStart, currentEnd] = [nextStart, nextEnd];
      }
    }
    totalMilliseconds += currentEnd - currentStart;
  }

  return totalMilliseconds / 3_600_000;
}
