import crypto from 'crypto';
import sharp, { type Metadata } from 'sharp';
import { HttpError } from './httpError';
import type { AllowedAssetMime, AssetKind } from '../types/business';

export const IMAGE_LIMITS = {
  // Max decoded upload size accepted from client JSON base64 payload (2 MiB)
  MAX_UPLOAD_BYTES: 2 * 1024 * 1024,
  // Max normalized compressed binary stored in MongoDB (512 KiB)
  MAX_STORED_BYTES: 512 * 1024,
  // Longest side cap to avoid bloated branding images while remaining crisp at 300 DPI A4
  MAX_DIMENSION: 1600,
  // Guard against decompression bombs (16 megapixels)
  MAX_INPUT_PIXELS: 16_000_000,
} as const;

const ALLOWED_INPUT_FORMATS = new Set(['png', 'jpeg', 'webp']);

const DATA_URL_REGEX = /^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/;

export interface ProcessedImageResult {
  buffer: Buffer;
  mimeType: AllowedAssetMime;
  byteLength: number;
  width: number;
  height: number;
  contentHash: string;
}

export function decodeBase64ImageInput(dataUrl: unknown): Buffer {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    throw new HttpError(400, 'Image data is required.', 'INVALID_IMAGE');
  }

  const trimmed = dataUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    throw new HttpError(400, 'Remote image URLs are not allowed.', 'INVALID_IMAGE');
  }

  const match = DATA_URL_REGEX.exec(trimmed);
  if (!match) {
    throw new HttpError(
      400,
      'Image must be a base64 data URL (PNG, JPEG, or WebP).',
      'INVALID_IMAGE'
    );
  }

  const declaredMime = match[1].toLowerCase();
  if (
    declaredMime !== 'image/png' &&
    declaredMime !== 'image/jpeg' &&
    declaredMime !== 'image/jpg' &&
    declaredMime !== 'image/webp'
  ) {
    throw new HttpError(
      400,
      'Unsupported image type. Only PNG, JPEG, and WebP images are allowed.',
      'UNSUPPORTED_IMAGE_TYPE'
    );
  }

  const base64Body = match[2].replace(/\s+/g, '');
  if (!base64Body) {
    throw new HttpError(400, 'Image payload is empty.', 'INVALID_IMAGE');
  }

  // Rough pre-decode size guard to avoid allocating huge buffers
  const estimatedBytes = Math.ceil((base64Body.length * 3) / 4);
  if (estimatedBytes > IMAGE_LIMITS.MAX_UPLOAD_BYTES + 1024) {
    throw new HttpError(
      413,
      `Image exceeds maximum upload size of ${IMAGE_LIMITS.MAX_UPLOAD_BYTES / (1024 * 1024)} MiB.`,
      'IMAGE_TOO_LARGE'
    );
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0) {
    throw new HttpError(400, 'Image payload could not be decoded.', 'INVALID_IMAGE');
  }
  if (buffer.length > IMAGE_LIMITS.MAX_UPLOAD_BYTES) {
    throw new HttpError(
      413,
      `Image exceeds maximum upload size of ${IMAGE_LIMITS.MAX_UPLOAD_BYTES / (1024 * 1024)} MiB.`,
      'IMAGE_TOO_LARGE'
    );
  }

  return buffer;
}

/**
 * Validates actual image content via sharp, strips metadata, resizes within safe bounds,
 * preserves transparency and QR sharpness, and enforces the stored byte limit.
 */
