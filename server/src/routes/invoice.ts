import { Router } from 'express';
import { AppConfig, env } from '../config/env';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../middlewares/authMiddleware';
import {
  createInvoice,
  getAllInvoices,
  getInvoiceById,
  updateInvoice,
  deleteInvoice,
  downloadInvoicePdf,
  downloadInvoiceJson,
} from '../controllers/invoiceController';

export function createLegacyInvoiceRouter(config: AppConfig = env) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  // Legacy invoice routes must enforce the full V2 security model:
  // cookie auth, active user, authVersion, business_owner role, and verified business link.
  router.use(authMiddleware, requireRole('business_owner'), requireBusinessContext);

  router.post('/create', createInvoice);
  router.get('/all', getAllInvoices);
  router.get('/:id/pdf', downloadInvoicePdf);
  router.get('/:id/download', downloadInvoiceJson);
  router.get('/:id', getInvoiceById);
  router.put('/:id', updateInvoice);
  router.delete('/:id', deleteInvoice);

  return router;
}

export default createLegacyInvoiceRouter(env);
