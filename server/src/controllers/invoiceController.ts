import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware';
import { assertValidInvoiceId } from '../validators/invoiceValidator';
import {
  createInvoiceForUser,
  deleteInvoiceForUser,
  ensureInvoicePdfFile,
  getInvoiceForUser,
  getInvoiceJsonExport,
  listInvoicesForUser,
  updateInvoiceForUser,
} from '../services/invoiceService';

function getBaseUrl(req: AuthRequest) {
  return `${req.protocol}://${req.get('host')}`;
}

export async function createInvoice(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized.' });
    const invoice = await createInvoiceForUser(req.userId, req.body, getBaseUrl(req));
    return res.status(201).json(invoice);
  } catch (err) {
    next(err);
  }
}

export async function getAllInvoices(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized.' });
    const invoices = await listInvoicesForUser(req.userId);
    return res.json(invoices);
  } catch (err) {
    next(err);
  }
}

export async function getInvoiceById(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized.' });
    assertValidInvoiceId(req.params.id);
    const invoice = await getInvoiceForUser(req.params.id, req.userId);
    return res.json(invoice);
  } catch (err) {
    next(err);
  }
}

export async function updateInvoice(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized.' });
    assertValidInvoiceId(req.params.id);
    const invoice = await updateInvoiceForUser(
      req.params.id,
      req.userId,
      req.body,
      getBaseUrl(req)
    );
    return res.json(invoice);
  } catch (err) {
    next(err);
  }
}

export async function deleteInvoice(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized.' });
    assertValidInvoiceId(req.params.id);
    await deleteInvoiceForUser(req.params.id, req.userId);
    return res.json({ message: 'Invoice deleted.' });
  } catch (err) {
    next(err);
  }
}

export async function downloadInvoicePdf(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized.' });
    assertValidInvoiceId(req.params.id);
    const { pdfPath, fileName } = await ensureInvoicePdfFile(req.params.id, req.userId);
    return res.download(pdfPath, fileName);
  } catch (err) {
    next(err);
  }
}

export async function downloadInvoiceJson(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized.' });
    assertValidInvoiceId(req.params.id);
    const { fileName, content } = await getInvoiceJsonExport(req.params.id, req.userId);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(content);
  } catch (err) {
    next(err);
  }
}
