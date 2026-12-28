import { Schema, model } from 'mongoose';
import type { UserRole, UserStatus } from '../types/auth';

export interface IUser {
  name?: string;
  email: string;
  passwordHash: string;
  role?: UserRole;
  status?: UserStatus;
  authVersion?: number;
  mustChangePassword?: boolean;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, trim: true, default: '' },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    // Additive V2 fields: intentionally NO defaults for role/status so legacy
    // unprovisioned records fail closed and are never implicitly authorized.
    role: {
      type: String,
      enum: ['super_admin', 'business_owner'],
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
    },
    authVersion: {
      type: Number,
      min: 0,
      validate: {
        validator: (value: number | undefined) =>
          value === undefined || (Number.isInteger(value) && value >= 0),
        message: 'authVersion must be a non-negative integer.',
      },
    },
    mustChangePassword: {
      type: Boolean,
    },
  },
  { timestamps: true }
);

// Concurrency-safe database invariant: at most one super_admin account.
userSchema.index(
  { role: 1 },
  {
    unique: true,
    partialFilterExpression: { role: 'super_admin' },
    name: 'unique_single_super_admin',
  }
);

export const User = model<IUser>('User', userSchema);
