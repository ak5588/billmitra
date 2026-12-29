import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware';
import {
  assertValidDocumentId,
  parseIdempotencyKeyHeader,
  validateCalculateInput,
  validateCreateDraftInput,
  validateDeleteRevision,
  validateIssueInput,
  validatePatchDraftInput,
  validateSequenceConfigInput,
} from '../validators/documentValidator';
import { assertValidObjectId } from '../validators/businessValidator';
import {
  calculateDocumentPreview,
  createDocumentDraft,
  deleteDocumentDraft,
  getDocumentById,
  updateDocumentDraft,
} from '../services/documentService';
import { issueDocument } from '../services/documentIssuanceService';
import {
  configureDocumentSequence,
  listBusinessSequencesForAdmin,
} from '../services/documentSequenceService';
import type { IssuanceDependencies } from '../types/document';

function requireActorBusinessId(req: AuthRequest): string {
  if (!req.actor?.businessId) {
    throw new Error('Missing verified business context.');
  }
  return req.actor.businessId;
}

export async function calculateDocumentHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const input = validateCalculateInput(req.body);
    const result = await calculateDocumentPreview(businessId, input);
    res.setHeader('Cache-Control', 'no-store');
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function createDocumentDraftHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const userId = req.actor!.userId;
    const idempotencyKey = parseIdempotencyKeyHeader(req.header('Idempotency-Key'), {
      required: false,
    });
    const input = validateCreateDraftInput(req.body);
    const { document, replayed } = await createDocumentDraft(
      businessId,
      userId,
      input,
      idempotencyKey
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.status(replayed ? 200 : 201).json({ document, replayed });
  } catch (err) {
    return next(err);
  }
}

export async function getDocumentHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const businessId = requireActorBusinessId(req);
    const documentId = assertValidDocumentId(req.params.id);
    const document = await getDocumentById(businessId, documentId);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ document });
  } catch (err) {
    return next(err);
  }
}

export async function updateDocumentDraftHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const documentId = assertValidDocumentId(req.params.id);
    const patch = validatePatchDraftInput(req.body);
    const document = await updateDocumentDraft(businessId, documentId, patch);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ document });
  } catch (err) {
    return next(err);
  }
}

export async function deleteDocumentDraftHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const documentId = assertValidDocumentId(req.params.id);
    const expectedRevision = validateDeleteRevision(
      req.query.expectedRevision !== undefined ? req.query : req.body
    );
    await deleteDocumentDraft(businessId, documentId, expectedRevision);
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

export function createIssueDocumentHandler(deps?: IssuanceDependencies) {
  return async function issueDocumentHandler(
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) {
    try {
      const businessId = requireActorBusinessId(req);
      const documentId = assertValidDocumentId(req.params.id);
      const idempotencyKey = parseIdempotencyKeyHeader(req.header('Idempotency-Key'), {
        required: true,
      })!;
      const { expectedRevision } = validateIssueInput(req.body);
      const result = await issueDocument({
        businessId,
        documentId,
        idempotencyKey,
        expectedRevision,
        deps,
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  };
}

export async function listAdminBusinessSequencesHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = assertValidObjectId(req.params.id, 'business ID');
    const result = await listBusinessSequencesForAdmin(businessId);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function configureAdminBusinessSequenceHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = assertValidObjectId(req.params.id, 'business ID');
    const input = validateSequenceConfigInput(req.params.type, req.body);
    const result = await configureDocumentSequence(req.actor!.userId, businessId, input);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}
