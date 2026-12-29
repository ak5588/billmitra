import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppConfig, env } from '../../config/env';
import { createAuthMiddleware, requireRole } from '../../middlewares/authMiddleware';
import {
  createTemplateHandler,
  duplicateTemplateHandler,
  getRendererSchemaHandler,
  getTemplateHandler,
  listRenderersHandler,
  listTemplatesHandler,
  previewTemplateByIdHandler,
  previewUnsavedTemplateHandler,
  publishTemplateHandler,
  retireTemplateHandler,
  updateTemplateHandler,
  validateTemplateHandler,
} from '../../controllers/templateController';

export function createV2TemplatesAdminRouter(config: AppConfig = env) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  const previewRateLimit = rateLimit({
    windowMs: 60_000,
    max: config.nodeEnv === 'test' ? 200 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      code: 'RATE_LIMITED',
      message: 'Too many preview requests. Please wait a moment and try again.',
    },
  });

  router.use(authMiddleware, requireRole('super_admin'));

  router.get('/template-renderers', listRenderersHandler);
  router.get('/template-renderers/:key/versions/:version/schema', getRendererSchemaHandler);

  router.get('/templates', listTemplatesHandler);
  router.post('/templates/validate', validateTemplateHandler);
  router.post('/templates/preview', previewRateLimit, previewUnsavedTemplateHandler);
  router.post('/templates', createTemplateHandler);
  router.get('/templates/:id', getTemplateHandler);
  router.patch('/templates/:id', updateTemplateHandler);
  router.post('/templates/:id/preview', previewRateLimit, previewTemplateByIdHandler);
  router.post('/templates/:id/publish', publishTemplateHandler);
  router.post('/templates/:id/duplicate', duplicateTemplateHandler);
  router.post('/templates/:id/retire', retireTemplateHandler);

  return router;
}
