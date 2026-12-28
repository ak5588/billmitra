import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware';
import {
  assertValidMasterId,
  parseMasterListQuery,
  validateItemCreateInput,
  validateItemPatchInput,
  validateMasterStatusInput,
} from '../validators/masterValidator';
import {
  createItem,
  getItemById,
  listItems,
  updateItem,
  updateItemStatus,
} from '../services/itemService';

function requireActorBusinessId(req: AuthRequest): string {
  const businessId = req.actor?.businessId;
  if (!businessId) {
    throw new Error('Missing verified business context.');
  }
  return businessId;
}

export async function listItemsHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const params = parseMasterListQuery(req.query, { includeItemType: true });
    const result = await listItems(businessId, params);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getItemHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const itemId = assertValidMasterId(req.params.id, 'item ID');
    const item = await getItemById(businessId, itemId);
    return res.json({ item });
  } catch (err) {
    return next(err);
  }
}

export async function createItemHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const payload = validateItemCreateInput(req.body);
    const item = await createItem(businessId, payload);
    return res.status(201).json({ item });
  } catch (err) {
    return next(err);
  }
}

export async function updateItemHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const itemId = assertValidMasterId(req.params.id, 'item ID');
    const payload = validateItemPatchInput(req.body);
    const item = await updateItem(businessId, itemId, payload);
    return res.json({ item });
  } catch (err) {
    return next(err);
  }
}

export async function updateItemStatusHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const itemId = assertValidMasterId(req.params.id, 'item ID');
    const { active, expectedRevision } = validateMasterStatusInput(req.body);
    const item = await updateItemStatus(businessId, itemId, active, expectedRevision);
    return res.json({ item });
  } catch (err) {
    return next(err);
  }
}
