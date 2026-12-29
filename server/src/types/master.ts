export type ItemType = 'product' | 'service' | 'job_work';
export type ItemTaxClassification =
  | 'taxable'
  | 'non_gst'
  | 'exempt'
  | 'nil_rated'
  | 'zero_rated';
export type MasterStatusFilter = 'active' | 'archived' | 'all';

export interface MasterAddress {
  line1: string;
  line2: string;
  city: string;
  state: string;
  stateCode: string;
  pinCode: string;
}

export interface CustomerDuplicateMatch {
  id: string;
  name: string;
  phone: string;
  gstin: string;
  email: string;
  active: boolean;
  matchedFields: Array<'name' | 'phone' | 'gstin' | 'email'>;
}

export interface CustomerDTO {
  id: string;
  businessId: string;
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  gstin: string;
  pan: string;
  billingAddress: MasterAddress;
  shippingAddress: MasterAddress;
  notes: string;
  active: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ItemDTO {
  id: string;
  businessId: string;
  type: ItemType;
  name: string;
  code: string;
  description: string;
  unit: string;
  defaultRate: string | null;
  hsnSacCode: string;
  taxClassification: ItemTaxClassification | null;
  defaultGstRate: string | null;
  priceIncludesGst: boolean | null;
  active: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}
