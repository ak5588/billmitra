import { ILineItem } from '../models/Invoice';

export interface SanitizedInvoiceInput {
  invoiceNumber?: string;
  companyName?: string;
  companyLogo?: string;
  signature?: string;
  customerName?: string;
  customerAddress?: string;
  date?: string;
  items?: ILineItem[];
  taxRate?: number;
}

const isSafeImageValue = (value: unknown): value is string => {
  if (typeof value !== 'string' || !value.trim()) return false;
  return (
    value.startsWith('data:image/') ||
    value.startsWith('https://') ||
    value.startsWith('http://')
  );
};

export function sanitizeItems(rawItems: unknown): ILineItem[] {
  if (!Array.isArray(rawItems)) return [];
  return rawItems.map((item: any) => ({
    name: typeof item?.name === 'string' ? item.name.trim() : '',
    quantity: Math.max(0, Number(item?.quantity) || 0),
    price: Math.max(0, Number(item?.price) || 0),
  }));
}

export function calculateInvoiceTotals(items: ILineItem[], taxRate: number) {
  const safeTaxRate = Math.max(0, Number(taxRate) || 0);
  const subtotal = items.reduce((acc, item) => acc + item.quantity * item.price, 0);
  const taxAmount = Number(((subtotal * safeTaxRate) / 100).toFixed(2));
  const amount = Number((subtotal + taxAmount).toFixed(2));
  return { subtotal: Number(subtotal.toFixed(2)), taxAmount, amount, taxRate: safeTaxRate };
}

export function sanitizeInvoicePayload(body: any): SanitizedInvoiceInput {
  const input: SanitizedInvoiceInput = {};

  if (typeof body?.invoiceNumber === 'string') input.invoiceNumber = body.invoiceNumber.trim();
  if (typeof body?.companyName === 'string') input.companyName = body.companyName.trim();
  if (typeof body?.customerName === 'string') input.customerName = body.customerName.trim();
  if (typeof body?.customerAddress === 'string') input.customerAddress = body.customerAddress;
  if (typeof body?.date === 'string') input.date = body.date;

  if (body?.companyLogo === null || body?.companyLogo === '') {
    input.companyLogo = undefined;
  } else if (isSafeImageValue(body?.companyLogo)) {
    input.companyLogo = body.companyLogo;
  }

  if (body?.signature === null || body?.signature === '') {
    input.signature = undefined;
  } else if (isSafeImageValue(body?.signature)) {
    input.signature = body.signature;
  }

  if (Array.isArray(body?.items)) {
    input.items = sanitizeItems(body.items);
  }

  if (body?.taxRate !== undefined) {
    input.taxRate = Math.max(0, Number(body.taxRate) || 0);
  }

  return input;
}
