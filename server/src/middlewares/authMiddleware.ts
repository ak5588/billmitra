import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { AppConfig, env } from '../config/env';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { HttpError } from '../utils/httpError';
import { isValidRole, isValidStatus } from '../services/authService';
import type { ActorContext, UserRole } from '../types/auth';

export interface AuthRequest extends Request {
  userId?: string;
  actor?: ActorContext;
}

interface VerifiedJwtClaims {
  sub?: unknown;
  authVersion?: unknown;
}

const ALLOWED_WHEN_PASSWORD_CHANGE_REQUIRED: ReadonlySet<string> = new Set([
  'GET /api/v2/auth/me',
  'POST /api/v2/auth/logout',
  'PUT /api/v2/auth/password',
  'GET /auth/me',
  'POST /auth/logout',
  'PUT /auth/change-password',
]);

function normalizeRouteKey(req: Request): string {
  const path = `${req.baseUrl}${req.path}`.replace(/\/+$/, '') || '/';
  return `${req.method.toUpperCase()} ${path}`;
}

export function createAuthMiddleware(config: AppConfig = env) {
  return async function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
    // Strictly cookie-based authentication — never accept query-string tokens or Bearer headers.
    const token = req.cookies?.[config.cookieName];

    if (typeof token !== 'string' || !token) {
      return res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in.',
      });
    }

    let claims: VerifiedJwtClaims;
    try {
      claims = jwt.verify(token, config.jwtSecret, {
        algorithms: ['HS256'],
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      }) as VerifiedJwtClaims;
    } catch {
      return res.status(401).json({
        code: 'INVALID_SESSION',
        message: 'Session expired or invalid. Please sign in again.',
      });
    }

    const userId = typeof claims.sub === 'string' ? claims.sub : '';
    const tokenAuthVersion = claims.authVersion;

    if (
      !userId ||
      !mongoose.Types.ObjectId.isValid(userId) ||
      typeof tokenAuthVersion !== 'number' ||
      !Number.isInteger(tokenAuthVersion) ||
      tokenAuthVersion < 0
    ) {
      return res.status(401).json({
        code: 'INVALID_SESSION',
        message: 'Session is invalid. Please sign in again.',
      });
    }

    try {
      if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({
          code: 'SERVICE_UNAVAILABLE',
          message: 'Authentication service is temporarily unavailable.',
        });
      }

      const user = await User.findById(userId).select(
        'name email role status authVersion mustChangePassword'
      );

      if (!user) {
        return res.status(401).json({
          code: 'INVALID_SESSION',
          message: 'Session is no longer valid. Please sign in again.',
        });
      }

      // Fail closed on missing/invalid role, status, or authVersion (legacy unprovisioned accounts).
      if (
        !isValidRole(user.role) ||
        !isValidStatus(user.status) ||
        typeof user.authVersion !== 'number' ||
        !Number.isInteger(user.authVersion) ||
        user.authVersion < 0
      ) {
        return res.status(403).json({
          code: 'ACCOUNT_UNPROVISIONED',
          message: 'This account is not provisioned for access. Contact your administrator.',
        });
      }

      if (user.status === 'suspended') {
        return res.status(403).json({
          code: 'ACCOUNT_SUSPENDED',
          message: 'This account has been suspended. Contact your administrator.',
        });
      }

      if (user.authVersion !== tokenAuthVersion) {
        return res.status(401).json({
          code: 'SESSION_REVOKED',
          message: 'Your session has been invalidated. Please sign in again.',
        });
      }

      const mustChangePassword = Boolean(user.mustChangePassword);
      const routeKey = normalizeRouteKey(req);

      if (mustChangePassword && !ALLOWED_WHEN_PASSWORD_CHANGE_REQUIRED.has(routeKey)) {
        return res.status(403).json({
          code: 'PASSWORD_CHANGE_REQUIRED',
          message: 'You must change your password before accessing this resource.',
        });
      }

      // Resolve trusted business relationship server-side from unique businesses.ownerUserId.
      let businessId: string | undefined;
      if (user.role === 'business_owner') {
        const business = await Business.findOne({ ownerUserId: user._id })
          .select('_id status')
          .lean();

        if (business && business.status === 'suspended') {
          return res.status(403).json({
            code: 'BUSINESS_SUSPENDED',
            message: 'This business account has been suspended. Contact your administrator.',
          });
        }
        if (business && business.status === 'provisioning') {
          return res.status(403).json({
            code: 'BUSINESS_PROVISIONING',
            message: 'This business account is still being set up. Contact your administrator.',
          });
        }
        if (business && business.status === 'active') {
          businessId = business._id.toString();
        }
      }

      req.userId = user._id.toString();
      req.actor = {
        userId: user._id.toString(),
        email: user.email,
        name: user.name || '',
        role: user.role,
        status: user.status,
        mustChangePassword,
        ...(businessId ? { businessId } : {}),
      };

      return next();
    } catch {
      return next(
        new HttpError(
          503,
          'Authentication service is temporarily unavailable.',
          'SERVICE_UNAVAILABLE'
        )
      );
    }
  };
}

export const authMiddleware = createAuthMiddleware(env);

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.actor) {
      return res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in.',
      });
    }

    if (!allowedRoles.includes(req.actor.role)) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'You do not have permission to access this resource.',
      });
    }

    return next();
  };
}

/**
 * Ensures business-owned resources can only be accessed by an active business_owner
 * linked to a verified active business.
 */
export function requireBusinessContext(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.actor) {
    return res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Authentication required. Please sign in.',
    });
  }

  if (req.actor.role !== 'business_owner') {
    return res.status(403).json({
      code: 'FORBIDDEN',
      message: 'Business owner access is required for this resource.',
    });
  }

  if (!req.actor.businessId) {
    return res.status(403).json({
      code: 'BUSINESS_SETUP_REQUIRED',
      message:
        'Your account is not linked to an active business yet. Contact your administrator.',
    });
  }

  return next();
}
