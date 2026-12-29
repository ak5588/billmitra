import { Request, Response, NextFunction } from 'express';
import { HttpError } from '../utils/httpError';

const RESERVED_ERROR_KEYS = new Set(['code', 'message', 'fieldErrors', 'status', 'stack', 'requestId']);

function sanitizeErrorDetails(details?: Record<string, unknown>): Record<string, unknown> {
  if (!details) return {};
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (!RESERVED_ERROR_KEYS.has(key)) {
      safe[key] = value;
    }
  }
  return safe;
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({
      ...sanitizeErrorDetails(err.details),
      code: err.code,
      message: err.message,
      ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}),
    });
  }

  // Avoid logging credentials, cookies, or authorization headers.
  console.error('[server error]', err?.name || 'Error', err?.message || err);

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      code: 'INVALID_JSON',
      message: 'Invalid JSON request body.',
    });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload is too large. Try smaller images.',
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      code: 'INVALID_ID',
      message: 'Invalid resource ID.',
    });
  }

  if (err?.name === 'ValidationError') {
    return res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: err.message || 'Validation failed.',
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      code: 'CONFLICT',
      message: 'A record with that value already exists.',
    });
  }

  if (
    err?.name === 'MongoNetworkError' ||
    err?.name === 'MongoServerSelectionError' ||
    err?.name === 'MongooseServerSelectionError'
  ) {
    return res.status(503).json({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Database is temporarily unavailable. Please try again later.',
    });
  }

  return res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'Internal server error.',
  });
}
