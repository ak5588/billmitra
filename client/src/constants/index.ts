import type { TemplateId } from '../types';

export const STORAGE_KEYS = {
  // Legacy auth token keys (cleaned up on app startup; never written in V2)
  LEGACY_TOKEN: 'billmitra_token',
  LEGACY_USER: 'billmitra_current_user',
  // Non-sensitive UI preferences
  THEME_MODE: 'billmitra_theme_mode',
  SIDEBAR_COLLAPSED: 'billmitra_sidebar_collapsed',
  // Legacy user UI preferences (kept compatible)
  LOGO: 'billmitra_logo',
  SIGNATURE: 'billmitra_signature',
  COMPANY_NAME: 'billmitra_company_name',
  THEME: 'billmitra_theme',
} as const;

export const MAX_IMAGE_SIZE_BYTES = 1024 * 1024; // 1 MB
export const MIN_PASSWORD_LENGTH = 15;

export interface TemplateConfig {
  id: TemplateId;
  name: string;
  bg: string;
  headerBg: string;
  headerText: string;
  tableHeaderBg: string;
  borderColor: string;
  accentColor: string;
  swatchBg: string;
}

export const INVOICE_TEMPLATES: Record<TemplateId, TemplateConfig> = {
  modern: {
    id: 'modern',
    name: 'Modern',
    bg: 'bg-white',
    headerBg: 'bg-blue-600',
    headerText: 'text-white',
    tableHeaderBg: 'bg-blue-100',
    borderColor: 'border-blue-100',
    accentColor: 'text-blue-600',
    swatchBg: 'bg-blue-600',
  },
  clean: {
    id: 'clean',
    name: 'Clean',
    bg: 'bg-white',
    headerBg: 'bg-gray-100',
    headerText: 'text-gray-800',
    tableHeaderBg: 'bg-gray-200',
    borderColor: 'border-gray-200',
    accentColor: 'text-orange-500',
    swatchBg: 'bg-gray-300',
  },
  professional: {
    id: 'professional',
    name: 'Professional',
    bg: 'bg-white',
    headerBg: 'bg-gray-800',
    headerText: 'text-white',
    tableHeaderBg: 'bg-gray-200',
    borderColor: 'border-gray-300',
    accentColor: 'text-gray-800',
    swatchBg: 'bg-gray-800',
  },
  creative: {
    id: 'creative',
    name: 'Creative',
    bg: 'bg-white',
    headerBg: 'bg-teal-500',
    headerText: 'text-white',
    tableHeaderBg: 'bg-teal-100',
    borderColor: 'border-teal-200',
    accentColor: 'text-teal-600',
    swatchBg: 'bg-teal-500',
  },
  minimalist: {
    id: 'minimalist',
    name: 'Minimalist',
    bg: 'bg-white',
    headerBg: 'bg-white',
    headerText: 'text-gray-800',
    tableHeaderBg: 'bg-white border-b-2 border-gray-800',
    borderColor: 'border-gray-200',
    accentColor: 'text-gray-800',
    swatchBg: 'bg-gray-400',
  },
};

export const TEMPLATE_LIST: TemplateConfig[] = Object.values(INVOICE_TEMPLATES);
