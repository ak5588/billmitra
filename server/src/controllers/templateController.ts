import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/authMiddleware';
import { HttpError } from '../utils/httpError';
import {
  getRendererSchemaMetadata,
  listRegisteredRenderers,
} from '../domain/rendering/registry/rendererRegistry';
import {
  SYNTHETIC_FIXTURE_KEYS,
  type SyntheticFixtureKey,
} from '../domain/rendering/fixtures/syntheticDocumentFixtures';
import {
  createTemplateDraft,
  duplicateTemplateVersion,
  getTemplateById,
  listTemplates,
  publishTemplateVersion,
  retireTemplateVersion,
  updateTemplateDraft,
  validateTemplateConfigPayload,
} from '../services/templateService';
import { renderSyntheticPreviewPdf } from '../services/documentRenderingService';
import { assignTemplateToBusiness } from '../services/templateAssignmentService';
import { validateDeclarativeTemplateConfig } from '../domain/rendering/schema/templateConfigSchema';
import type { DocumentType } from '../types/document';
import type { TemplateStatus } from '../models/Template';

const VALID_DOC_TYPES = new Set<DocumentType>(['invoice', 'quotation', 'challan']);
const VALID_STATUSES = new Set<TemplateStatus>(['draft', 'published', 'retired']);
const VALID_FIXTURES = new Set<SyntheticFixtureKey>(SYNTHETIC_FIXTURE_KEYS);

function assertId(raw: string, label = 'template ID'): string {
  if (!mongoose.Types.ObjectId.isValid(raw)) {
    throw new HttpError(400, `Invalid ${label}.`, 'INVALID_ID');
  }
  return raw;
}

function assertExpectedRevision(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    throw new HttpError(400, 'expectedRevision is required and must be a non-negative integer.', 'VALIDATION_ERROR');
  }
  return raw;
}

function parseFixtureKey(raw: unknown, fallbackDocType: DocumentType): SyntheticFixtureKey {
  if (raw === undefined || raw === null || raw === '') {
    if (fallbackDocType === 'quotation') return 'quotation';
    if (fallbackDocType === 'challan') return 'challan';
    return 'gst_exclusive';
  }
  if (typeof raw !== 'string' || !VALID_FIXTURES.has(raw as SyntheticFixtureKey)) {
    throw new HttpError(
      400,
      `Invalid fixtureKey. Allowed: ${SYNTHETIC_FIXTURE_KEYS.join(', ')}.`,
      'VALIDATION_ERROR'
    );
  }
  return raw as SyntheticFixtureKey;
}

export function listRenderersHandler(_req: AuthRequest, res: Response) {
  return res.json({
    renderers: listRegisteredRenderers(),
    fixtures: [...SYNTHETIC_FIXTURE_KEYS],
  });
}

export function getRendererSchemaHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const version = Number(req.params.version);
    if (!Number.isInteger(version) || version < 1) {
      throw new HttpError(400, 'Invalid renderer version.', 'VALIDATION_ERROR');
    }
    const schema = getRendererSchemaMetadata(req.params.key, version);
    if (!schema) {
      throw new HttpError(404, 'Renderer version not found.', 'NOT_FOUND');
    }
    return res.json({ schema });
  } catch (err) {
    return next(err);
  }
}

export async function listTemplatesHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rawPage = Number(req.query.page || '1');
    const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
    const rawLimit = Number(req.query.limit || '20');
    const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 100) : 20;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';

    const rawType = typeof req.query.documentType === 'string' ? req.query.documentType : 'all';
    const documentType: DocumentType | 'all' =
      rawType !== 'all' && VALID_DOC_TYPES.has(rawType as DocumentType)
        ? (rawType as DocumentType)
        : 'all';

    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
    const status: TemplateStatus | 'all' =
      rawStatus !== 'all' && VALID_STATUSES.has(rawStatus as TemplateStatus)
        ? (rawStatus as TemplateStatus)
        : 'all';

    const result = await listTemplates({ page, limit, q, documentType, status });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function validateTemplateHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const result = validateTemplateConfigPayload(req.body?.config);
    return res.status(result.valid ? 200 : 400).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function createTemplateHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const sourceKind =
      req.body?.sourceKind === 'code_renderer' ? 'code_renderer' : 'declarative';
    const result = await createTemplateDraft(req.actor!.userId, {
      name,
      config: req.body?.config,
      sourceKind,
    });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getTemplateHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const id = assertId(req.params.id);
    const template = await getTemplateById(id);
    return res.json({ template });
  } catch (err) {
    return next(err);
  }
}

