import { Router } from 'express';
import { AppConfig, env } from '../config/env';
import { createAuthMiddleware } from '../middlewares/authMiddleware';
import { createAuthRateLimiters } from '../middlewares/rateLimit';
import { createAuthController } from '../controllers/authController';

export function createLegacyAuthRouter(config: AppConfig = env) {
  const router = Router();
  const controller = createAuthController(config);
  const authMiddleware = createAuthMiddleware(config);
  const { ipLimiter, accountLimiter } = createAuthRateLimiters(config);

  router.post('/signup', controller.signupDisabled);
  router.post('/login', ipLimiter, accountLimiter, controller.login);
  router.get('/me', authMiddleware, controller.getMe);
  router.post('/logout', authMiddleware, controller.logout);
  router.put('/change-password', authMiddleware, ipLimiter, controller.changePassword);

  return router;
}

export default createLegacyAuthRouter(env);
