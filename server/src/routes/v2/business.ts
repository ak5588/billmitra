import { Router } from 'express';
import { AppConfig, env } from '../../config/env';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../../middlewares/authMiddleware';
import { createGetBusinessContext, getBusinessProfile } from '../../controllers/businessController';

export function createV2BusinessRouter(
  config: AppConfig = env,
  options?: { sandboxMode?: boolean }
) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  router.use(authMiddleware, requireRole('business_owner'), requireBusinessContext);

  router.get('/context', createGetBusinessContext(options));
  router.get('/profile', getBusinessProfile);

  return router;
}
