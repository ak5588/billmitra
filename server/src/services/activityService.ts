import mongoose from 'mongoose';
import { ActivityLog } from '../models/ActivityLog';
import type { ActivityAction } from '../types/business';
import { parseOptionalActivityAction, parsePagination } from '../validators/businessValidator';

interface RecordActivityInput {
  actorUserId: string;
  affectedBusinessId: string;
  action: ActivityAction;
  targetId?: string;
  outcome?: 'success' | 'partial';
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Persists an administrative activity record with strict idempotency support.
 * Returns { recorded: boolean } so callers can surface partial outcomes honestly
 * instead of silently losing audit trails or failing already-persisted mutations.
 */
export async function recordActivity(input: RecordActivityInput): Promise<{ recorded: boolean }> {
  try {
    await ActivityLog.create({
      actorUserId: new mongoose.Types.ObjectId(input.actorUserId),
      affectedBusinessId: new mongoose.Types.ObjectId(input.affectedBusinessId),
      action: input.action,
      targetId: input.targetId,
      outcome: input.outcome || 'success',
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata || {},
    });
    return { recorded: true };
  } catch (err: any) {
    // Duplicate idempotencyKey means this exact event was already recorded.
    if (err?.code === 11000 && input.idempotencyKey) {
      return { recorded: true };
    }
    console.error('[activity] Failed to record admin activity:', input.action, err?.name || err);
    return { recorded: false };
  }
}

export async function listActivityLogs(query: any) {
  const { limit, page } = parsePagination(query);
  const filter: Record<string, unknown> = {};

  if (typeof query?.businessId === 'string' && query.businessId.trim()) {
    if (mongoose.Types.ObjectId.isValid(query.businessId.trim())) {
      filter.affectedBusinessId = new mongoose.Types.ObjectId(query.businessId.trim());
    } else {
      return { items: [], page, limit, total: 0, hasMore: false };
    }
  }

  const action = parseOptionalActivityAction(query?.action);
  if (action) {
    filter.action = action;
  }

  const skip = (page - 1) * limit;
  const [rows, total] = await Promise.all([
    ActivityLog.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ActivityLog.countDocuments(filter),
  ]);

  return {
    items: rows.map((row) => ({
      id: row._id.toString(),
      actorUserId: row.actorUserId.toString(),
      affectedBusinessId: row.affectedBusinessId.toString(),
      action: row.action,
      targetId: row.targetId || null,
      outcome: row.outcome,
      metadata: row.metadata || {},
      createdAt: row.createdAt,
    })),
    page,
    limit,
    total,
    hasMore: skip + rows.length < total,
  };
}
