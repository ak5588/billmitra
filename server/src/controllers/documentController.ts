import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware';
import {
  assertValidDocumentId,
  parseIdempotencyKeyHeader,
  parseOptionalTypeQuery,
  parseRequiredExpectedRevisionQuery,
  validateCalculateInput,
  validateCreateDraftInput,
  validateDeleteRevision,
  validateHistoryQuery,
  validateIssueInput,
  validateListDraftsQuery,
  validatePatchDraftInput,
  validateSequenceConfigInput,
} from '../validators/documentValidator';
import { assertValidObjectId } from '../validators/businessValidator';
import {
  calculateDocumentPreview,
  createDocumentDraft,
  deleteDocumentDraft,
  duplicateInvoiceDraft,
  getDocumentById,
  getInvoiceEditorConfig,
  listInvoiceDrafts,
  renderInvoiceDraftPreviewPdf,
  updateDocumentDraft,
} from '../services/documentService';
import {
  getDocumentDetailWithActions,
  listDocumentHistory,
  renderHistoricalDocumentPdf,
} from '../services/documentHistoryService';
import { issueDocument } from '../services/documentIssuanceService';
import {
  configureDocumentSequence,
  listBusinessSequencesForAdmin,
} from '../services/documentSequenceService';
import { buildSafeDocumentFilename } from '../domain/documents/actions/documentDistribution';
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
    const expectedType = parseOptionalTypeQuery(req.query.type);
    const document = await getDocumentById(businessId, documentId, expectedType);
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
    const expectedType = parseOptionalTypeQuery(req.query.type);
    const document = await updateDocumentDraft(businessId, documentId, patch, expectedType);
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
    const expectedType = parseOptionalTypeQuery(req.query.type);
    await deleteDocumentDraft(businessId, documentId, expectedRevision, expectedType);
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

export function createGetInvoiceConfigHandler(deps?: IssuanceDependencies) {
  return async function getInvoiceConfigHandler(
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) {
    try {
      const businessId = requireActorBusinessId(req);
      const docType = parseOptionalTypeQuery(req.query.type) || 'invoice';
      const result = await getInvoiceEditorConfig(businessId, docType, deps);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  };
}

export const getInvoiceConfigHandler = createGetInvoiceConfigHandler();

export async function listInvoiceDraftsHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const params = validateListDraftsQuery(req.query as Record<string, unknown>);
    const result = await listInvoiceDrafts(businessId, params);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function duplicateInvoiceDraftHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const userId = req.actor!.userId;
    const sourceId = assertValidDocumentId(req.params.id);
    const expectedType = parseOptionalTypeQuery(req.query.type);
    const idempotencyKey = parseIdempotencyKeyHeader(req.header('Idempotency-Key'), {
      required: false,
    });
    const { document, replayed } = await duplicateInvoiceDraft(
      businessId,
      userId,
      sourceId,
      idempotencyKey,
      expectedType
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.status(replayed ? 200 : 201).json({ document, replayed });
  } catch (err) {
    return next(err);
  }
}

export function createPreviewInvoiceDraftHandler(deps?: IssuanceDependencies) {
  const isSandbox = deps?.sandboxMode === true || deps?.issuanceControl?.sandboxMode === true;
  return async function previewInvoiceDraftHandler(
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) {
    try {
      const businessId = requireActorBusinessId(req);
      const documentId = assertValidDocumentId(req.params.id);
      const expectedRevision = parseRequiredExpectedRevisionQuery(req.query.expectedRevision);
      const expectedType = parseOptionalTypeQuery(req.query.type);
      const rendered = await renderInvoiceDraftPreviewPdf({
        businessId,
        documentId,
        expectedRevision,
        expectedType,
        sandboxMode: isSandbox,
      });

      const safeFilename = buildSafeDocumentFilename({
        type: rendered.type,
        status: 'draft',
        fallbackDate: new Date().toISOString().slice(0, 10),
        revision: rendered.revision,
        isSandbox,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
      res.setHeader('X-BillMitra-Filename', safeFilename);
      res.setHeader('X-BillMitra-Draft-Preview', '1');
      res.setHeader('X-BillMitra-Document-Type', rendered.type);
      res.setHeader('X-BillMitra-Document-Revision', String(rendered.revision));
      if (isSandbox) {
        res.setHeader('X-BillMitra-Sandbox', '1');
      }
      return res.send(rendered.buffer);
    } catch (err) {
      return next(err);
    }
  };
}

export const previewInvoiceDraftHandler = createPreviewInvoiceDraftHandler();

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
      const expectedType = parseOptionalTypeQuery(req.query.type);
      const { expectedRevision } = validateIssueInput(req.body);
      const result = await issueDocument({
        businessId,
        documentId,
        idempotencyKey,
        expectedRevision,
        expectedType,
        deps,
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  };
}

export async function listDocumentHistoryHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const params = validateHistoryQuery(req.query as Record<string, unknown>);
    const result = await listDocumentHistory(businessId, params);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getDocumentDetailsHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = requireActorBusinessId(req);
    const documentId = assertValidDocumentId(req.params.id);
    const expectedType = parseOptionalTypeQuery(req.query.type);
    const result = await getDocumentDetailWithActions(businessId, documentId, expectedType);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export function createPreviewHistoricalDocumentHandler(deps?: IssuanceDependencies) {
  const isSandbox = deps?.sandboxMode === true || deps?.issuanceControl?.sandboxMode === true;
  return async function previewHistoricalDocumentHandler(
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) {
    try {
      const businessId = requireActorBusinessId(req);
      const documentId = assertValidDocumentId(req.params.id);
      const expectedType = parseOptionalTypeQuery(req.query.type);
      const rendered = await renderHistoricalDocumentPdf({
        businessId,
        documentId,
        expectedType,
        sandboxMode: isSandbox,
      });

      const safeFileName = buildSafeDocumentFilename({
        type: rendered.type,
        status: 'issued',
        documentNumber: rendered.documentNumber,
        isSandbox,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Disposition', `inline; filename="${safeFileName}"`);
      res.setHeader('X-BillMitra-Filename', safeFileName);
      res.setHeader('X-BillMitra-Historical-Render', '1');
      res.setHeader('X-BillMitra-Document-Type', rendered.type);
      res.setHeader('X-BillMitra-Template-Version', rendered.templateVersion);
      if (isSandbox) {
        res.setHeader('X-BillMitra-Sandbox', '1');
      }
      return res.status(200).send(rendered.buffer);
    } catch (err) {
      return next(err);
    }
  };
}

export const previewHistoricalDocumentHandler = createPreviewHistoricalDocumentHandler();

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
