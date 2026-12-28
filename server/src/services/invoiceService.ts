import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import { Invoice } from '../models/Invoice';
import { generateInvoicePdf } from '../utils/pdf';
import { calculateInvoiceTotals, sanitizeInvoicePayload } from '../utils/invoice';
import { HttpError } from '../utils/httpError';

const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

function getPdfPath(invoiceId: string) {
  return path.join(UPLOADS_DIR, `invoice-${invoiceId}.pdf`);
}

function buildPdfLink(baseUrl: string, invoiceId: string) {
  return `${baseUrl}/invoice/${invoiceId}/pdf`;
}

async function generateAndAttachPdf(invoice: any, baseUrl: string) {
  try {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const pdfPath = getPdfPath(invoice._id.toString());
    await generateInvoicePdf(invoice.toObject(), pdfPath);
    invoice.fileLink = buildPdfLink(baseUrl, invoice._id.toString());
  } catch (err) {
    console.error('[pdf] Generation failed (invoice still saved):', err);
  }
}

async function findOwnedInvoice(id: string, userId: string) {
  const invoice = await Invoice.findById(id);
  if (!invoice) {
    throw new HttpError(404, 'Invoice not found.');
  }
  if (invoice.user.toString() !== userId) {
    throw new HttpError(403, 'Forbidden.');
  }
  return invoice;
}

export async function createInvoiceForUser(userId: string, rawBody: any, baseUrl: string) {
  const sanitized = sanitizeInvoicePayload(rawBody);
  const items = sanitized.items || [];
  const totals = calculateInvoiceTotals(items, sanitized.taxRate ?? 0);

  const invoice = new Invoice({
    user: new mongoose.Types.ObjectId(userId),
    invoiceNumber: sanitized.invoiceNumber || '',
    companyName: sanitized.companyName || '',
    companyLogo: sanitized.companyLogo,
    signature: sanitized.signature,
    customerName: sanitized.customerName || '',
    customerAddress: sanitized.customerAddress || '',
    date: sanitized.date || new Date().toISOString().split('T')[0],
    items,
    taxRate: totals.taxRate,
    taxAmount: totals.taxAmount,
    amount: totals.amount,
  });

  await invoice.save();
  await generateAndAttachPdf(invoice, baseUrl);
  await invoice.save();

  return invoice;
}

export async function listInvoicesForUser(userId: string) {
  return Invoice.find({ user: userId }).sort({ createdAt: -1 });
}

export async function getInvoiceForUser(id: string, userId: string) {
  return findOwnedInvoice(id, userId);
}

export async function updateInvoiceForUser(
  id: string,
  userId: string,
  rawBody: any,
  baseUrl: string
) {
  const invoice = await findOwnedInvoice(id, userId);

  const sanitized = sanitizeInvoicePayload(rawBody);
  const items = sanitized.items ?? invoice.items;
  const taxRate = sanitized.taxRate ?? invoice.taxRate;
  const totals = calculateInvoiceTotals(items, taxRate);

  if (sanitized.invoiceNumber !== undefined) invoice.invoiceNumber = sanitized.invoiceNumber;
  if (sanitized.companyName !== undefined) invoice.companyName = sanitized.companyName;
  if (Object.prototype.hasOwnProperty.call(rawBody, 'companyLogo')) {
    invoice.companyLogo = sanitized.companyLogo;
  }
  if (Object.prototype.hasOwnProperty.call(rawBody, 'signature')) {
    invoice.signature = sanitized.signature;
  }
  if (sanitized.customerName !== undefined) invoice.customerName = sanitized.customerName;
  if (sanitized.customerAddress !== undefined) invoice.customerAddress = sanitized.customerAddress;
  if (sanitized.date !== undefined) invoice.date = sanitized.date;

  invoice.items = items;
  invoice.taxRate = totals.taxRate;
  invoice.taxAmount = totals.taxAmount;
  invoice.amount = totals.amount;

  await generateAndAttachPdf(invoice, baseUrl);
  await invoice.save();

  return invoice;
}

export async function deleteInvoiceForUser(id: string, userId: string) {
  const invoice = await findOwnedInvoice(id, userId);
  await invoice.deleteOne();

  const pdfPath = getPdfPath(id);
  if (fs.existsSync(pdfPath)) {
    fs.promises.unlink(pdfPath).catch(() => undefined);
  }
}

export async function ensureInvoicePdfFile(id: string, userId: string) {
  const invoice = await findOwnedInvoice(id, userId);
  const pdfPath = getPdfPath(id);

  if (!fs.existsSync(pdfPath)) {
    await generateInvoicePdf(invoice.toObject(), pdfPath);
  }

  const safeName = (invoice.invoiceNumber || id).replace(/[^a-zA-Z0-9_-]/g, '_');
  return { pdfPath, fileName: `invoice-${safeName}.pdf` };
}

export async function getInvoiceJsonExport(id: string, userId: string) {
  const invoice = await findOwnedInvoice(id, userId);
  const safeName = (invoice.invoiceNumber || id).replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    fileName: `invoice-${safeName}.json`,
    content: JSON.stringify(invoice.toObject(), null, 2),
  };
}
