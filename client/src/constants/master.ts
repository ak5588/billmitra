export const UNIT_SUGGESTIONS = [
  'PCS',
  'NOS',
  'KG',
  'G',
  'MTR',
  'SQM',
  'LTR',
  'BOX',
  'SET',
  'HR',
  'DAY',
  'JOB',
  'LOT',
] as const;

export type ItemType = 'product' | 'service' | 'job_work';
export type MasterStatusFilter = 'active' | 'archived' | 'all';

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  product: 'Product',
  service: 'Service',
  job_work: 'Job Work',
};

export const ITEM_TYPE_OPTIONS: Array<{ value: ItemType; label: string }> = [
  { value: 'product', label: 'Product' },
  { value: 'service', label: 'Service' },
  { value: 'job_work', label: 'Job Work' },
];

export const ITEM_TYPE_BADGE_TONE: Record<ItemType, 'info' | 'success' | 'warning'> = {
  product: 'info',
  service: 'success',
  job_work: 'warning',
};

export const MAX_ITEM_RATE_STRING = '999999999.9999';
