import type { ItemType } from '../../../constants/master';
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
  expectedRevision?: number;
}

export interface ItemListResponse {
  items: ItemDTO[];
  pagination: MasterPagination;
}
