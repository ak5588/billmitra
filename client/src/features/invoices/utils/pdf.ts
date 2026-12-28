import html2canvas from 'html2canvas';

declare global {
  interface Window {
    jspdf?: {
      jsPDF: new (options: { orientation: string; unit: string; format: string }) => {
        internal: {
          pageSize: {
            getWidth?: () => number;
            getHeight?: () => number;
            width?: number;
            height?: number;
          };
        };
        addImage: (data: string, format: string, x: number, y: number, w: number, h: number) => void;
        save: (filename: string) => void;
      };
    };
  }
}

export async function generateInvoicePdfFromElement(
  element: HTMLElement,
  invoiceNumber?: string
): Promise<void> {
  const jsPDFConstructor = window.jspdf?.jsPDF;
  if (!jsPDFConstructor) {
    throw new Error('PDF library failed to load. Please check your internet connection and reload.');
  }

  const offscreenContainer = document.createElement('div');
  offscreenContainer.style.position = 'fixed';
  offscreenContainer.style.left = '-9999px';
  offscreenContainer.style.top = '0';
  offscreenContainer.style.width = '794px';
  offscreenContainer.style.padding = '16px';
  offscreenContainer.style.backgroundColor = '#ffffff';
  offscreenContainer.style.zIndex = '9999';

  try {
    const clone = element.cloneNode(true) as HTMLElement;
    offscreenContainer.appendChild(clone);
    document.body.appendChild(offscreenContainer);

    await new Promise((resolve) => setTimeout(resolve, 150));
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );

    const imgs = Array.from(offscreenContainer.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) => {
        if (img.src && !img.src.startsWith('data:') && !img.src.startsWith('blob:')) {
          img.crossOrigin = 'anonymous';
        }
        if (img.complete && img.naturalWidth > 0) {
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          const cleanup = () => {
            img.removeEventListener('load', cleanup);
            img.removeEventListener('error', cleanup);
            resolve();
          };
          img.addEventListener('load', cleanup);
          img.addEventListener('error', cleanup);
          window.setTimeout(cleanup, 5000);
        });
      })
    );

    const rect = offscreenContainer.getBoundingClientRect();
    const elemWidth = Math.round(rect.width) || offscreenContainer.scrollWidth || 794;
    const elemHeight = Math.round(rect.height) || offscreenContainer.scrollHeight || 1123;

    const isMobile = /Android|webOS|iPhone|iPad|iPod|Opera Mini|IEMobile|WPDesktop/i.test(
      navigator.userAgent
    );

    const canvas = await html2canvas(offscreenContainer, {
      width: elemWidth,
      height: elemHeight,
      scale: isMobile ? window.devicePixelRatio || 1 : 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      scrollX: 0,
      scrollY: 0,
    });

    if (!canvas.width || !canvas.height) {
      throw new Error('Could not render invoice preview to PDF.');
    }

    const pdf = new jsPDFConstructor({
      orientation: 'p',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth =
      typeof pdf.internal.pageSize.getWidth === 'function'
        ? pdf.internal.pageSize.getWidth()
        : pdf.internal.pageSize.width || 210;
    const pageHeight =
      typeof pdf.internal.pageSize.getHeight === 'function'
        ? pdf.internal.pageSize.getHeight()
        : pdf.internal.pageSize.height || 297;

    let imgWidth = Number(pageWidth);
    let imgHeight = Number((canvas.height * imgWidth) / canvas.width);
    if (imgHeight > pageHeight) {
      const ratio = pageHeight / imgHeight;
      imgHeight *= ratio;
      imgWidth *= ratio;
    }

    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const safeName = (invoiceNumber || String(Date.now())).replace(/[^a-zA-Z0-9_-]/g, '_');
    pdf.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    pdf.save(`invoice-${safeName}.pdf`);
  } finally {
    offscreenContainer.remove();
  }
}
