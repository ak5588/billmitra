import { Router } from 'express';
import { AppConfig, env } from '../../config/env';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../../middlewares/authMiddleware';
import {
  createCustomerHandler,
  getCustomerHandler,
  listCustomersHandler,
  updateCustomerHandler,
  updateCustomerStatusHandler,
} from '../../controllers/customerController';

export function createV2CustomersRouter(config: AppConfig = env) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  router.use(authMiddleware, requireRole('business_owner'), requireBusinessContext);

  router.get('/', listCustomersHandler);
  router.post('/', createCustomerHandler);
  router.get('/:id', getCustomerHandler);
  router.patch('/:id', updateCustomerHandler);
  router.patch('/:id/status', updateCustomerStatusHandler);

  // No DELETE endpoint: master records are archive/restore only.
  return router;
}