export async function updateTemplateHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const id = assertId(req.params.id);
    const expectedRevision = assertExpectedRevision(req.body?.expectedRevision);
    const result = await updateTemplateDraft(id, {
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      config: req.body?.config,
      expectedRevision,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function previewTemplateByIdHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    // Reject any attempt to smuggle real business/customer/document IDs into synthetic previews.
    if (req.body?.businessId || req.body?.customerId || req.body?.documentId) {
      throw new HttpError(
        400,
        'Synthetic previews cannot accept real business, customer, or document identifiers.',
        'REAL_DATA_FORBIDDEN_IN_PREVIEW'
      );
    }

    const id = assertId(req.params.id);
    const tpl = await getTemplateById(id);
    const fixtureKey = parseFixtureKey(req.body?.fixtureKey, tpl.documentType);

    const rendered = await renderSyntheticPreviewPdf({
      config: tpl.config,
      fixtureKey,
      templateIdentity: { templateKey: tpl.templateKey, versionNumber: tpl.versionNumber },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${rendered.filename}"`);
    res.setHeader('X-BillMitra-Synthetic-Preview', '1');
    return res.send(rendered.buffer);
  } catch (err) {
    return next(err);
  }
}

export async function previewUnsavedTemplateHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (req.body?.businessId || req.body?.customerId || req.body?.documentId) {
      throw new HttpError(
        400,
        'Synthetic previews cannot accept real business, customer, or document identifiers.',
        'REAL_DATA_FORBIDDEN_IN_PREVIEW'
      );
    }

    const validated = validateDeclarativeTemplateConfig(req.body?.config);
    if (!validated.valid || !validated.config) {
      throw new HttpError(
        400,
        validated.issues[0]?.message || 'Invalid template configuration.',
        'INVALID_TEMPLATE_CONFIG',
        undefined,
        { issues: validated.issues }
      );
    }

    const fixtureKey = parseFixtureKey(req.body?.fixtureKey, validated.config.documentType);
    const rendered = await renderSyntheticPreviewPdf({
      config: validated.config,
      fixtureKey,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${rendered.filename}"`);
    res.setHeader('X-BillMitra-Synthetic-Preview', '1');
    return res.send(rendered.buffer);
  } catch (err) {
    return next(err);
  }
}

export async function publishTemplateHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const id = assertId(req.params.id);
    const expectedRevision = assertExpectedRevision(req.body?.expectedRevision);
    const result = await publishTemplateVersion(req.actor!.userId, id, expectedRevision);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function duplicateTemplateHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const id = assertId(req.params.id);
    const result = await duplicateTemplateVersion(req.actor!.userId, id);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function retireTemplateHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const id = assertId(req.params.id);
    const expectedRevision = assertExpectedRevision(req.body?.expectedRevision);
    const result = await retireTemplateVersion(req.actor!.userId, id, expectedRevision);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function assignBusinessTemplateHandler(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const businessId = assertId(req.params.id, 'business ID');
    const docType = req.params.type;
    if (!VALID_DOC_TYPES.has(docType as DocumentType)) {
      throw new HttpError(
        400,
        'Document type must be invoice, quotation, or challan.',
        'VALIDATION_ERROR'
      );
    }
    const expectedRevision = assertExpectedRevision(req.body?.expectedRevision);
    const templateId =
      req.body?.templateId === null || req.body?.templateId === ''
        ? null
        : typeof req.body?.templateId === 'string'
          ? req.body.templateId
          : (() => {
              throw new HttpError(
                400,
                'templateId must be a valid ID string or null.',
                'VALIDATION_ERROR'
              );
            })();

    const result = await assignTemplateToBusiness(
      req.actor!.userId,
      businessId,
      docType as DocumentType,
      { templateId, expectedRevision }
    );
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}
