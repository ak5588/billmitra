import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware';
import {
  assertValidObjectId,
  parseAssetKind,
  parseProvisioningKey,
  validateCompanyProfileInput,
  validateCreateBusinessInput,
  validateResetOwnerPasswordInput,
  validateUpdateOwnerInput,
  validateUpdateStatusInput,
  validateUpdateVisibilityInput,
} from '../validators/businessValidator';
import {
  getBusinessDetailsForAdmin,
  listBusinesses,
  provisionBusiness,
  resetBusinessOwnerPassword,
  updateBusinessStatus,
  updateCompanyProfile,
  updateOwnerIdentity,
  updateProfileVisibility,
} from '../services/businessService';
import { uploadAndAssignBrandingAsset } from '../services/assetService';
import { listActivityLogs } from '../services/activityService';

export async function listAdminBusinesses(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const result = await listBusinesses(req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function createAdminBusiness(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.actor) {
      return res.status(401).json({ code: 'UNAUTHORIZED', message: 'Unauthorized.' });
    }
    const input = validateCreateBusinessInput(req.body);
    const idempotencyKey = parseProvisioningKey(
      req.headers['idempotency-key'] ?? req.body?.provisioningKey
    );
    const result = await provisionBusiness(req.actor.userId, input, idempotencyKey);
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getAdminBusiness(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const id = assertValidObjectId(req.params.id, 'business ID');
    const business = await getBusinessDetailsForAdmin(id);
    return res.json({ business });
  } catch (err) {
    return next(err);
  }
}

export async function patchAdminBusinessProfile(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.actor) {
      return res.status(401).json({ code: 'UNAUTHORIZED', message: 'Unauthorized.' });
    }
    const id = assertValidObjectId(req.params.id, 'business ID');
    const company = validateCompanyProfileInput(req.body?.company ?? req.body, {
      requireName: false,
    });
    const expectedRevision =
      typeof req.body?.expectedRevision === 'number' ? req.body.expectedRevision : undefined;
    const result = await updateCompanyProfile(req.actor.userId, id, company, expectedRevision);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function patchAdminBusinessOwner(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.actor) {
      return res.status(401).json({ code: 'UNAUTHORIZED', message: 'Unauthorized.' });
    }
    const id = assertValidObjectId(req.params.id, 'business ID');
    const input = validateUpdateOwnerInput(req.body);
    const result = await updateOwnerIdentity(req.actor.userId, id, input);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function patchAdminBusinessStatus(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.actor) {
      return res.status(401).json({ code: 'UNAUTHORIZED', message: 'Unauthorized.' });
    }
    const id = assertValidObjectId(req.params.id, 'business ID');
    const input = validateUpdateStatusInput(req.body);
    const result = await updateBusinessStatus(req.actor.userId, id, input);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function patchAdminBusinessVisibility(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.actor) {
      return res.status(401).json({ code: 'UNAUTHORIZED', message: 'Unauthorized.' });
    }
    const id = assertValidObjectId(req.params.id, 'business ID');
    const input = validateUpdateVisibilityInput(req.body);
    const result = await updateProfileVisibility(req.actor.userId, id, input);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function postAdminResetOwnerPassword(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.actor) {
      return res.status(401).json({ code: 'UNAUTHORIZED', message: 'Unauthorized.' });
    }
    const id = assertValidObjectId(req.params.id, 'business ID');
    const input = validateResetOwnerPasswordInput(req.body);
    const result = await resetBusinessOwnerPassword(req.actor.userId, id, input);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function postAdminUploadAsset(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.actor) {
      return res.status(401).json({ code: 'UNAUTHORIZED', message: 'Unauthorized.' });
    }
    const id = assertValidObjectId(req.params.id, 'business ID');
    const kind = parseAssetKind(req.body?.kind);
    const result = await uploadAndAssignBrandingAsset(
      req.actor.userId,
      id,
      kind,
      req.body?.dataUrl
    );
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getAdminActivity(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const result = await listActivityLogs(req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}
