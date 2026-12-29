import mongoose from 'mongoose';
import { ActivityLog } from '../models/ActivityLog';
import { Business } from '../models/Business';
import {
  PLATFORM_ACTIVITY_ACTIONS,
  type ActivityAction,
  type ActivityScope,
} from '../types/business';
import { parseOptionalActivityAction, parsePagination } from '../validators/businessValidator';

interface RecordActivityInput {
  actorUserId: string;
  scope?: ActivityScope;
  affectedBusinessId?: string | null;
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
    const inferredScope: ActivityScope =
      input.scope || (PLATFORM_ACTIVITY_ACTIONS.has(input.action) ? 'platform' : 'business');

    if (inferredScope === 'business' && !input.affectedBusinessId) {
      throw new Error(`Business-scoped activity "${input.action}" requires affectedBusinessId.`);
    }

    await ActivityLog.create({
      actorUserId: new mongoose.Types.ObjectId(input.actorUserId),
      scope: inferredScope,
      affectedBusinessId:
        inferredScope === 'platform'
          ? null
          : new mongoose.Types.ObjectId(input.affectedBusinessId!),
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

  if (query?.scope === 'platform') {
    filter.$or = [
      { scope: 'platform' },
      { action: { $in: Array.from(PLATFORM_ACTIVITY_ACTIONS) } },
    ];
  } else if (query?.scope === 'business') {
    filter.$and = [
      { scope: { $ne: 'platform' } },
      { action: { $nin: Array.from(PLATFORM_ACTIVITY_ACTIONS) } },
    ];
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

  // Resolve real business names only for business-scoped rows with valid Business ObjectIds.
  const businessIds = Array.from(
    new Set(
      rows
        .filter((row) => row.scope !== 'platform' && !PLATFORM_ACTIVITY_ACTIONS.has(row.action) && row.affectedBusinessId)
        .map((row) => row.affectedBusinessId!.toString())
    )
  );
  const businessNameMap = new Map<string, string>();
  if (businessIds.length > 0) {
    const businesses = await Business.find({
      _id: { $in: businessIds.map((id) => new mongoose.Types.ObjectId(id)) },
    })
      .select('company.name')
      .lean();
    for (const biz of businesses) {
      businessNameMap.set(biz._id.toString(), biz.company?.name || '');
    }
  }

  return {
    items: rows.map((row) => {
      const isPlatform =
        row.scope === 'platform' || PLATFORM_ACTIVITY_ACTIONS.has(row.action);
      const bizId =
        !isPlatform && row.affectedBusinessId ? row.affectedBusinessId.toString() : null;
      return {
        id: row._id.toString(),
        actorUserId: row.actorUserId.toString(),
        scope: (isPlatform ? 'platform' : 'business') as ActivityScope,
        affectedBusinessId: bizId,
        affectedBusinessName: bizId ? businessNameMap.get(bizId) || null : null,
        action: row.action,
        targetId: row.targetId || null,
        outcome: row.outcome,
        metadata: row.metadata || {},
        createdAt: row.createdAt,
      };
    }),
    page,
    limit,
    total,
    hasMore: skip + rows.length < total,
  };
}
