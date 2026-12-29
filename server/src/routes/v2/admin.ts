import { Router } from 'express';
import { AppConfig, env } from '../../config/env';
import { createAuthMiddleware, requireRole } from '../../middlewares/authMiddleware';
import {
  createAdminBusiness,
  getAdminActivity,
  getAdminBusiness,
  listAdminBusinesses,
  patchAdminBusinessOwner,
  patchAdminBusinessProfile,
  patchAdminBusinessStatus,
  patchAdminBusinessVisibility,
  postAdminResetOwnerPassword,
  postAdminUploadAsset,
} from '../../controllers/adminController';
import {
  configureAdminBusinessSequenceHandler,
  listAdminBusinessSequencesHandler,
} from '../../controllers/documentController';
import { assignBusinessTemplateHandler } from '../../controllers/templateController';

export function createV2AdminRouter(config: AppConfig = env) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(config);

  router.use(authMiddleware, requireRole('super_admin'));

  router.get('/businesses', listAdminBusinesses);
  router.post('/businesses', createAdminBusiness);
  router.get('/businesses/:id', getAdminBusiness);
  router.patch('/businesses/:id/profile', patchAdminBusinessProfile);
  router.patch('/businesses/:id/owner', patchAdminBusinessOwner);
  router.patch('/businesses/:id/status', patchAdminBusinessStatus);
  router.patch('/businesses/:id/visibility', patchAdminBusinessVisibility);
  router.post('/businesses/:id/reset-password', postAdminResetOwnerPassword);
  router.post('/businesses/:id/assets', postAdminUploadAsset);
  router.get('/businesses/:id/sequences', listAdminBusinessSequencesHandler);
  router.put('/businesses/:id/sequences/:type', configureAdminBusinessSequenceHandler);
  router.put('/businesses/:id/templates/:type', assignBusinessTemplateHandler);
  router.get('/activity', getAdminActivity);

  return router;
}
