import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeDataImage(value: unknown): string | null {
  if (typeof value === 'string' && value.startsWith('data:image/')) {
    return value;
  }
  return null;
}

function resolveExecutablePath(): string | undefined {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }

  // Try Puppeteer's managed Chrome if installed
  try {
    const defaultPath = puppeteer.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return defaultPath;
    }
  } catch {
    // Fall back to system browser candidates
  }

  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
          ];

  return candidates.find((candidate) => fs.existsSync(candidate));
}

export async function generateInvoicePdf(invoice: any, outputFilePath: string) {
  const dir = path.dirname(outputFilePath);
  fs.mkdirSync(dir, { recursive: true });

  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const taxRate = Number(invoice.taxRate) || 0;
  const amount = Number(invoice.amount) || 0;
  const taxAmount = Number(invoice.taxAmount) || 0;
  const subtotal = Math.max(0, amount - taxAmount);

  const logoSrc = safeDataImage(invoice.companyLogo);
  const signatureSrc = safeDataImage(invoice.signature);

  const html = `
  <!doctype html>
  <html>
  <head>
    <meta charset="utf-8" />
    <title>Invoice ${escapeHtml(invoice.invoiceNumber)}</title>
    <style>
      body { font-family: Arial, sans-serif; padding: 28px; color: #1f2937; }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2563eb; padding-bottom: 16px; margin-bottom: 20px; }
      .brand { display: flex; align-items: center; gap: 12px; }
      .brand img { height: 56px; width: 56px; object-fit: contain; }
      h1 { margin: 0; color: #2563eb; font-size: 24px; }
      .meta { text-align: right; font-size: 13px; color: #4b5563; }
      .bill-to { margin-bottom: 20px; font-size: 14px; }
      .bill-to strong { color: #111827; }
      .address { white-space: pre-line; color: #4b5563; margin-top: 4px; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
      th, td { border: 1px solid #e5e7eb; padding: 10px; }
      th { background: #eff6ff; text-align: left; color: #1e3a8a; }
      .right { text-align: right; }
      .center { text-align: center; }
      .totals { margin-top: 16px; width: 100%; border: none; }
      .totals td { border: none; padding: 5px 10px; font-size: 14px; }
      .total-row td { font-size: 16px; font-weight: bold; color: #2563eb; border-top: 2px solid #e5e7eb; padding-top: 8px; }
      .signature { margin-top: 48px; text-align: right; }
      .signature img { height: 56px; object-fit: contain; margin-bottom: 6px; }
      .signature-line { display: inline-block; border-top: 1px solid #9ca3af; padding-top: 6px; min-width: 180px; text-align: center; font-size: 13px; }
    </style>
  </head>
  <body>
    <div class="header">
      <div class="brand">
        ${logoSrc ? `<img src="${logoSrc}" alt="Logo" />` : ''}
        <div>
          <h1>${escapeHtml(invoice.companyName || 'Invoice')}</h1>
          <div style="font-size:13px;color:#6b7280;">Invoice</div>
        </div>
      </div>
      <div class="meta">
        <div><strong>#${escapeHtml(invoice.invoiceNumber)}</strong></div>
        <div>Date: ${escapeHtml(invoice.date)}</div>
      </div>
    </div>

    <div class="bill-to">
      <div style="color:#2563eb;font-weight:bold;margin-bottom:4px;">Bill To:</div>
      <strong>${escapeHtml(invoice.customerName)}</strong>
      <div class="address">${escapeHtml(invoice.customerAddress)}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th class="center">Qty</th>
          <th class="right">Price</th>
          <th class="right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${items
          .map((it: any) => {
            const qty = Number(it.quantity) || 0;
            const price = Number(it.price) || 0;
            return `
              <tr>
                <td>${escapeHtml(it.name || 'Untitled Item')}</td>
                <td class="center">${qty}</td>
                <td class="right">&#8377;${price.toFixed(2)}</td>
                <td class="right">&#8377;${(qty * price).toFixed(2)}</td>
              </tr>
            `;
          })
          .join('')}
      </tbody>
    </table>

    <table class="totals">
      <tr>
        <td style="width:70%"></td>
        <td>Subtotal:</td>
        <td class="right">&#8377;${subtotal.toFixed(2)}</td>
      </tr>
      <tr>
        <td></td>
        <td>Tax (${taxRate}%):</td>
        <td class="right">&#8377;${taxAmount.toFixed(2)}</td>
      </tr>
      <tr class="total-row">
        <td></td>
        <td>Total:</td>
        <td class="right">&#8377;${amount.toFixed(2)}</td>
      </tr>
    </table>

    <div class="signature">
      ${signatureSrc ? `<div><img src="${signatureSrc}" alt="Signature" /></div>` : ''}
      <div class="signature-line">
        <strong>${escapeHtml(invoice.companyName)}</strong><br/>
        <span style="color:#6b7280;">(Authorized Signature)</span>
      </div>
    </div>
  </body>
  </html>
  `;

  const executablePath = resolveExecutablePath();
  const browser = await puppeteer.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '16px', bottom: '16px', left: '16px', right: '16px' },
    });
    await fs.promises.writeFile(outputFilePath, pdfBuffer);
  } finally {
    await browser.close();
  }

  return outputFilePath;
}
