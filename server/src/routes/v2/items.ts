import { Router } from 'express';
import { AppConfig, env } from '../../config/env';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../../middlewares/authMiddleware';
import {
  createItemHandler,
  getItemHandler,
  listItemsHandler,
  updateItemHandler,
  updateItemStatusHandler,
} from '../../controllers/itemController';

export function createV2ItemsRouter(config: AppConfig = env) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  router.use(authMiddleware, requireRole('business_owner'), requireBusinessContext);

  router.get('/', listItemsHandler);
  router.post('/', createItemHandler);
  router.get('/:id', getItemHandler);
  router.patch('/:id', updateItemHandler);
  router.patch('/:id/status', updateItemStatusHandler);

  // No DELETE endpoint: master records are archive/restore only.
  return router;
}
