import { Types } from 'mongoose';
import sharp from 'sharp';
import { Asset } from '../models/Asset';
import { HttpError } from '../utils/httpError';
import type { DocumentBrandingRefs } from '../types/document';
import type { AssetKind } from '../types/business';
import type {
  RenderBrandingImages,
  RenderDocumentDTO,
} from '../domain/rendering/dto/renderDocumentDto';
import type { DeclarativeTemplateConfig } from '../domain/rendering/schema/templateConfigSchema';
import { findRenderer } from '../domain/rendering/registry/rendererRegistry';
import { renderDocDefinitionToPdfBuffer } from '../domain/rendering/engine/pdfRendererAdapter';
import {
  A4_WIDTH_PT,
  computeTableColumnWidths,
  detectUnsupportedFontScripts,
} from '../domain/rendering/shared/layoutSafety';
import {
  buildSyntheticRenderFixture,
  type SyntheticFixtureKey,
} from '../domain/rendering/fixtures/syntheticDocumentFixtures';

async function loadTenantAssetDataUrl(
  businessId: string,
  assetId: string | null,
  expectedKind: AssetKind
): Promise<string | null> {
  if (!assetId || !Types.ObjectId.isValid(assetId) || !Types.ObjectId.isValid(businessId)) {
    return null;
  }
  const asset = await Asset.findOne({
    _id: new Types.ObjectId(assetId),
    businessId: new Types.ObjectId(businessId),
    kind: expectedKind,
  })
    .select('mimeType data')
    .lean();
  if (!asset || !asset.data) return null;

  // Mongoose .lean() returns MongoDB BSON Binary objects; unwrap cleanly to Node Buffer.
  const rawBuf = Buffer.isBuffer(asset.data)
    ? asset.data
    : Buffer.from((asset.data as unknown as { buffer?: Uint8Array }).buffer ?? asset.data);

  // pdfmake embeds PNG/JPEG natively; transcode immutable WebP assets in memory via sharp.
  if (asset.mimeType === 'image/webp') {
    const pngBuf = await sharp(rawBuf).png().toBuffer();
    return `data:image/png;base64,${pngBuf.toString('base64')}`;
  }
  return `data:${asset.mimeType};base64,${rawBuf.toString('base64')}`;
}

/**
 * Resolves captured historical branding assets strictly from the document's frozen
 * brandingAssetIds (scoped to businessId). Never reads current Business.branding!
 * Internal server helper only — not exposed as an HTTP route.
 */
export async function resolveSnapshotBrandingImages(
  businessId: string,
  refs: DocumentBrandingRefs
): Promise<RenderBrandingImages> {
  const [logoDataUrl, signatureDataUrl, stampDataUrl, paymentQrDataUrl] = await Promise.all([
    loadTenantAssetDataUrl(businessId, refs.logoAssetId, 'logo'),
    loadTenantAssetDataUrl(businessId, refs.signatureAssetId, 'signature'),
    loadTenantAssetDataUrl(businessId, refs.stampAssetId, 'stamp'),
    loadTenantAssetDataUrl(businessId, refs.paymentQrAssetId, 'payment_qr'),
  ]);
  return { logoDataUrl, signatureDataUrl, stampDataUrl, paymentQrDataUrl };
}

function assertDtoScriptsSupported(dto: RenderDocumentDTO): void {
  const fields: Array<[string, string]> = [
    ['issuer.companyName', dto.issuer.companyName],
    ['issuer.tradeName', dto.issuer.tradeName],
    ['issuer.address', dto.issuer.addressLines.join(' ')],
    ['recipient.name', dto.recipient.name],
    ['recipient.contactPerson', dto.recipient.contactPerson],
    ['recipient.billingAddress', dto.recipient.billingAddressLines.join(' ')],
    ['recipient.shippingAddress', dto.recipient.shippingAddressLines.join(' ')],
    ['terms', dto.terms],
    ['notes', dto.notes],
    ...dto.lines.map((l): [string, string] => [`lines[${l.index - 1}]`, `${l.name} ${l.description} ${l.unit}`]),
  ];
  for (const [label, value] of fields) {
    const script = detectUnsupportedFontScripts(value);
    if (script) {
      throw new HttpError(
        422,
        `Document field "${label}" contains unsupported script (${script}). Bundled Roboto font covers English/Latin and ₹ only; Hindi/Gujarati localization is deferred.`,
        'UNSUPPORTED_FONT_SCRIPT'
      );
    }
  }
}

