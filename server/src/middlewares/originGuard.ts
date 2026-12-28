import { Request, Response, NextFunction } from 'express';
import { AppConfig, env } from '../config/env';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOriginFromReferer(referer: string | undefined): string | null {
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

function hasRequestBody(req: Request): boolean {
  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > 0) return true;
  if (req.headers['transfer-encoding']) return true;
  return false;
}

/**
 * Multi-layered CSRF and origin defense for cookie-authenticated JSON APIs:
 * 1. Exact allowed-origin verification (rejects missing or untrusted origins).
 * 2. Mandatory custom CSRF header (`X-BillMitra-CSRF: 1`).
 * 3. JSON Content-Type check when a request carries a body.
 */
export function createOriginGuard(config: AppConfig = env) {
  const allowedOriginSet = new Set(config.allowedOrigins);

  return function originGuard(req: Request, res: Response, next: NextFunction) {
    const method = req.method.toUpperCase();

    // Safe methods and CORS preflight bypass CSRF checks.
    if (!STATE_CHANGING_METHODS.has(method)) {
      return next();
    }

    const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const effectiveOrigin =
      rawOrigin || extractOriginFromReferer(req.headers.referer as string | undefined);

    if (!effectiveOrigin || !allowedOriginSet.has(effectiveOrigin)) {
      return res.status(403).json({
        code: 'CSRF_ORIGIN_REJECTED',
        message: 'Cross-origin request blocked.',
      });
    }

    const csrfHeader = req.headers[config.csrfHeaderName];
    if (csrfHeader !== '1') {
      return res.status(403).json({
        code: 'CSRF_HEADER_MISSING',
        message: 'Missing required CSRF protection header.',
      });
    }

    if (hasRequestBody(req)) {
      const contentType = req.headers['content-type'] || '';
      if (!contentType.toLowerCase().includes('application/json')) {
        return res.status(415).json({
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Content-Type must be application/json.',
        });
      }
    }

    return next();
  };
}
