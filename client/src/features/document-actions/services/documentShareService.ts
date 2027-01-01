export interface NativeShareOutcome {
  outcome: 'opened' | 'cancelled' | 'unsupported' | 'failed';
  message: string;
}

/**
 * Invokes Web Share Level 2 with an already-prepared PDF File inside a direct
 * user gesture. Treats AbortError honestly as user cancellation and never claims
 * that the recipient received or read the document.
 */
export async function invokeNativePdfShare(params: {
  file: File;
  title: string;
  text: string;
}): Promise<NativeShareOutcome> {
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return {
      outcome: 'unsupported',
      message: 'Native file sharing is unavailable here. Download the PDF and attach it manually.',
    };
  }

  try {
    if (!navigator.canShare({ files: [params.file] })) {
      return {
        outcome: 'unsupported',
        message: 'This browser cannot attach PDF files via native share. Download and attach manually.',
      };
    }

    await navigator.share({
      title: params.title,
      text: params.text,
      files: [params.file],
    });

    return {
      outcome: 'opened',
      message:
        'Share sheet closed. BillMitra cannot confirm whether the message was sent or delivered.',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        outcome: 'cancelled',
        message: 'Sharing was cancelled. No document was sent.',
      };
    }
    return {
      outcome: 'failed',
      message: 'Could not open the device share sheet. Use Download PDF and attach manually instead.',
    };
  }
}
