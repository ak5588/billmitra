import { Router } from 'express';
import { AppConfig, env } from '../../config/env';
import { createAuthMiddleware } from '../../middlewares/authMiddleware';
import { getAsset } from '../../controllers/assetController';

export function createV2AssetsRouter(config: AppConfig = env) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  router.get('/:id', authMiddleware, getAsset);

  return router;
}
