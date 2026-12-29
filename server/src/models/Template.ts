import { Schema, model, Types } from 'mongoose';
import type { DocumentType } from '../types/document';
import type { DeclarativeTemplateConfig } from '../domain/rendering/schema/templateConfigSchema';

export type TemplateStatus = 'draft' | 'published' | 'retired';
export type TemplateSourceKind = 'declarative' | 'code_renderer';

export interface ITemplate {
  templateKey: string;
  versionNumber: number;
  name: string;
  documentType: DocumentType;
  sourceKind: TemplateSourceKind;
  rendererKey: string;
  rendererVersion: number;
  schemaVersion: number;
  config: DeclarativeTemplateConfig;
  configHash: string;
  status: TemplateStatus;
  revision: number;
  createdBy: Types.ObjectId;
  publishedBy?: Types.ObjectId | null;
  publishedAt?: Date | null;
  retiredBy?: Types.ObjectId | null;
  retiredAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const templateSchema = new Schema<ITemplate>(
  {
    templateKey: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 64,
      immutable: true,
    },
    versionNumber: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    documentType: {
      type: String,
      enum: ['invoice', 'quotation', 'challan'],
      required: true,
      immutable: true,
    },
    sourceKind: {
      type: String,
      enum: ['declarative', 'code_renderer'],
      required: true,
      immutable: true,
    },
    rendererKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    rendererVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    schemaVersion: {
      type: Number,
      required: true,
      default: 1,
    },
    config: {
      type: Schema.Types.Mixed,
      required: true,
    },
    configHash: {
      type: String,
      required: true,
      maxlength: 64,
    },
    status: {
      type: String,
      enum: ['draft', 'published', 'retired'],
      required: true,
      default: 'draft',
    },
    revision: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
    retiredBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    retiredAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'templates',
    strict: 'throw',
  }
);

templateSchema.index(
  { templateKey: 1, versionNumber: 1 },
  { unique: true, name: 'unique_template_key_version' }
);
templateSchema.index(
  { documentType: 1, status: 1, updatedAt: -1 },
  { name: 'template_type_status_updated' }
);

export const Template = model<ITemplate>('Template', templateSchema);