/**
 * Renders an authorized RenderDocumentDTO against an exact resolved renderer & config.
 * Never persists PDF bytes, never allocates numbers, never recalculates financials.
 */
export async function renderDocumentPdf(params: {
  dto: RenderDocumentDTO;
  config: DeclarativeTemplateConfig;
}): Promise<{ buffer: Buffer; pageCount: number; byteLength: number }> {
  const { dto, config } = params;
  const renderer = findRenderer(config.rendererKey, config.rendererVersion);
  if (!renderer) {
    throw new HttpError(
      409,
      `Renderer "${config.rendererKey}" v${config.rendererVersion} is not registered or no longer available.`,
      'RENDERER_NOT_FOUND'
    );
  }
  if (!renderer.supportedDocumentTypes.includes(dto.documentType)) {
    throw new HttpError(
      400,
      `Renderer "${renderer.rendererKey}" does not support document type "${dto.documentType}".`,
      'UNSUPPORTED_DOCUMENT_TYPE'
    );
  }
  if (dto.isSandboxTest && !renderer.supportsSandboxWatermark) {
    throw new HttpError(
      409,
      `Renderer "${renderer.rendererKey}" does not guarantee sandbox test markings and is blocked in sandbox mode.`,
      'SANDBOX_WATERMARK_UNSUPPORTED'
    );
  }

  assertDtoScriptsSupported(dto);
  const printableWidthPt = A4_WIDTH_PT - config.page.marginsPt.left - config.page.marginsPt.right;
  const layoutCheck = computeTableColumnWidths(config.columns, printableWidthPt);
  if (!layoutCheck.fits) {
    throw new HttpError(
      400,
      `Template columns (${Math.ceil(layoutCheck.minRequiredPt)}pt min) exceed available A4 printable width (${Math.floor(printableWidthPt)}pt).`,
      'INVALID_TEMPLATE_LAYOUT'
    );
  }

  const docDefinition = renderer.buildDocDefinition(dto, config);
  return renderDocDefinitionToPdfBuffer(docDefinition);
}

/**
 * Renders a synthetic preview PDF using ONLY bundled/generated synthetic fixtures.
 * Never reads client documents, customer records, item rates, or tenant assets.
 */
export async function renderSyntheticPreviewPdf(params: {
  config: DeclarativeTemplateConfig;
  fixtureKey: SyntheticFixtureKey;
  templateIdentity?: {
    templateKey: string;
    versionNumber: number;
  };
}): Promise<{ buffer: Buffer; pageCount: number; byteLength: number; filename: string }> {
  const { config, fixtureKey, templateIdentity } = params;
  const renderer = findRenderer(config.rendererKey, config.rendererVersion);
  if (!renderer) {
    throw new HttpError(
      400,
      `Renderer "${config.rendererKey}" v${config.rendererVersion} is not registered.`,
      'RENDERER_NOT_FOUND'
    );
  }

  const dto = buildSyntheticRenderFixture(fixtureKey, {
    templateKey: templateIdentity?.templateKey || config.templateKey,
    versionNumber: templateIdentity?.versionNumber ?? 0,
    rendererKey: config.rendererKey,
    rendererVersion: config.rendererVersion,
  });

  if (dto.documentType !== config.documentType) {
    throw new HttpError(
      400,
      `Fixture "${fixtureKey}" (${dto.documentType}) does not match template documentType "${config.documentType}".`,
      'FIXTURE_TYPE_MISMATCH'
    );
  }

  const docDefinition = renderer.buildDocDefinition(dto, config);
  const rendered = await renderDocDefinitionToPdfBuffer(docDefinition);
  const safeKey = config.templateKey.replace(/[^a-z0-9-]/g, '');
  const filename = `preview-${safeKey}-${fixtureKey}.pdf`;
  return { ...rendered, filename };
}
