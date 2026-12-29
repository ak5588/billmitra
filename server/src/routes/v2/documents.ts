import { Router } from 'express';
import { AppConfig, env } from '../../config/env';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../../middlewares/authMiddleware';
import {
  calculateDocumentHandler,
  createDocumentDraftHandler,
  createIssueDocumentHandler,
  deleteDocumentDraftHandler,
  getDocumentHandler,
  updateDocumentDraftHandler,
} from '../../controllers/documentController';
import type { IssuanceDependencies } from '../../types/document';

export function createV2DocumentsRouter(
  config: AppConfig = env,
  issuanceDeps?: IssuanceDependencies
) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  router.use(authMiddleware, requireRole('business_owner'), requireBusinessContext);

  router.post('/calculate', calculateDocumentHandler);
  router.post('/', createDocumentDraftHandler);
  router.get('/:id', getDocumentHandler);
  router.patch('/:id', updateDocumentDraftHandler);
  router.delete('/:id', deleteDocumentDraftHandler);
  router.post('/:id/issue', createIssueDocumentHandler(issuanceDeps));

  return router;
}
