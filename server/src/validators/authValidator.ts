import { HttpError } from '../utils/httpError';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MIN_PASSWORD_LENGTH = 15;
// bcryptjs silently truncates passwords longer than 72 UTF-8 bytes; reject instead.
export const MAX_PASSWORD_BYTES = 72;

export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function validateNewPassword(password: unknown, fieldName = 'password'): string {
  if (typeof password !== 'string' || password.length === 0) {
    throw new HttpError(400, 'Password is required.', 'VALIDATION_ERROR', {
      [fieldName]: 'Password is required.',
    });
  }

  // Intentionally do NOT trim, alter, or truncate passwords — passphrases and spaces are allowed.
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(
      400,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      'PASSWORD_POLICY_ERROR',
      { [fieldName]: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.` }
    );
  }

  const byteLength = Buffer.byteLength(password, 'utf8');
  if (byteLength > MAX_PASSWORD_BYTES) {
    throw new HttpError(
      400,
      `Password must not exceed ${MAX_PASSWORD_BYTES} bytes in UTF-8 encoding.`,
      'PASSWORD_POLICY_ERROR',
      { [fieldName]: `Password must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes.` }
    );
  }

  return password;
}

export function validateEmail(raw: unknown): string {
  const email = normalizeEmail(raw);
  if (!email) {
    throw new HttpError(400, 'Email is required.', 'VALIDATION_ERROR', {
      email: 'Email is required.',
    });
  }
  if (!EMAIL_REGEX.test(email)) {
    throw new HttpError(400, 'Please enter a valid email address.', 'VALIDATION_ERROR', {
      email: 'Please enter a valid email address.',
    });
  }
  return email;
}

export function validateLoginInput(body: any) {
  const email = normalizeEmail(body?.email);
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!email || !password) {
    throw new HttpError(400, 'Email and password are required.', 'VALIDATION_ERROR');
  }

  // On login, preserve compatibility with existing hashes; only reject excessively long strings
  // to prevent wasting CPU on bcrypt calls with absurd payloads.
  if (Buffer.byteLength(password, 'utf8') > 1024) {
    throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  return { email, password };
}

export function validateChangePasswordInput(body: any) {
  const currentPassword =
    typeof body?.currentPassword === 'string' ? body.currentPassword : '';
  if (!currentPassword) {
    throw new HttpError(400, 'Current password is required.', 'VALIDATION_ERROR', {
      currentPassword: 'Current password is required.',
    });
  }

  const newPassword = validateNewPassword(body?.newPassword, 'newPassword');
  return { currentPassword, newPassword };
}
