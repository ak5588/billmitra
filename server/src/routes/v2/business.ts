import { Router } from 'express';
import { AppConfig, env } from '../../config/env';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../../middlewares/authMiddleware';
import { getBusinessContext, getBusinessProfile } from '../../controllers/businessController';

export function createV2BusinessRouter(config: AppConfig = env) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  router.use(authMiddleware, requireRole('business_owner'), requireBusinessContext);

  router.get('/context', getBusinessContext);
  router.get('/profile', getBusinessProfile);

  return router;
}
