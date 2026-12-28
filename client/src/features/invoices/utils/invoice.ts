import type { Invoice, InvoiceTotals, LineItem } from '../../../types';

export function calculateTotals(items: LineItem[], taxRate: number): InvoiceTotals {
  const subtotal = items.reduce(
    (acc, item) => acc + (Number(item.quantity) || 0) * (Number(item.price) || 0),
    0
  );
  const taxAmount = (subtotal * (Number(taxRate) || 0)) / 100;
  const total = subtotal + taxAmount;
  return { subtotal, taxAmount, total };
}

export function getNextInvoiceNumber(savedInvoices: Invoice[]): string {
  let maxNumber = 0;
  for (const inv of savedInvoices) {
    const match = inv.invoiceNumber?.match(/(\d+)$/);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (parsed > maxNumber) maxNumber = parsed;
    }
  }
  return `INV-${String(maxNumber + 1).padStart(3, '0')}`;
}

export function createInitialInvoice(defaults: {
  companyName: string;
  companyLogo?: string;
  signature?: string;
  invoiceNumber?: string;
}): Invoice {
  const now = Date.now();
  return {
    id: `draft-${now}`,
    invoiceNumber: defaults.invoiceNumber || 'INV-001',
    companyName: defaults.companyName,
    companyLogo: defaults.companyLogo,
    signature: defaults.signature,
    customerName: 'Customer Name',
    customerAddress: '123 Customer Street, City, State, 12345',
    date: new Date().toISOString().split('T')[0],
    items: [{ id: `item-${now}`, name: 'Sample Item', quantity: 1, price: 100 }],
    taxRate: 5,
  };
}

export function isPersistedInvoiceId(id: string): boolean {
  return /^[a-fA-F0-9]{24}$/.test(id);
}
