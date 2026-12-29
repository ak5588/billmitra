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
export type ItemTaxClassification =
  | 'taxable'
  | 'non_gst'
  | 'exempt'
  | 'nil_rated'
  | 'zero_rated';
export type MasterStatusFilter = 'active' | 'archived' | 'all';

export const ITEM_TAX_CLASSIFICATION_LABELS: Record<ItemTaxClassification, string> = {
  taxable: 'Taxable (Ordinary Domestic GST)',
  non_gst: 'Non-GST Commercial',
  exempt: 'Exempt (Deferred — Metadata Only)',
  nil_rated: 'Nil-Rated (Deferred — Metadata Only)',
  zero_rated: 'Zero-Rated (Deferred — Metadata Only)',
};

export const ITEM_TAX_CLASSIFICATION_OPTIONS: Array<{
  value: ItemTaxClassification;
  label: string;
}> = [
  { value: 'taxable', label: ITEM_TAX_CLASSIFICATION_LABELS.taxable },
  { value: 'non_gst', label: ITEM_TAX_CLASSIFICATION_LABELS.non_gst },
  { value: 'exempt', label: ITEM_TAX_CLASSIFICATION_LABELS.exempt },
  { value: 'nil_rated', label: ITEM_TAX_CLASSIFICATION_LABELS.nil_rated },
  { value: 'zero_rated', label: ITEM_TAX_CLASSIFICATION_LABELS.zero_rated },
];

/** Suggestions only — not a statutory rate list. Admin configures permitted rates per business. */
export const GST_RATE_SUGGESTIONS = ['0', '5', '12', '18', '28'] as const;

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
