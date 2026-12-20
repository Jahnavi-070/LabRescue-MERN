import mongoose from 'mongoose';
import Equipment from '../models/Equipment.js';
import FaultReport from '../models/FaultReport.js';
import { AppError } from '../middleware/AppError.js';
import { changeFaultStatus, createFaultReport } from '../services/equipmentFaultService.js';
import { getFaultDowntimeHours, getPriorityDetails } from '../services/priorityService.js';
import { createPagination, escapeSearchText, parseListQuery } from '../utils/listQuery.js';

const faultFields = new Set([
  'equipment', 'title', 'description', 'severity', 'impact',
  'reporterName', 'reporterContact', 'downSince'
]);
const validStatuses = new Set(['acknowledged', 'in_progress', 'resolved', 'closed']);

export async function listFaults(req, res) {
  const { page, limit, skip } = parseListQuery(req.query);
  const filter = {};
  const statuses = ['reported', 'acknowledged', 'in_progress', 'resolved', 'closed'];
  if (req.query.status !== undefined) {
    if (!statuses.includes(req.query.status)) {
      throw new AppError(400, `status must be one of: ${statuses.join(', ')}.`);
    }
    filter.status = req.query.status;
  }
  if (req.query.equipmentId !== undefined) {
    if (!mongoose.isValidObjectId(req.query.equipmentId)) {
      throw new AppError(400, 'equipmentId must be a valid equipment ID.');
    }
    filter.equipment = req.query.equipmentId;
  }
  if (req.query.q?.trim()) {
    const search = new RegExp(escapeSearchText(req.query.q.trim()), 'i');
    filter.$or = ['title', 'description', 'reporterName', 'reporterContact']
      .map((field) => ({ [field]: search }));
  }
  let priority;
  if (req.query.priority !== undefined) {
    if (typeof req.query.priority !== 'string') {
      throw new AppError(400, 'priority must be low, medium, or high.');
    }
    priority = req.query.priority.toLowerCase();
    if (!['low', 'medium', 'high'].includes(priority)) {
      throw new AppError(400, 'priority must be low, medium, or high.');
    }
  }

  const [faults, total] = await Promise.all([
    FaultReport.find(filter)
      .sort({ downSince: -1 })
      .limit(1000)
      .select('equipment title description severity impact status active downSince resolvedAt reportedAt reporterName reporterContact')
      .populate('equipment', 'assetTag name status criticality')
      .lean(),
    FaultReport.countDocuments(filter)
  ]);
  const now = new Date();
  const matchingFaults = faults.map((fault) => ({
    ...fault,
    ...getPriorityDetails(fault, fault.equipment?.criticality ?? 3, now),
    downtimeHours: getFaultDowntimeHours(fault, now)
  })).sort((a, b) =>
    b.priorityScore - a.priorityScore ||
    new Date(a.downSince) - new Date(b.downSince)
  );

  const filteredFaults = priority
    ? matchingFaults.filter((fault) => fault.priorityBand === priority)
    : matchingFaults;
  const items = filteredFaults.slice(skip, skip + limit);
  const resultTotal = priority ? filteredFaults.length : total;
  res.json({ items, pagination: createPagination(page, limit, resultTotal) });
}

export async function getFault(req, res) {
  const fault = await FaultReport.findById(req.params.id)
    .populate('equipment', 'assetTag name status criticality')
    .lean();
  if (!fault) {
    throw new AppError(404, 'Fault report was not found.');
  }
  res.json({
    item: {
      ...fault,
      ...getPriorityDetails(fault, fault.equipment?.criticality ?? 3),
      downtimeHours: getFaultDowntimeHours(fault)
    }
  });
}

export async function postFault(req, res) {
  const fault = await createFaultReport(req.body, { Equipment, FaultReport });
  res.status(201).json({ item: fault });
}

export async function patchFaultStatus(req, res) {
  const fault = await changeFaultStatus(req.params.id, req.body, { Equipment, FaultReport });
  res.json({ item: fault });
}

export function validateFaultBody(req, _res, next) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return next(new AppError(400, 'Request body must be a JSON object.'));
  }

  const unknown = Object.keys(req.body).filter((key) => !faultFields.has(key));
  if (unknown.length) {
    return next(new AppError(400, `Unknown fault field(s): ${unknown.join(', ')}.`));
  }
  for (const field of ['equipment', 'title', 'description', 'reporterName', 'reporterContact']) {
    if (typeof req.body[field] !== 'string' || !req.body[field].trim()) {
      return next(new AppError(400, `${field} is required.`));
    }
  }
  for (const field of ['severity', 'impact']) {
    if (!Number.isInteger(req.body[field]) || req.body[field] < 1 || req.body[field] > 5) {
      return next(new AppError(400, `${field} must be an integer from 1 to 5.`));
    }
  }
  if (req.body.downSince !== undefined) {
    const timestamp = new Date(req.body.downSince);
    if (Number.isNaN(timestamp.getTime()) || timestamp > new Date()) {
      return next(new AppError(400, 'downSince must be a valid timestamp no later than now.'));
    }
  }
  if (!mongoose.isValidObjectId(req.body.equipment)) {
    return next(new AppError(400, 'equipment must be a valid equipment ID.'));
  }
  next();
}

export function validateFaultStatusBody(req, _res, next) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return next(new AppError(400, 'Request body must be a JSON object.'));
  }
  if (Object.keys(req.body).some((key) => !['status', 'note'].includes(key))) {
    return next(new AppError(400, 'Only status and note can be provided.'));
  }
  if (!validStatuses.has(req.body.status)) {
    return next(new AppError(400, 'status must be acknowledged, in_progress, resolved, or closed.'));
  }
  if (req.body.note !== undefined &&
    (typeof req.body.note !== 'string' || req.body.note.length > 500)) {
    return next(new AppError(400, 'note must be text no longer than 500 characters.'));
  }
  next();
}
