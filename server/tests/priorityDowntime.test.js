import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateUnionDowntimeHours } from '../src/services/downtimeService.js';
import {
  calculatePriorityDistribution,
  getRecordOriginCounts
} from '../src/controllers/analyticsController.js';
import {
  getFaultDowntimeHours,
  getPriorityDetails
} from '../src/services/priorityService.js';
import {
  createPagination,
  escapeSearchText,
  parseListQuery
} from '../src/utils/listQuery.js';

const now = new Date('2026-12-19T12:00:00.000Z');

function fault(overrides = {}) {
  return {
    severity: 4,
    impact: 3,
    downSince: new Date(now.getTime() - 24 * 60 * 60 * 1000),
    resolvedAt: null,
    ...overrides
  };
}

test('priority score exposes factor contributions and correct bands', () => {
  const high = getPriorityDetails(fault({ severity: 5, impact: 5 }), 5, now);
  assert.equal(high.priorityScore, 91);
  assert.equal(high.priorityBand, 'high');
  assert.equal(high.priorityExplanation.factors.length, 4);
  assert.match(high.priorityExplanation.factors[0].reason, /35 of 35 points/);

  const medium = getPriorityDetails(fault({
    severity: 4,
    impact: 1,
    downSince: now
  }), 3, now);
  assert.equal(medium.priorityScore, 51);
  assert.equal(medium.priorityBand, 'medium');

  const low = getPriorityDetails(fault({
    severity: 1,
    impact: 1,
    downSince: now
  }), 1, now);
  assert.equal(low.priorityScore, 18);
  assert.equal(low.priorityBand, 'low');
});

test('analytics priority distribution shares queue scoring and respects the selected cutoff', () => {
  const rangeEnd = new Date('2026-12-19T12:00:00.000Z');
  const faults = [
    fault({
      severity: 5,
      impact: 5,
      downSince: new Date('2026-12-19T11:00:00.000Z'),
      equipment: { criticality: 5 }
    }),
    fault({
      severity: 5,
      impact: 4,
      downSince: new Date('2026-12-19T11:00:00.000Z'),
      equipment: { criticality: 5 }
    })
  ];

  assert.deepEqual(calculatePriorityDistribution(faults, rangeEnd, rangeEnd), {
    high: 2,
    medium: 0,
    low: 0
  });
  assert.deepEqual(faults.map((item) =>
    getPriorityDetails(item, item.equipment.criticality, rangeEnd).priorityBand
  ), ['high', 'high']);
});

test('record-origin summaries keep untagged existing records unclassified', () => {
  assert.deepEqual(getRecordOriginCounts([
    { recordOrigin: 'demo' },
    { recordOrigin: 'verification' },
    {},
    { _id: 'operational', count: 2 }
  ]), {
    operational: 2,
    demo: 1,
    verification: 1,
    unclassified: 1
  });
});

test('unresolved fault ages increase priority while resolved aging stops', () => {
  const recent = fault({ downSince: now });
  const aged = fault({ downSince: new Date(now.getTime() - 168 * 60 * 60 * 1000) });
  assert.ok(getPriorityDetails(aged, 3, now).priorityScore >
    getPriorityDetails(recent, 3, now).priorityScore);

  const resolved = fault({
    downSince: new Date(now.getTime() - 168 * 60 * 60 * 1000),
    resolvedAt: new Date(now.getTime() - 120 * 60 * 60 * 1000)
  });
  const later = new Date(now.getTime() + 100 * 60 * 60 * 1000);
  assert.equal(
    getPriorityDetails(resolved, 3, now).priorityScore,
    getPriorityDetails(resolved, 3, later).priorityScore
  );
  assert.equal(getFaultDowntimeHours(resolved, later), 48);
});

test('downtime union avoids double-counting overlaps per equipment and clips range', () => {
  const from = new Date('2026-12-19T00:00:00.000Z');
  const to = new Date('2026-12-19T12:00:00.000Z');
  const equipmentA = { _id: 'equipment-a' };
  const equipmentB = { _id: 'equipment-b' };
  const faults = [
    { equipment: equipmentA, downSince: new Date('2026-12-18T23:00:00.000Z'), resolvedAt: new Date('2026-12-19T05:00:00.000Z') },
    { equipment: equipmentA, downSince: new Date('2026-12-19T03:00:00.000Z'), resolvedAt: new Date('2026-12-19T08:00:00.000Z') },
    { equipment: equipmentB, downSince: new Date('2026-12-19T00:00:00.000Z'), resolvedAt: new Date('2026-12-19T02:00:00.000Z') },
    { equipment: equipmentB, downSince: new Date('2026-12-19T10:00:00.000Z'), resolvedAt: null }
  ];

  assert.equal(calculateUnionDowntimeHours(faults, { from, to }), 12);
});

test('future range ends do not count downtime after the current time', () => {
  const from = new Date('2026-12-19T00:00:00.000Z');
  const futureTo = new Date('2027-01-19T00:00:00.000Z');
  const downtime = calculateUnionDowntimeHours([{
    equipment: 'equipment-a',
    downSince: new Date('2026-12-19T10:00:00.000Z'),
    resolvedAt: null
  }], { from, to: futureTo });

  assert.ok(downtime >= 0);
  assert.ok(downtime < 31 * 24);
});

test('downtime calculation rejects invalid and negative time ranges', () => {
  assert.throws(
    () => calculateUnionDowntimeHours([], {
      from: new Date('2026-12-20T00:00:00.000Z'),
      to: new Date('2026-12-19T00:00:00.000Z')
    }),
    /to must be on or after from/
  );
  assert.throws(
    () => calculateUnionDowntimeHours([{
      equipment: 'equipment-a',
      downSince: new Date('2026-12-19T05:00:00.000Z'),
      resolvedAt: new Date('2026-12-19T04:00:00.000Z')
    }], {
      from: new Date('2026-12-19T00:00:00.000Z'),
      to: now
    }),
    /resolution cannot be before/
  );
});

test('list query parsing bounds pagination and safely escapes search terms', () => {
  assert.deepEqual(parseListQuery({ page: '2', limit: '25', q: 'centrifuge' }), {
    page: 2,
    limit: 25,
    skip: 25
  });
  assert.deepEqual(createPagination(2, 25, 51), {
    page: 2,
    limit: 25,
    total: 51,
    totalPages: 3,
    hasNextPage: true,
    hasPreviousPage: true
  });
  assert.equal(escapeSearchText('lab.*(1)'), 'lab\\.\\*\\(1\\)');
  assert.throws(() => parseListQuery({ limit: '101' }), /limit must be a whole number/);
  assert.throws(
    () => parseListQuery({ priority: ['high'] }),
    /priority must be low, medium, or high/
  );
});
