import { Schema, model, Types } from 'mongoose';

export interface ILineItem {
  name: string;
  quantity: number;
  price: number;
}

export interface IInvoice {
  user: Types.ObjectId;
  invoiceNumber: string;
  companyName: string;
  companyLogo?: string;
  signature?: string;
  customerName: string;
  customerAddress: string;
  items: ILineItem[];
  taxRate: number;
  amount: number;
  taxAmount: number;
  date: string;
  fileLink?: string;
}

const lineItemSchema = new Schema<ILineItem>(
  {
    name: { type: String, default: '' },
    quantity: { type: Number, default: 1, min: 0 },
    price: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const invoiceSchema = new Schema<IInvoice>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    invoiceNumber: { type: String, default: '', trim: true },
    companyName: { type: String, default: '', trim: true },
    companyLogo: { type: String },
    signature: { type: String },
    customerName: { type: String, default: '', trim: true },
    customerAddress: { type: String, default: '' },
    items: { type: [lineItemSchema], default: [] },
    taxRate: { type: Number, default: 0, min: 0 },
    amount: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    date: { type: String, default: '' },
    fileLink: { type: String },
  },
  { timestamps: true }
);

export const Invoice = model<IInvoice>('Invoice', invoiceSchema);
