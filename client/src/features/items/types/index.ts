import type { ItemTaxClassification, ItemType } from '../../../constants/master';
import type { MasterPagination } from '../../customers/types';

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

export interface ItemInput {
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
  expectedRevision?: number;
}

export interface ItemListResponse {
  items: ItemDTO[];
  pagination: MasterPagination;
}
