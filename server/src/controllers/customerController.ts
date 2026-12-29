import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware';
import {
  assertValidMasterId,
  parseMasterListQuery,
  validateCustomerCreateInput,
  validateCustomerPatchInput,
  validateMasterStatusInput,
} from '../validators/masterValidator';
import {
  createCustomer,
  getCustomerById,
  listCustomers,
  updateCustomer,
  updateCustomerStatus,
} from '../services/customerService';

function requireActorBusinessId(req: AuthRequest): string {
  const businessId = req.actor?.businessId;
  if (!businessId) {
    throw new Error('Missing verified business context.');
  }
  return businessId;
}

export async function listCustomersHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const params = parseMasterListQuery(req.query);
    const result = await listCustomers(businessId, params);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getCustomerHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const customerId = assertValidMasterId(req.params.id, 'customer ID');
    const customer = await getCustomerById(businessId, customerId);
    return res.json({ customer });
  } catch (err) {
    return next(err);
  }
}

export async function createCustomerHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const payload = validateCustomerCreateInput(req.body);
    const customer = await createCustomer(businessId, payload);
    return res.status(201).json({ customer });
  } catch (err) {
    return next(err);
  }
}

export async function updateCustomerHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const customerId = assertValidMasterId(req.params.id, 'customer ID');
    const payload = validateCustomerPatchInput(req.body);
    const customer = await updateCustomer(businessId, customerId, payload);
    return res.json({ customer });
  } catch (err) {
    return next(err);
  }
}

export async function updateCustomerStatusHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const customerId = assertValidMasterId(req.params.id, 'customer ID');
    const { active, expectedRevision } = validateMasterStatusInput(req.body);
    const customer = await updateCustomerStatus(businessId, customerId, active, expectedRevision);
    return res.json({ customer });
  } catch (err) {
    return next(err);
  }
}
