import { Request, Response, NextFunction } from 'express';
import { AppConfig, env } from '../config/env';
import { AuthRequest } from '../middlewares/authMiddleware';
import {
  validateChangePasswordInput,
  validateLoginInput,
} from '../validators/authValidator';
import {
  authenticateUser,
  getUserProfile,
  revokeUserSessions,
  updateUserPassword,
} from '../services/authService';

function getSessionCookieOptions(config: AppConfig) {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge: config.sessionTtlMs,
  } as const;
}

function getClearCookieOptions(config: AppConfig) {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
  } as const;
}

export function createAuthController(config: AppConfig = env) {
  return {
    signupDisabled(_req: Request, res: Response) {
      return res.status(403).json({
        code: 'SIGNUP_DISABLED',
        message: 'Public registration is disabled. Contact your administrator.',
      });
    },

    async login(req: Request, res: Response, next: NextFunction) {
      try {
        const input = validateLoginInput(req.body);
        const { token, user } = await authenticateUser(input, config);
        res.cookie(config.cookieName, token, getSessionCookieOptions(config));
        // Never return raw JWTs in JSON response bodies.
        return res.json({ user });
      } catch (err) {
        return next(err);
      }
    },

    async getMe(req: AuthRequest, res: Response, next: NextFunction) {
      try {
        if (!req.actor) {
          return res.status(401).json({
            code: 'UNAUTHORIZED',
            message: 'Authentication required. Please sign in.',
          });
        }
        const user = await getUserProfile(req.actor.userId);
        return res.json({ user });
      } catch (err) {
        return next(err);
      }
    },

    async logout(req: AuthRequest, res: Response, next: NextFunction) {
      try {
        if (req.actor?.userId) {
          await revokeUserSessions(req.actor.userId);
        }
        res.clearCookie(config.cookieName, getClearCookieOptions(config));
        return res.json({ message: 'Logged out successfully.' });
      } catch (err) {
        return next(err);
      }
    },

    async changePassword(req: AuthRequest, res: Response, next: NextFunction) {
      try {
        if (!req.actor) {
          return res.status(401).json({
            code: 'UNAUTHORIZED',
            message: 'Authentication required. Please sign in.',
          });
        }
        const { currentPassword, newPassword } = validateChangePasswordInput(req.body);
        await updateUserPassword(req.actor.userId, currentPassword, newPassword);
        // Existing sessions (including current) are invalidated; clear cookie and require fresh login.
        res.clearCookie(config.cookieName, getClearCookieOptions(config));
        return res.json({
          message: 'Password updated successfully. Please sign in again.',
          reauthenticationRequired: true,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
