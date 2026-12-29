import mongoose, { Types } from 'mongoose';
import { Template, type ITemplate, type TemplateSourceKind, type TemplateStatus } from '../models/Template';
import { HttpError } from '../utils/httpError';
import { recordActivity } from './activityService';
import {
  computeTemplateConfigHash,
  validateDeclarativeTemplateConfig,
  type DeclarativeTemplateConfig,
} from '../domain/rendering/schema/templateConfigSchema';
import { findRenderer } from '../domain/rendering/registry/rendererRegistry';
import { renderSyntheticPreviewPdf } from './documentRenderingService';
import type { SyntheticFixtureKey } from '../domain/rendering/fixtures/syntheticDocumentFixtures';
import type { DocumentType } from '../types/document';

let lastIndexedDbName: string | null = null;

export async function ensureTemplateIndexes(): Promise<void> {
  const currentDb = mongoose.connection.db?.databaseName || null;
  if (!currentDb || lastIndexedDbName === currentDb) return;
  await Template.createIndexes();
  lastIndexedDbName = currentDb;
}

export function serializeTemplate(doc: ITemplate & { _id: Types.ObjectId }) {
  return {
    id: doc._id.toString(),
    templateKey: doc.templateKey,
    versionNumber: doc.versionNumber,
    name: doc.name,
    documentType: doc.documentType,
    sourceKind: doc.sourceKind,
    rendererKey: doc.rendererKey,
    rendererVersion: doc.rendererVersion,
    schemaVersion: doc.schemaVersion,
    config: doc.config,
    configHash: doc.configHash,
    status: doc.status,
    revision: doc.revision,
    createdBy: doc.createdBy?.toString() || null,
    publishedBy: doc.publishedBy?.toString() || null,
    publishedAt: doc.publishedAt ? new Date(doc.publishedAt).toISOString() : null,
    retiredBy: doc.retiredBy?.toString() || null,
    retiredAt: doc.retiredAt ? new Date(doc.retiredAt).toISOString() : null,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : '',
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : '',
  };
}

function defaultFixtureForType(documentType: DocumentType): SyntheticFixtureKey {
  if (documentType === 'quotation') return 'quotation';
  if (documentType === 'challan') return 'challan';
  return 'gst_exclusive';
}

function validateAndCheckRenderer(rawConfig: unknown): DeclarativeTemplateConfig {
  const res = validateDeclarativeTemplateConfig(rawConfig);
  if (!res.valid || !res.config) {
    throw new HttpError(
      400,
      res.issues[0]?.message || 'Invalid template configuration.',
      'INVALID_TEMPLATE_CONFIG',
      undefined,
      { issues: res.issues }
    );
  }
  const renderer = findRenderer(res.config.rendererKey, res.config.rendererVersion);
  if (!renderer) {
    throw new HttpError(
      400,
      `Renderer "${res.config.rendererKey}" v${res.config.rendererVersion} is not registered.`,
      'RENDERER_NOT_FOUND'
    );
  }
  if (!renderer.supportedDocumentTypes.includes(res.config.documentType)) {
    throw new HttpError(
      400,
      `Renderer "${renderer.rendererKey}" does not support "${res.config.documentType}" templates.`,
      'UNSUPPORTED_DOCUMENT_TYPE'
    );
  }
  return res.config;
}

async function allocateNextVersionNumber(
  templateKey: string,
  expectedDocType: DocumentType
): Promise<number> {
  const latest = await Template.findOne({ templateKey })
    .sort({ versionNumber: -1 })
    .select('versionNumber documentType')
    .lean();
  if (!latest) return 1;
  if (latest.documentType !== expectedDocType) {
    throw new HttpError(
      409,
      `Template family "${templateKey}" is already registered as "${latest.documentType}" and cannot become "${expectedDocType}".`,
      'TEMPLATE_TYPE_MISMATCH'
    );
  }
  return latest.versionNumber + 1;
}

