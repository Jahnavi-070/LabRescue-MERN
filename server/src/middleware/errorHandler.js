import mongoose from 'mongoose';
import { AppError } from './AppError.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({ message: 'Route not found.' });
}

export function errorHandler(error, _req, res, _next) {
  if (error instanceof AppError) {
    return res.status(error.status).json({
      message: error.message,
      ...(error.details ? { details: error.details } : {})
    });
  }

  if (error instanceof mongoose.Error.ValidationError) {
    return res.status(400).json({
      message: 'Request validation failed.',
      details: Object.values(error.errors).map(({ path, message }) => ({ path, message }))
    });
  }

  if (error instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: `Invalid value for ${error.path}.` });
  }

  if (error?.code === 11000) {
    return res.status(409).json({ message: 'A record with that unique value already exists.' });
  }

  console.error(error);
  return res.status(500).json({ message: 'An unexpected server error occurred.' });
}
