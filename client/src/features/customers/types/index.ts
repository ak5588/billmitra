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

export interface CustomerInput {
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
  confirmDuplicates?: boolean;
  expectedRevision?: number;
}

export interface MasterPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CustomerListResponse {
  items: CustomerDTO[];
  pagination: MasterPagination;
}

export const EMPTY_ADDRESS: MasterAddress = {
  line1: '',
  line2: '',
  city: '',
  state: '',
  stateCode: '',
  pinCode: '',
};
