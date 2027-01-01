export interface PrintOutcome {
  outcome: 'opened' | 'fallback_required' | 'failed';
  message: string;
}

/**
 * Triggers native browser printing of the authoritative server-generated PDF Blob
 * inside a hidden same-origin iframe — never printing the React shell, toolbar, or
 * canvas screenshots. Reports honest outcomes because browsers do not confirm
 * physical paper printing.
 */
export function printPdfBlob(objectUrl: string): Promise<PrintOutcome> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !objectUrl) {
      resolve({
        outcome: 'fallback_required',
        message: 'Inline PDF printing is unavailable in this browser. Open the PDF to print.',
      });
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.tabIndex = -1;
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    let settled = false;
    let cleanupTimer: number | undefined;
    let loadTimeout: number | undefined;

    const cleanup = () => {
      if (cleanupTimer !== undefined) window.clearTimeout(cleanupTimer);
      if (loadTimeout !== undefined) window.clearTimeout(loadTimeout);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const scheduleDelayedCleanup = () => {
      // Allow browser print spooler time to read the Blob URL before removing iframe.
      cleanupTimer = window.setTimeout(cleanup, 60_000);
    };

    const finish = (result: PrintOutcome, removeImmediately = false) => {
      if (settled) return;
      settled = true;
      if (loadTimeout !== undefined) window.clearTimeout(loadTimeout);
      if (removeImmediately) {
        cleanup();
      } else {
        scheduleDelayedCleanup();
      }
      resolve(result);
    };

    loadTimeout = window.setTimeout(() => {
      finish(
        {
          outcome: 'fallback_required',
          message:
            'Your browser did not open the print dialog automatically. Use "Open PDF" to print from the browser PDF viewer.',
        },
        true
      );
    }, 8_000);

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win || typeof win.print !== 'function') {
          finish(
            {
              outcome: 'fallback_required',
              message:
                'Direct PDF printing is not supported in this browser. Open the PDF to print.',
            },
            true
          );
          return;
        }
        win.addEventListener?.('afterprint', () => {
          cleanup();
        }, { once: true });
        win.focus();
        win.print();
        finish({
          outcome: 'opened',
          message:
            'Print dialog opened. Choose A4 paper size and 100% / Actual Size if prompted. Completion is handled by your browser.',
        });
      } catch {
        finish(
          {
            outcome: 'fallback_required',
            message:
              'Your browser blocked embedded PDF printing. Use "Open PDF" to print directly.',
          },
          true
        );
      }
    };

    iframe.onerror = () => {
      finish(
        {
          outcome: 'failed',
          message: 'Could not load the PDF into the print frame. Use "Open PDF" or Download instead.',
        },
        true
      );
    };

    iframe.src = objectUrl;
    document.body.appendChild(iframe);
  });
}
