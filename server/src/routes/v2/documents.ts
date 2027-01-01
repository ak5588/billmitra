import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppConfig, env } from '../../config/env';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../../middlewares/authMiddleware';
import {
  calculateDocumentHandler,
  createDocumentDraftHandler,
  createGetInvoiceConfigHandler,
  createIssueDocumentHandler,
  createPreviewHistoricalDocumentHandler,
  createPreviewInvoiceDraftHandler,
  deleteDocumentDraftHandler,
  duplicateInvoiceDraftHandler,
  getDocumentDetailsHandler,
  getDocumentHandler,
  listDocumentHistoryHandler,
  listInvoiceDraftsHandler,
  updateDocumentDraftHandler,
} from '../../controllers/documentController';
import type { IssuanceDependencies } from '../../types/document';

export function createV2DocumentsRouter(
  config: AppConfig = env,
  issuanceDeps?: IssuanceDependencies
) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  const previewRateLimit = rateLimit({
    windowMs: 60_000,
    max: config.nodeEnv === 'test' ? 200 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      code: 'RATE_LIMITED',
      message: 'Too many PDF preview requests. Please wait a moment and try again.',
    },
  });

  router.use(authMiddleware, requireRole('business_owner'), requireBusinessContext);

  router.get('/config', createGetInvoiceConfigHandler(issuanceDeps));
  router.get('/history', listDocumentHistoryHandler);
  router.get('/', listInvoiceDraftsHandler);
  router.post('/calculate', calculateDocumentHandler);
  router.post('/', createDocumentDraftHandler);
  router.get('/:id/details', getDocumentDetailsHandler);
  router.get(
    '/:id/historical-preview',
    previewRateLimit,
    createPreviewHistoricalDocumentHandler(issuanceDeps)
  );
  router.get('/:id', getDocumentHandler);
  router.get('/:id/preview', previewRateLimit, createPreviewInvoiceDraftHandler(issuanceDeps));
  router.patch('/:id', updateDocumentDraftHandler);
  router.delete('/:id', deleteDocumentDraftHandler);
  router.post('/:id/duplicate', duplicateInvoiceDraftHandler);
  router.post('/:id/issue', createIssueDocumentHandler(issuanceDeps));

  return router;
}
