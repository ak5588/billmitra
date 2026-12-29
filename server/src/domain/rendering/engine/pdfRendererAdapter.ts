import fs from 'fs';
import path from 'path';
import { HttpError } from '../../../utils/httpError';

// pdfmake v0.3.x exports a singleton instance with setFonts, setUrlAccessPolicy, setLocalAccessPolicy, createPdf.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfmake = require('pdfmake') as {
  setFonts(fonts: Record<string, { normal: string; bold: string; italics: string; bolditalics: string }>): void;
  setUrlAccessPolicy(policy: (url: string) => boolean): void;
  setLocalAccessPolicy(policy: (localPath: string) => boolean): void;
  createPdf(docDefinition: Record<string, unknown>): { getBuffer(): Promise<Buffer> };
};

export const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MiB ceiling
export const MAX_PDF_PAGES = 50;
const MAX_CONCURRENT_RENDERS = 3;
const MAX_QUEUE_DEPTH = 10;

let initialized = false;
let resolvedFontsDir = '';
let activeRenders = 0;
const waitQueue: Array<() => void> = [];

function resolveFontsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../../assets/fonts'),
    path.resolve(process.cwd(), 'src/assets/fonts'),
    path.resolve(process.cwd(), 'server/src/assets/fonts'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'Roboto-Regular.ttf'))) {
      return dir;
    }
  }
  throw new Error('Bundled local document font directory (Roboto-Regular.ttf) not found.');
}

function ensurePdfMakeInitialized(): void {
  if (initialized) return;
  resolvedFontsDir = resolveFontsDir();
  const normDir = path.resolve(resolvedFontsDir) + path.sep;

  pdfmake.setFonts({
    Roboto: {
      normal: path.join(resolvedFontsDir, 'Roboto-Regular.ttf'),
      bold: path.join(resolvedFontsDir, 'Roboto-Medium.ttf'),
      italics: path.join(resolvedFontsDir, 'Roboto-Italic.ttf'),
      bolditalics: path.join(resolvedFontsDir, 'Roboto-MediumItalic.ttf'),
    },
  });

  // Strict SSRF & LFI lockdown: block ALL remote URLs and ALL local paths outside bundled fonts!
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy((targetPath: string) => {
    try {
      return path.resolve(targetPath).startsWith(normDir);
    } catch {
      return false;
    }
  });

  initialized = true;
}

async function acquireRenderSlot(): Promise<void> {
  if (activeRenders < MAX_CONCURRENT_RENDERS) {
    activeRenders++;
    return;
  }
  if (waitQueue.length >= MAX_QUEUE_DEPTH) {
    throw new HttpError(
      503,
      'PDF rendering capacity is temporarily busy. Please retry in a moment.',
      'RENDER_OVERLOADED'
    );
  }
  await new Promise<void>((resolve) => {
    waitQueue.push(() => {
      activeRenders++;
      resolve();
    });
  });
}

function releaseRenderSlot(): void {
  activeRenders = Math.max(0, activeRenders - 1);
  const next = waitQueue.shift();
  if (next) next();
}

export function countPdfPages(buffer: Buffer): number {
  const latin = buffer.toString('latin1');
  const matches = latin.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 0;
}

export async function renderDocDefinitionToPdfBuffer(
  docDefinition: Record<string, unknown>
): Promise<{ buffer: Buffer; pageCount: number; byteLength: number }> {
  ensurePdfMakeInitialized();
  await acquireRenderSlot();
  try {
    const pdf = pdfmake.createPdf(docDefinition);
    const buffer = await pdf.getBuffer();

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new HttpError(500, 'PDF rendering produced empty output.', 'RENDER_FAILED');
    }
    if (buffer.length > MAX_PDF_BYTES) {
      throw new HttpError(
        413,
        `Generated PDF exceeds maximum allowed size (${MAX_PDF_BYTES} bytes).`,
        'PDF_SIZE_LIMIT_EXCEEDED'
      );
    }

    const pageCount = countPdfPages(buffer);
    if (pageCount > MAX_PDF_PAGES) {
      throw new HttpError(
        413,
        `Generated PDF exceeds maximum allowed page count (${MAX_PDF_PAGES} pages).`,
        'PDF_PAGE_LIMIT_EXCEEDED'
      );
    }

    return {
      buffer,
      pageCount,
      byteLength: buffer.length,
    };
  } finally {
    releaseRenderSlot();
  }
}

export function getPdfRendererStats() {
  return {
    engine: 'pdfmake',
    activeRenders,
    queuedRenders: waitQueue.length,
    maxConcurrentRenders: MAX_CONCURRENT_RENDERS,
    maxQueueDepth: MAX_QUEUE_DEPTH,
    maxPdfBytes: MAX_PDF_BYTES,
    maxPdfPages: MAX_PDF_PAGES,
  };
}
