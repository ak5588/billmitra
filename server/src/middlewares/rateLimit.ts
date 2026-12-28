import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { AppConfig, env } from '../config/env';
import { normalizeEmail } from '../validators/authValidator';

/**
 * Bounded in-memory authentication rate limiters suitable for single-instance deployment.
 * Note: Distributed rate limiting (e.g. shared store) will be required if scaling horizontally.
 */
export function createAuthRateLimiters(config: AppConfig = env) {
  const ipLimiter = rateLimit({
    windowMs: config.authRateLimitWindowMs,
    max: config.authRateLimitMaxPerIp,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
      });
    },
  });

  const accountLimiter = rateLimit({
    windowMs: config.authRateLimitWindowMs,
    max: config.authRateLimitMaxPerAccount,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const email = normalizeEmail(req.body?.email);
      const safeIp = ipKeyGenerator(req.ip || '127.0.0.1');
      return `${safeIp}:${email || 'missing'}`;
    },
    handler: (_req, res) => {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many login attempts for this account. Please try again later.',
      });
    },
  });

  return { ipLimiter, accountLimiter };
}
