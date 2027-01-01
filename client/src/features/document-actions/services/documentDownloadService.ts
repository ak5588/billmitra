/**
 * Triggers a direct browser download for an authoritative PDF Blob using a safe
 * standardized filename. Uses a short-lived Object URL that is revoked after the
 * browser initiates the download.
 */
export function downloadPdfBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    document.body.removeChild(anchor);
    // Defer revocation so browsers finish starting the download stream.
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 10_000);
  }
}