export async function listTemplates(params: {
  page: number;
  limit: number;
  q?: string;
  documentType?: DocumentType | 'all';
  status?: TemplateStatus | 'all';
}) {
  await ensureTemplateIndexes();
  const filter: Record<string, unknown> = {};
  if (params.documentType && params.documentType !== 'all') {
    filter.documentType = params.documentType;
  }
  if (params.status && params.status !== 'all') {
    filter.status = params.status;
  }
  if (params.q && params.q.trim()) {
    const escaped = params.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { templateKey: { $regex: `^${escaped.toLowerCase()}` } },
      { name: { $regex: escaped, $options: 'i' } },
    ];
  }

  const skip = (params.page - 1) * params.limit;
  const [docs, total] = await Promise.all([
    Template.find(filter)
      .sort({ templateKey: 1, versionNumber: -1 })
      .skip(skip)
      .limit(params.limit)
      .lean(),
    Template.countDocuments(filter),
  ]);

  return {
    items: docs.map((d) => serializeTemplate(d as ITemplate & { _id: Types.ObjectId })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getTemplateById(id: string) {
  const doc = await Template.findById(id).lean();
  if (!doc) {
    throw new HttpError(404, 'Template not found.', 'NOT_FOUND');
  }
  return serializeTemplate(doc as ITemplate & { _id: Types.ObjectId });
}

export function validateTemplateConfigPayload(rawConfig: unknown) {
  const result = validateDeclarativeTemplateConfig(rawConfig);
  if (!result.valid || !result.config) {
    return { valid: false, issues: result.issues };
  }
  const renderer = findRenderer(result.config.rendererKey, result.config.rendererVersion);
  if (!renderer) {
    return {
      valid: false,
      issues: [
        {
          path: 'rendererKey',
          message: `Renderer "${result.config.rendererKey}" v${result.config.rendererVersion} is not registered.`,
        },
      ],
    };
  }
  if (!renderer.supportedDocumentTypes.includes(result.config.documentType)) {
    return {
      valid: false,
      issues: [
        {
          path: 'documentType',
          message: `Renderer "${renderer.rendererKey}" does not support "${result.config.documentType}".`,
        },
      ],
    };
  }
  return {
    valid: true,
    issues: [],
    config: result.config,
    configHash: computeTemplateConfigHash(result.config),
    renderer: {
      rendererKey: renderer.rendererKey,
      rendererVersion: renderer.rendererVersion,
      sourceKind: renderer.sourceKind,
      displayName: renderer.displayName,
    },
  };
}

export async function createTemplateDraft(
  actorUserId: string,
  input: {
    name: string;
    config: unknown;
    sourceKind?: TemplateSourceKind;
  }
) {
  await ensureTemplateIndexes();
  const name = input.name.trim();
  if (!name || name.length > 120) {
    throw new HttpError(400, 'Template name must be 1–120 characters.', 'VALIDATION_ERROR');
  }

  const normalized = validateAndCheckRenderer(input.config);
  const renderer = findRenderer(normalized.rendererKey, normalized.rendererVersion)!;
  const sourceKind: TemplateSourceKind =
    input.sourceKind === 'code_renderer' || renderer.sourceKind === 'code_renderer'
      ? 'code_renderer'
      : 'declarative';
  const configHash = computeTemplateConfigHash(normalized);

  // Bounded retry loop using DB unique index (templateKey + versionNumber) — never count()+1!
  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    const versionNumber = await allocateNextVersionNumber(
      normalized.templateKey,
      normalized.documentType
    );
    try {
      const created = await Template.create({
        templateKey: normalized.templateKey,
        versionNumber,
        name,
        documentType: normalized.documentType,
        sourceKind,
        rendererKey: normalized.rendererKey,
        rendererVersion: normalized.rendererVersion,
        schemaVersion: normalized.schemaVersion,
        config: normalized,
        configHash,
        status: 'draft',
        revision: 0,
        createdBy: new Types.ObjectId(actorUserId),
      });

      const audit = await recordActivity({
        actorUserId,
        scope: 'platform',
        affectedBusinessId: null,
        action: 'template_created',
        targetId: created._id.toString(),
        metadata: {
          templateId: created._id.toString(),
          templateKey: normalized.templateKey,
          versionNumber,
          documentType: normalized.documentType,
          sourceKind,
        },
      });

      return {
        template: serializeTemplate(created.toObject() as ITemplate & { _id: Types.ObjectId }),
        auditRecorded: audit.recorded,
      };
    } catch (err: any) {
      if (err?.code === 11000) {
        lastErr = err;
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new HttpError(409, 'Version conflict while creating template draft.', 'CONFLICT');
}

export async function updateTemplateDraft(
  id: string,
  input: {
    name?: string;
    config?: unknown;
    expectedRevision: number;
  }
) {
  await ensureTemplateIndexes();
  const existing = await Template.findById(id).lean();
  if (!existing) {
    throw new HttpError(404, 'Template not found.', 'NOT_FOUND');
  }
  if (existing.documentType !== 'invoice') {
    throw new HttpError(
      403,
      `Quotation and delivery challan templates are preview-only in Phase 6 and cannot be published until Phase 8 approval.`,
      'PREVIEW_ONLY_DOCUMENT_TYPE'
    );
  }
  if (existing.status !== 'draft') {
    throw new HttpError(
      409,
      'Published or retired template versions are immutable. Duplicate to create a new draft version.',
      'TEMPLATE_IMMUTABLE'
    );
  }
  if (existing.revision !== input.expectedRevision) {
    throw new HttpError(
      409,
      'This template draft was modified by another request. Reload before saving.',
      'REVISION_CONFLICT'
    );
  }

  const setFields: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const cleanName = input.name.trim();
    if (!cleanName || cleanName.length > 120) {
      throw new HttpError(400, 'Template name must be 1–120 characters.', 'VALIDATION_ERROR');
    }
    setFields.name = cleanName;
  }
  if (input.config !== undefined) {
    const normalized = validateAndCheckRenderer(input.config);
    if (normalized.templateKey !== existing.templateKey) {
      throw new HttpError(
        400,
        'Cannot change templateKey of an existing draft. Import as a new template instead.',
        'VALIDATION_ERROR'
      );
    }
    if (normalized.documentType !== existing.documentType) {
      throw new HttpError(
        400,
        'Cannot change documentType of an existing template family.',
        'VALIDATION_ERROR'
      );
    }
    setFields.rendererKey = normalized.rendererKey;
    setFields.rendererVersion = normalized.rendererVersion;
    setFields.schemaVersion = normalized.schemaVersion;
    setFields.config = normalized;
    setFields.configHash = computeTemplateConfigHash(normalized);
  }

  const updated = await Template.findOneAndUpdate(
    { _id: existing._id, status: 'draft', revision: input.expectedRevision },
    { $set: setFields, $inc: { revision: 1 } },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new HttpError(
      409,
      'Template draft is no longer editable or was modified concurrently.',
      'REVISION_CONFLICT'
    );
  }

  return {
    template: serializeTemplate(updated as ITemplate & { _id: Types.ObjectId }),
  };
}

export async function publishTemplateVersion(
  actorUserId: string,
  id: string,
  expectedRevision: number
) {
  await ensureTemplateIndexes();
  const existing = await Template.findById(id).lean();
  if (!existing) {
    throw new HttpError(404, 'Template not found.', 'NOT_FOUND');
  }
  if (existing.documentType !== 'invoice') {
    throw new HttpError(
      403,
      `Quotation and delivery challan templates are preview-only in Phase 6 and cannot be published until Phase 8 approval.`,
      'PREVIEW_ONLY_DOCUMENT_TYPE'
    );
  }
  if (existing.status !== 'draft') {
    throw new HttpError(
      409,
      `Only draft templates can be published (current status: ${existing.status}).`,
      'INVALID_LIFECYCLE_STATE'
    );
  }
  if (existing.revision !== expectedRevision) {
    throw new HttpError(409, 'Template revision conflict. Reload before publishing.', 'REVISION_CONFLICT');
  }

  // Re-validate full configuration & run synthetic render preflight before locking immutable!
  const normalized = validateAndCheckRenderer(existing.config);
  const configHash = computeTemplateConfigHash(normalized);

  if (normalized.documentType === 'invoice') {
    await renderSyntheticPreviewPdf({
      config: normalized,
      fixtureKey: 'gst_exclusive',
      templateIdentity: { templateKey: existing.templateKey, versionNumber: existing.versionNumber },
    });
    await renderSyntheticPreviewPdf({
      config: normalized,
      fixtureKey: 'non_gst',
      templateIdentity: { templateKey: existing.templateKey, versionNumber: existing.versionNumber },
    });
  } else {
    await renderSyntheticPreviewPdf({
      config: normalized,
      fixtureKey: defaultFixtureForType(normalized.documentType),
      templateIdentity: { templateKey: existing.templateKey, versionNumber: existing.versionNumber },
    });
  }

  const publishedAt = new Date();
  const updated = await Template.findOneAndUpdate(
    { _id: existing._id, status: 'draft', revision: expectedRevision },
    {
      $set: {
        status: 'published',
        config: normalized,
        configHash,
        publishedBy: new Types.ObjectId(actorUserId),
        publishedAt,
      },
      $inc: { revision: 1 },
    },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new HttpError(
      409,
      'Template could not be published due to concurrent modification.',
      'REVISION_CONFLICT'
    );
  }

  const audit = await recordActivity({
    actorUserId,
    scope: 'platform',
    affectedBusinessId: null,
    action: 'template_published',
    targetId: updated._id.toString(),
    metadata: {
      templateId: updated._id.toString(),
      templateKey: updated.templateKey,
      versionNumber: updated.versionNumber,
      documentType: updated.documentType,
      configHash,
    },
  });

  return {
    template: serializeTemplate(updated as ITemplate & { _id: Types.ObjectId }),
    auditRecorded: audit.recorded,
  };
}

export async function duplicateTemplateVersion(actorUserId: string, sourceId: string) {
  await ensureTemplateIndexes();
  const source = await Template.findById(sourceId).lean();
  if (!source) {
    throw new HttpError(404, 'Source template not found.', 'NOT_FOUND');
  }

  return createTemplateDraft(actorUserId, {
    name: `${source.name}`,
    config: source.config,
    sourceKind: source.sourceKind,
  });
}

export async function retireTemplateVersion(
  actorUserId: string,
  id: string,
  expectedRevision: number
) {
  await ensureTemplateIndexes();
  const existing = await Template.findById(id).lean();
  if (!existing) {
    throw new HttpError(404, 'Template not found.', 'NOT_FOUND');
  }
  if (existing.status !== 'published') {
    throw new HttpError(
      409,
      `Only published templates can be retired (current status: ${existing.status}).`,
      'INVALID_LIFECYCLE_STATE'
    );
  }
  if (existing.revision !== expectedRevision) {
    throw new HttpError(409, 'Template revision conflict. Reload before retiring.', 'REVISION_CONFLICT');
  }

  const updated = await Template.findOneAndUpdate(
    { _id: existing._id, status: 'published', revision: expectedRevision },
    {
      $set: {
        status: 'retired',
        retiredBy: new Types.ObjectId(actorUserId),
        retiredAt: new Date(),
      },
      $inc: { revision: 1 },
    },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new HttpError(
      409,
      'Template could not be retired due to concurrent modification.',
      'REVISION_CONFLICT'
    );
  }

  const audit = await recordActivity({
    actorUserId,
    scope: 'platform',
    affectedBusinessId: null,
    action: 'template_retired',
    targetId: updated._id.toString(),
    metadata: {
      templateId: updated._id.toString(),
      templateKey: updated.templateKey,
      versionNumber: updated.versionNumber,
      documentType: updated.documentType,
    },
  });

  return {
    template: serializeTemplate(updated as ITemplate & { _id: Types.ObjectId }),
    auditRecorded: audit.recorded,
  };
}
