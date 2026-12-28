import { Router, Response } from 'express';
import { AppConfig, env } from '../config/env';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../middlewares/authMiddleware';

export function createLegacyInvoiceRouter(config: AppConfig = env) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  // Legacy invoice routes remain safely restricted during V2 transition:
  // 1) Require valid cookie session, active user, active business, and business_owner role.
  // 2) Explicitly block newly provisioned V2 accounts from mutating/reading unmigrated V1 records.
  router.use(authMiddleware, requireRole('business_owner'), requireBusinessContext);

  router.use((_req, res: Response) => {
    return res.status(403).json({
      code: 'LEGACY_MODULE_DISABLED',
      message:
        'Legacy invoice routes are disabled during the V2 transition. Document modules will be enabled in a future phase.',
    });
  });

  return router;
}

export default createLegacyInvoiceRouter(env);
