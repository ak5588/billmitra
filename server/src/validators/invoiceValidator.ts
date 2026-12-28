import mongoose from 'mongoose';
import { HttpError } from '../utils/httpError';

export function assertValidInvoiceId(id: string): void {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new HttpError(400, 'Invalid invoice ID.');
  }
}
