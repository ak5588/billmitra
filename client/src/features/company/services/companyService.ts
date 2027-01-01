import { apiRequest } from '../../../services/api';
import type {
  CompanyBranding,
  CompanyDetails,
  DocumentDefaults,
  TaxMode,
} from '../../admin/types';

export interface DocumentIssuanceFlagsDTO {
  gstInvoice: boolean;
  nonGstInvoice: boolean;
  quotation: boolean;
  challan: boolean;
}

export interface BusinessCapabilitiesDTO {
  invoiceTemplateAssigned: boolean;
  quotationTemplateAssigned: boolean;
  challanTemplateAssigned: boolean;
  realIssuanceEnabled: boolean;
  documentIssuance?: DocumentIssuanceFlagsDTO;
  sandboxMode?: boolean;
  quotationWorkflowEnabled: boolean;
  challanWorkflowEnabled: boolean;
}

export interface BusinessContextDTO {
  businessId: string;
  companyName: string;
  status: 'active';
  showCompanyProfile: boolean;
  defaultTaxMode: TaxMode;
  sandboxMode?: boolean;
  capabilities?: BusinessCapabilitiesDTO;
  account: {
    name: string;
    email: string;
    role: 'business_owner';
    mustChangePassword: boolean;
  };
}

export interface OwnerCompanyProfileDTO {
  businessId: string;
  company: CompanyDetails;
  branding: CompanyBranding;
  documentDefaults: DocumentDefaults;
}

export const companyService = {
  getContext() {
    return apiRequest<BusinessContextDTO>('/api/v2/business/context', {
      method: 'GET',
    });
  },

  getProfile() {
    return apiRequest<OwnerCompanyProfileDTO>('/api/v2/business/profile', {
      method: 'GET',
    });
  },
};
