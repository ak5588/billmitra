import type { ShareCapabilities } from '../types';

/**
 * Checks whether the current browser context supports native Web Share Level 2
 * with PDF file attachments. Never assumes desktop or insecure HTTP supports it.
 */
export function detectPdfShareSupport(): ShareCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { canShareFiles: false, reason: 'Browser share APIs are unavailable.' };
  }
  if (!window.isSecureContext) {
    return {
      canShareFiles: false,
      reason: 'Native PDF file sharing requires HTTPS (secure context). Use manual download and attach instead.',
    };
  }
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return {
      canShareFiles: false,
      reason: 'This browser does not support native PDF file sharing. Download the PDF and attach it manually.',
    };
  }
  try {
    const probe = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'probe.pdf', {
      type: 'application/pdf',
    });
    const ok = navigator.canShare({ files: [probe] });
    if (!ok) {
      return {
        canShareFiles: false,
        reason: 'This browser cannot share PDF files directly. Download the PDF and attach it manually.',
      };
    }
    return { canShareFiles: true };
  } catch {
    return {
      canShareFiles: false,
      reason: 'Native PDF file sharing is unavailable in this browser. Use manual download and attach instead.',
    };
  }
}
