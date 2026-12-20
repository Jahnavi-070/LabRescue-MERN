import { AppError } from '../middleware/AppError.js';

const MAX_LIMIT = 100;

export function parseListQuery(query) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 10 : Number(query.limit);

  if (!Number.isSafeInteger(page) || page < 1) {
    throw new AppError(400, 'page must be a positive whole number.');
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new AppError(400, `limit must be a whole number from 1 to ${MAX_LIMIT}.`);
  }
  if (query.q !== undefined &&
    (typeof query.q !== 'string' || query.q.trim().length > 100)) {
    throw new AppError(400, 'q must be text no longer than 100 characters.');
  }
  if (query.priority !== undefined &&
    (typeof query.priority !== 'string' ||
      !['low', 'medium', 'high'].includes(query.priority.toLowerCase()))) {
    throw new AppError(400, 'priority must be low, medium, or high.');
  }

  return { page, limit, skip: (page - 1) * limit };
}

export function escapeSearchText(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function createPagination(page, limit, total) {
  const totalPages = Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1
  };
}
