import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateInput, defaultDashboardRange } from '../src/services/dateRange.js';

test('dateInput uses the local calendar date', () => {
  const date = new Date(2026, 11, 19, 12, 0, 0);
  assert.equal(dateInput(date), '2026-12-19');
});

test('dashboard default range spans 30 calendar dates', () => {
  const range = defaultDashboardRange();
  const from = new Date(`${range.from}T00:00:00`);
  const to = new Date(`${range.to}T00:00:00`);
  const difference = (to - from) / (24 * 60 * 60 * 1000);
  assert.equal(difference, 29);
});
