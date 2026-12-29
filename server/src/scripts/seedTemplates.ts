import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db';
import { env } from '../config/env';
import { User } from '../models/User';
import { Template } from '../models/Template';
import {
  createDefaultChallanConfig,
  createDefaultIndustrialInvoiceConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';
import { createTemplateDraft } from '../services/templateService';

/**
 * Explicit, idempotent bootstrap for recommended starter template drafts.
 * - Never auto-assigns templates to businesses.
 * - Never overwrites published/retired versions.
 * - Never creates invoices or consumes sequence numbers.
 */
async function main() {
  await connectDB(env.mongoUri);
  await Template.createIndexes();

  const admin = await User.findOne({ role: 'super_admin', status: 'active' })
    .select('_id')
    .lean();
  if (!admin) {
    throw new Error('No active super_admin account found. Run bootstrap:admin first.');
  }

  const starters = [
    {
      name: 'Standard Invoice (GST / Non-GST)',
      sourceKind: 'declarative' as const,
      config: createDefaultInvoiceConfig(),
    },
    {
      name: 'Industrial Grid Invoice (Code Renderer)',
      sourceKind: 'code_renderer' as const,
      config: createDefaultIndustrialInvoiceConfig(),
    },
    {
      name: 'Standard Quotation (Preview Foundation)',
      sourceKind: 'declarative' as const,
      config: createDefaultQuotationConfig(),
    },
    {
      name: 'Standard Delivery Challan (Preview Foundation)',
      sourceKind: 'declarative' as const,
      config: createDefaultChallanConfig(),
    },
  ];

  for (const starter of starters) {
    const existing = await Template.findOne({ templateKey: starter.config.templateKey }).lean();
    if (existing) {
      console.log(`Skipping existing template family: ${starter.config.templateKey}`);
      continue;
    }
    const created = await createTemplateDraft(admin._id.toString(), starter);
    console.log(
      `Created draft: ${created.template.templateKey} v${created.template.versionNumber} (${created.template.documentType})`
    );
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('seed:templates failed:', err instanceof Error ? err.message : err);
  if (mongoose.connection.readyState === 1) await mongoose.disconnect();
  process.exit(1);
});
