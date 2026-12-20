import Equipment from '../models/Equipment.js';
import FaultReport from '../models/FaultReport.js';
import { AppError } from '../middleware/AppError.js';
import {
  createEquipment,
  updateEquipment
} from '../services/equipmentFaultService.js';
import { createPagination, escapeSearchText, parseListQuery } from '../utils/listQuery.js';

const equipmentStatuses = new Set(['operational', 'under_repair', 'retired']);

const equipmentFields = new Set([
  'assetTag', 'name', 'category', 'labName', 'location',
  'manufacturer', 'model', 'serialNumber', 'criticality', 'status'
]);

export async function listEquipment(req, res) {
  const { page, limit, skip } = parseListQuery(req.query);
  const filter = {};
  if (req.query.status !== undefined) {
    if (!equipmentStatuses.has(req.query.status)) {
      throw new AppError(400, 'status must be operational, under_repair, or retired.');
    }
    filter.status = req.query.status;
  }
  for (const field of ['labName', 'category']) {
    if (req.query[field] !== undefined) {
      if (typeof req.query[field] !== 'string' || !req.query[field].trim()) {
        throw new AppError(400, `${field} must be a non-empty string.`);
      }
      filter[field] = req.query[field].trim();
    }
  }
  if (req.query.criticality !== undefined) {
    const criticality = Number(req.query.criticality);
    if (!Number.isInteger(criticality) || criticality < 1 || criticality > 5) {
      throw new AppError(400, 'criticality must be an integer from 1 to 5.');
    }
    filter.criticality = criticality;
  }
  if (req.query.q?.trim()) {
    const search = new RegExp(escapeSearchText(req.query.q.trim()), 'i');
    filter.$or = ['assetTag', 'name', 'category', 'labName', 'location']
      .map((field) => ({ [field]: search }));
  }

  const [items, total] = await Promise.all([
    Equipment.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Equipment.countDocuments(filter)
  ]);
  res.json({ items, pagination: createPagination(page, limit, total) });
}

export async function getEquipment(req, res) {
  const equipment = await Equipment.findById(req.params.id).lean();
  if (!equipment) {
    throw new AppError(404, 'Equipment was not found.');
  }
  res.json({ item: equipment });
}

export async function postEquipment(req, res) {
  const equipment = await createEquipment(req.body, Equipment);
  res.status(201).json({ item: equipment });
}

export async function patchEquipment(req, res) {
  const equipment = await updateEquipment(req.params.id, req.body, { Equipment, FaultReport });
  res.json({ item: equipment });
}

export function validateEquipmentBody({ partial = false } = {}) {
  return (req, _res, next) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(new AppError(400, 'Request body must be a JSON object.'));
    }

    const unknown = Object.keys(req.body).filter((key) => !equipmentFields.has(key));
    if (unknown.length) {
      return next(new AppError(400, `Unknown equipment field(s): ${unknown.join(', ')}.`));
    }
    if (!partial && ['assetTag', 'name', 'category', 'labName', 'location'].some((key) => !req.body[key])) {
      return next(new AppError(400, 'assetTag, name, category, labName, and location are required.'));
    }
    if (req.body.criticality !== undefined &&
      (!Number.isInteger(req.body.criticality) || req.body.criticality < 1 || req.body.criticality > 5)) {
      return next(new AppError(400, 'criticality must be an integer from 1 to 5.'));
    }
    next();
  };
}
