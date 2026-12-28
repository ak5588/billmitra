import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { env, AppConfig } from '../config/env';
import { HttpError } from '../utils/httpError';
import { validateEmail, validateNewPassword } from '../validators/authValidator';
import type { SafeUserResponse, UserRole, UserStatus } from '../types/auth';

const VALID_ROLES: ReadonlySet<string> = new Set(['super_admin', 'business_owner']);
const VALID_STATUSES: ReadonlySet<string> = new Set(['active', 'suspended']);

export function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && VALID_ROLES.has(value);
}

export function isValidStatus(value: unknown): value is UserStatus {
  return typeof value === 'string' && VALID_STATUSES.has(value);
}

export function signSessionToken(
  userId: string,
  authVersion: number,
  config: AppConfig = env
): string {
  return jwt.sign({ authVersion }, config.jwtSecret, {
    algorithm: 'HS256',
    subject: userId,
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
    expiresIn: config.sessionTtlSeconds,
  });
}

export function serializeSafeUser(
  user: {
    _id: any;
    name?: string;
    email: string;
    role?: UserRole;
    status?: UserStatus;
    mustChangePassword?: boolean;
  },
  businessId?: string
): SafeUserResponse {
  if (!isValidRole(user.role) || !isValidStatus(user.status)) {
    throw new HttpError(
      403,
      'This account is not provisioned for access. Contact your administrator.',
      'ACCOUNT_UNPROVISIONED'
    );
  }

  return {
    id: user._id.toString(),
    name: user.name || '',
    email: user.email,
    role: user.role,
    status: user.status,
    mustChangePassword: Boolean(user.mustChangePassword),
    ...(businessId ? { businessId } : {}),
  };
}

async function resolveOwnerBusinessForAuth(userId: any): Promise<string | undefined> {
  const business = await Business.findOne({ ownerUserId: userId }).select('_id status').lean();
  if (!business) {
    return undefined;
  }
  if (business.status === 'suspended') {
    throw new HttpError(
      403,
      'This business account has been suspended. Contact your administrator.',
      'BUSINESS_SUSPENDED'
    );
  }
  if (business.status === 'provisioning') {
    throw new HttpError(
      403,
      'This business account is still being set up. Contact your administrator.',
      'BUSINESS_PROVISIONING'
    );
  }
  return business._id.toString();
}

export async function authenticateUser(
  input: { email: string; password: string },
  config: AppConfig = env
): Promise<{ token: string; user: SafeUserResponse }> {
  const user = await User.findOne({ email: input.email });
  if (!user) {
    throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const isMatch = await bcrypt.compare(input.password, user.passwordHash);
  if (!isMatch) {
    throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  // Fail closed for unprovisioned legacy accounts (missing role/status/authVersion)
  if (
    !isValidRole(user.role) ||
    !isValidStatus(user.status) ||
    typeof user.authVersion !== 'number' ||
    !Number.isInteger(user.authVersion) ||
    user.authVersion < 0
  ) {
    throw new HttpError(
      403,
      'This account is not provisioned for access. Contact your administrator.',
      'ACCOUNT_UNPROVISIONED'
    );
  }

  if (user.status === 'suspended') {
    throw new HttpError(
      403,
      'This account has been suspended. Contact your administrator.',
      'ACCOUNT_SUSPENDED'
    );
  }

  let businessId: string | undefined;
  if (user.role === 'business_owner') {
    businessId = await resolveOwnerBusinessForAuth(user._id);
  }

  const token = signSessionToken(user._id.toString(), user.authVersion, config);
  return {
    token,
    user: serializeSafeUser(user, businessId),
  };
}

export async function getUserProfile(userId: string): Promise<SafeUserResponse> {
  const user = await User.findById(userId).select(
    'name email role status authVersion mustChangePassword'
  );
  if (!user) {
    throw new HttpError(401, 'Authentication required. Please sign in.', 'UNAUTHORIZED');
  }
  if (user.status === 'suspended') {
    throw new HttpError(
      403,
      'This account has been suspended. Contact your administrator.',
      'ACCOUNT_SUSPENDED'
    );
  }

  let businessId: string | undefined;
  if (user.role === 'business_owner') {
    businessId = await resolveOwnerBusinessForAuth(user._id);
  }

  return serializeSafeUser(user, businessId);
}

/**
 * Logout-all-sessions policy: increments authVersion so all previously issued
 * JWT cookies for this account are immediately invalidated.
 */
export async function revokeUserSessions(userId: string): Promise<void> {
  await User.updateOne({ _id: userId }, { $inc: { authVersion: 1 } });
}

export async function updateUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = await User.findById(userId);
  if (!user) {
    throw new HttpError(401, 'Authentication required. Please sign in.', 'UNAUTHORIZED');
  }

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    throw new HttpError(401, 'Current password is incorrect.', 'INVALID_PASSWORD');
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const currentVersion =
    typeof user.authVersion === 'number' && Number.isInteger(user.authVersion) && user.authVersion >= 0
      ? user.authVersion
      : 0;

  user.passwordHash = passwordHash;
  user.authVersion = currentVersion + 1;
  user.mustChangePassword = false;
  await user.save();
}

export async function resetPasswordByEmail(
  rawEmail: string,
  newPassword: string,
  options: { requirePasswordChange?: boolean } = {}
): Promise<{ email: string }> {
  const email = validateEmail(rawEmail);
  const validatedPassword = validateNewPassword(newPassword, 'password');

  const user = await User.findOne({ email });
  if (!user) {
    throw new HttpError(404, 'No user found with that email address.', 'NOT_FOUND');
  }

  const currentVersion =
    typeof user.authVersion === 'number' && Number.isInteger(user.authVersion) && user.authVersion >= 0
      ? user.authVersion
      : 0;

  user.passwordHash = await bcrypt.hash(validatedPassword, 10);
  user.authVersion = currentVersion + 1;
  if (options.requirePasswordChange !== undefined) {
    user.mustChangePassword = options.requirePasswordChange;
  }
  await user.save();

  return { email: user.email };
}

/**
 * Concurrency-safe Super Admin creation.
 * Relies on the partial unique index `unique_single_super_admin` on `role: 'super_admin'`.
 */
export async function createSuperAdminAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<SafeUserResponse> {
  const name = input.name.trim();
  const email = validateEmail(input.email);
  const password = validateNewPassword(input.password, 'password');

  await User.createIndexes();

  const existingEmail = await User.findOne({ email }).select('_id');
  if (existingEmail) {
    throw new HttpError(
      409,
      'An account with this email already exists. Existing accounts are never promoted to Super Admin.',
      'EMAIL_EXISTS'
    );
  }

  const existingAdmin = await User.findOne({ role: 'super_admin' }).select('_id');
  if (existingAdmin) {
    throw new HttpError(
      409,
      'A Super Admin account already exists. Creating multiple Super Admins is not permitted.',
      'SUPER_ADMIN_EXISTS'
    );
  }

  const passwordHash = await bcrypt.hash(password, 10);

  try {
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: 'super_admin',
      status: 'active',
      authVersion: 0,
      mustChangePassword: false,
    });
    return serializeSafeUser(user);
  } catch (err: any) {
    if (err?.code === 11000) {
      if (err?.keyPattern?.role || String(err?.message).includes('unique_single_super_admin')) {
        throw new HttpError(
          409,
          'A Super Admin account already exists. Creating multiple Super Admins is not permitted.',
          'SUPER_ADMIN_EXISTS'
        );
      }
      throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }
    throw err;
  }
}
