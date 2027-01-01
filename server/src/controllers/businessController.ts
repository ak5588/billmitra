import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware';
import { getOwnerBusinessContext, getOwnerCompanyProfile } from '../services/businessService';

export function createGetBusinessContext(options?: { sandboxMode?: boolean }) {
  const sandboxMode = options?.sandboxMode === true;
  return async function getBusinessContext(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      if (!req.actor?.businessId) {
        return res.status(403).json({
          code: 'BUSINESS_SETUP_REQUIRED',
          message: 'Your account is not linked to an active business yet.',
        });
      }
      const context = await getOwnerBusinessContext(req.actor.businessId, req.actor.userId);
      return res.json({ ...context, sandboxMode });
    } catch (err) {
      return next(err);
    }
  };
}

export const getBusinessContext = createGetBusinessContext();

export async function getBusinessProfile(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.actor?.businessId) {
      return res.status(403).json({
        code: 'BUSINESS_SETUP_REQUIRED',
        message: 'Your account is not linked to an active business yet.',
      });
    }
    const profile = await getOwnerCompanyProfile(req.actor.businessId, req.actor.userId);
    return res.json(profile);
  } catch (err) {
    return next(err);
  }
}