export async function processBrandingImage(
  rawBuffer: Buffer,
  kind: AssetKind
): Promise<ProcessedImageResult> {
  let metadata: Metadata;
  try {
    metadata = await sharp(rawBuffer, {
      limitInputPixels: IMAGE_LIMITS.MAX_INPUT_PIXELS,
      failOn: 'error',
    }).metadata();
  } catch {
    throw new HttpError(
      400,
      'Invalid or corrupted image file. Only PNG, JPEG, and WebP are accepted.',
      'INVALID_IMAGE'
    );
  }

  const detectedFormat = metadata.format?.toLowerCase() || '';
  if (!ALLOWED_INPUT_FORMATS.has(detectedFormat)) {
    throw new HttpError(
      400,
      'Unsupported image format detected. Only PNG, JPEG, and WebP images are allowed.',
      'UNSUPPORTED_IMAGE_TYPE'
    );
  }

  const width = metadata.width || 0;
  const height = metadata.height || 0;
  if (width <= 0 || height <= 0) {
    throw new HttpError(400, 'Image has invalid dimensions.', 'INVALID_IMAGE');
  }
  if (width * height > IMAGE_LIMITS.MAX_INPUT_PIXELS) {
    throw new HttpError(
      413,
      'Image resolution exceeds maximum allowed pixel count.',
      'IMAGE_TOO_LARGE'
    );
  }

  // Re-encode via sharp (auto-rotates from EXIF then strips all EXIF/XMP/IPTC metadata).
  const hasAlpha = Boolean(metadata.hasAlpha);
  const preserveSharpEdges = kind === 'payment_qr' || kind === 'signature' || kind === 'stamp';

  const buildPipeline = (maxDim: number) =>
    sharp(rawBuffer, {
      limitInputPixels: IMAGE_LIMITS.MAX_INPUT_PIXELS,
      failOn: 'error',
    })
      .rotate()
      .resize({
        width: maxDim,
        height: maxDim,
        fit: 'inside',
        withoutEnlargement: true,
      });

  let outputBuffer: Buffer;
  let outputMime: AllowedAssetMime;

  if (preserveSharpEdges || hasAlpha || detectedFormat === 'png') {
    outputBuffer = await buildPipeline(IMAGE_LIMITS.MAX_DIMENSION)
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer();
    outputMime = 'image/png';

    // If PNG is still over 512 KiB, retry as lossless/high-quality WebP (keeps transparency & QR edges).
    if (outputBuffer.length > IMAGE_LIMITS.MAX_STORED_BYTES) {
      outputBuffer = await buildPipeline(IMAGE_LIMITS.MAX_DIMENSION)
        .webp({ quality: 92, lossless: kind === 'payment_qr' })
        .toBuffer();
      outputMime = 'image/webp';
    }
    if (outputBuffer.length > IMAGE_LIMITS.MAX_STORED_BYTES) {
      outputBuffer = await buildPipeline(1024)
        .webp({ quality: 84 })
        .toBuffer();
      outputMime = 'image/webp';
    }
  } else if (detectedFormat === 'webp') {
    outputBuffer = await buildPipeline(IMAGE_LIMITS.MAX_DIMENSION)
      .webp({ quality: 85 })
      .toBuffer();
    outputMime = 'image/webp';

    if (outputBuffer.length > IMAGE_LIMITS.MAX_STORED_BYTES) {
      outputBuffer = await buildPipeline(1024)
        .webp({ quality: 75 })
        .toBuffer();
    }
  } else {
    outputBuffer = await buildPipeline(IMAGE_LIMITS.MAX_DIMENSION)
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer();
    outputMime = 'image/jpeg';

    if (outputBuffer.length > IMAGE_LIMITS.MAX_STORED_BYTES) {
      outputBuffer = await buildPipeline(1024)
        .jpeg({ quality: 75, mozjpeg: true })
        .toBuffer();
    }
  }

  if (outputBuffer.length > IMAGE_LIMITS.MAX_STORED_BYTES) {
    throw new HttpError(
      413,
      `Normalized image exceeds maximum stored size of ${IMAGE_LIMITS.MAX_STORED_BYTES / 1024} KiB.`,
      'IMAGE_TOO_LARGE'
    );
  }

  const outMeta = await sharp(outputBuffer).metadata();
  const contentHash = crypto.createHash('sha256').update(outputBuffer).digest('hex');

  return {
    buffer: outputBuffer,
    mimeType: outputMime,
    byteLength: outputBuffer.length,
    width: outMeta.width || width,
    height: outMeta.height || height,
    contentHash,
  };
}
