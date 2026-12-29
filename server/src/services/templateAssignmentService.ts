import { Types } from 'mongoose';
import { Business } from '../models/Business';
import { Template, type ITemplate } from '../models/Template';
import { HttpError } from '../utils/httpError';
import { recordActivity } from './activityService';
import { findRenderer } from '../domain/rendering/registry/rendererRegistry';
import { serializeTemplate } from './templateService';
import type { DocumentType, TemplateAssignmentResolution } from '../types/document';

export async function assignTemplateToBusiness(
  actorUserId: string,
  businessId: string,
  documentType: DocumentType,
  input: {
    templateId: string | null;
    expectedRevision: number;
  }
) {
  const bId = new Types.ObjectId(businessId);
  const business = await Business.findById(bId).select('revision assignedTemplates').lean();
  if (!business) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }
  if (business.revision !== input.expectedRevision) {
    throw new HttpError(
      409,
      'Business record was modified concurrently. Reload before assigning template.',
      'REVISION_CONFLICT'
    );
  }

  const fieldPath = `assignedTemplates.${documentType}`;

  if (input.templateId === null) {
    const updated = await Business.findOneAndUpdate(
      { _id: bId, revision: input.expectedRevision },
      { $set: { [fieldPath]: null }, $inc: { revision: 1 } },
      { new: true }
    )
      .select('revision assignedTemplates')
      .lean();

    if (!updated) {
      throw new HttpError(409, 'Business revision conflict. Reload and try again.', 'REVISION_CONFLICT');
    }

    const audit = await recordActivity({
      actorUserId,
      scope: 'business',
      affectedBusinessId: businessId,
      action: 'template_assignment_cleared',
      targetId: businessId,
      metadata: { documentType },
    });

    return {
      assignedTemplates: {
        invoice: updated.assignedTemplates?.invoice?.toString() || null,
        quotation: updated.assignedTemplates?.quotation?.toString() || null,
        challan: updated.assignedTemplates?.challan?.toString() || null,
      },
      revision: updated.revision,
      auditRecorded: audit.recorded,
    };
  }

  if (documentType !== 'invoice') {
    throw new HttpError(
      403,
      `Quotation and delivery challan templates are preview-only in Phase 6 and cannot be assigned until Phase 8 approval.`,
      'PREVIEW_ONLY_DOCUMENT_TYPE'
    );
  }

  if (!Types.ObjectId.isValid(input.templateId)) {
    throw new HttpError(400, 'Invalid templateId.', 'INVALID_ID');
  }

  const tpl = await Template.findById(input.templateId).lean();
  if (!tpl) {
    throw new HttpError(404, 'Template version not found.', 'TEMPLATE_NOT_FOUND');
  }
  if (tpl.documentType !== documentType) {
    throw new HttpError(
      400,
      `Template "${tpl.name}" is for "${tpl.documentType}", not "${documentType}".`,
      'TEMPLATE_TYPE_MISMATCH'
    );
  }
  if (tpl.status === 'draft') {
    throw new HttpError(
      409,
      'Draft templates cannot be assigned to a business. Publish the version first.',
      'TEMPLATE_NOT_PUBLISHED'
    );
  }
  if (tpl.status === 'retired') {
    throw new HttpError(
      409,
      'Retired template versions cannot receive new business assignments.',
      'TEMPLATE_RETIRED'
    );
  }

  const renderer = findRenderer(tpl.rendererKey, tpl.rendererVersion);
  if (!renderer) {
    throw new HttpError(
      409,
      `Assigned renderer "${tpl.rendererKey}" v${tpl.rendererVersion} is unavailable.`,
      'RENDERER_NOT_FOUND'
    );
  }

  const updated = await Business.findOneAndUpdate(
    { _id: bId, revision: input.expectedRevision },
    {
      $set: { [fieldPath]: tpl._id },
      $inc: { revision: 1 },
    },
    { new: true }
  )
    .select('revision assignedTemplates')
    .lean();

  if (!updated) {
    throw new HttpError(409, 'Business revision conflict. Reload and try again.', 'REVISION_CONFLICT');
  }

  const audit = await recordActivity({
    actorUserId,
    scope: 'business',
    affectedBusinessId: businessId,
    action: 'template_assigned',
    targetId: tpl._id.toString(),
    metadata: {
      templateId: tpl._id.toString(),
      documentType,
      templateKey: tpl.templateKey,
      versionNumber: tpl.versionNumber,
      configHash: tpl.configHash,
    },
  });

  return {
    assignedTemplates: {
      invoice: updated.assignedTemplates?.invoice?.toString() || null,
      quotation: updated.assignedTemplates?.quotation?.toString() || null,
      challan: updated.assignedTemplates?.challan?.toString() || null,
    },
    assignedTemplate: serializeTemplate(tpl as ITemplate & { _id: Types.ObjectId }),
    revision: updated.revision,
    auditRecorded: audit.recorded,
  };
}

/**
 * Resolves an exact assigned template version for future document issuance.
 * Existing assignments to retired versions remain resolvable until replaced!
 * NEVER falls back silently to another version or latest draft.
 */
export async function resolveAssignedTemplateVersion(params: {
  businessId: string;
  documentType: DocumentType;
}): Promise<TemplateAssignmentResolution | null> {
  const biz = await Business.findById(params.businessId)
    .select('assignedTemplates')
    .lean();
  if (!biz) return null;

  const assignedId = biz.assignedTemplates?.[params.documentType];
  if (!assignedId) return null;

  const tpl = await Template.findById(assignedId).lean();
  if (!tpl) return null;
  if (tpl.documentType !== params.documentType) return null;
  if (tpl.status !== 'published' && tpl.status !== 'retired') return null;

  const renderer = findRenderer(tpl.rendererKey, tpl.rendererVersion);
  if (!renderer) {
    throw new HttpError(
      409,
      `Assigned template renderer "${tpl.rendererKey}" v${tpl.rendererVersion} is unavailable.`,
      'RENDERER_NOT_FOUND'
    );
  }

  return {
    templateVersionId: tpl._id.toString(),
    renderConfigVersion: `${tpl.rendererKey}@v${tpl.rendererVersion}`,
  };
}

/**
 * Resolves a historical captured templateVersionId directly (never checks current assignment).
 */
export async function resolveCapturedTemplateVersion(templateVersionId: string) {
  if (!Types.ObjectId.isValid(templateVersionId)) {
    throw new HttpError(400, 'Invalid templateVersionId.', 'INVALID_ID');
  }
  const tpl = await Template.findById(templateVersionId).lean();
  if (!tpl) {
    throw new HttpError(404, 'Captured historical template version not found.', 'TEMPLATE_NOT_FOUND');
  }
  const renderer = findRenderer(tpl.rendererKey, tpl.rendererVersion);
  if (!renderer) {
    throw new HttpError(
      409,
      `Historical renderer "${tpl.rendererKey}" v${tpl.rendererVersion} is not available.`,
      'RENDERER_NOT_FOUND'
    );
  }
  return serializeTemplate(tpl as ITemplate & { _id: Types.ObjectId });
}
