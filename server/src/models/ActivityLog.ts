import { Schema, model, Types } from 'mongoose';
import type { ActivityAction } from '../types/business';

export interface IActivityLog {
  actorUserId: Types.ObjectId;
  affectedBusinessId: Types.ObjectId;
  action: ActivityAction;
  targetId?: string;
  outcome: 'success' | 'partial';
  idempotencyKey?: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    affectedBusinessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    action: {
      type: String,
      enum: [
        'business_created',
        'company_profile_updated',
        'owner_identity_updated',
        'business_suspended',
        'business_reactivated',
        'owner_password_reset',
        'visibility_updated',
        'branding_asset_updated',
        'document_sequence_configured',
      ],
      required: true,
    },
    targetId: { type: String },
    outcome: { type: String, enum: ['success', 'partial'], default: 'success', required: true },
    idempotencyKey: { type: String, trim: true },
    metadata: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'activity_logs',
  }
);

activityLogSchema.index(
  { affectedBusinessId: 1, createdAt: -1, _id: -1 },
  { name: 'activity_business_created' }
);
activityLogSchema.index({ action: 1, createdAt: -1 }, { name: 'activity_action_created' });
activityLogSchema.index({ actorUserId: 1, createdAt: -1 }, { name: 'activity_actor_created' });
activityLogSchema.index(
  { idempotencyKey: 1 },
  { unique: true, sparse: true, name: 'unique_activity_idempotency_key' }
);

export const ActivityLog = model<IActivityLog>('ActivityLog', activityLogSchema);
