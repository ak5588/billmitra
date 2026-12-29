export type TemplateId = 'modern' | 'clean' | 'professional' | 'creative' | 'minimalist';
export type AppView = 'creator' | 'saved';
export type MobileView = 'form' | 'preview';
export type Theme = 'light' | 'dark';
export type ThemeMode = 'light' | 'dark' | 'system';
export type UserRole = 'super_admin' | 'business_owner';
export type UserStatus = 'active' | 'suspended';

export interface LineItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
}

export interface Invoice {
  id: string;
  _id?: string;
  invoiceNumber: string;
  companyName: string;
  companyLogo?: string;
  signature?: string;
  customerName: string;
  customerAddress: string;
  date: string;
  items: LineItem[];
  taxRate: number;
  taxAmount?: number;
  amount?: number;
  fileLink?: string;
}

export interface InvoiceTotals {
  subtotal: number;
  taxAmount: number;
  total: number;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  businessId?: string;
}

export interface AuthResponse {
  user: UserProfile;
}
