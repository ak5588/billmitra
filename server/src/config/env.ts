import dotenv from 'dotenv';

dotenv.config();

const DEV_DEFAULT_ORIGINS = ['http://localhost:3000', 'http://localhost:5173'];
const PLACEHOLDER_JWT_SECRETS = new Set([
  'change_this_to_a_strong_secret',
  'billmitra_dev_secret_change_me',
]);

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  mongoUri: string;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  sessionTtlHours: number;
  sessionTtlSeconds: number;
  sessionTtlMs: number;
  cookieName: string;
  cookieSecure: boolean;
  cookieSameSite: 'lax';
  csrfHeaderName: string;
  allowedOrigins: string[];
  authRateLimitWindowMs: number;
  authRateLimitMaxPerIp: number;
  authRateLimitMaxPerAccount: number;
  trustProxy: number | boolean;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

function parseOrigins(rawClientUrl: string | undefined, isProduction: boolean): string[] {
  const explicit = (rawClientUrl || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (isProduction) {
    // Production requires explicit CLIENT_URL origins — never implicitly allow localhost.
    return Array.from(new Set(explicit));
  }

  return Array.from(new Set([...DEV_DEFAULT_ORIGINS, ...explicit]));
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = source.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const rawJwtSecret = source.JWT_SECRET?.trim() || '';

  if (isProduction) {
    if (!rawJwtSecret || PLACEHOLDER_JWT_SECRETS.has(rawJwtSecret) || rawJwtSecret.length < 32) {
      throw new Error(
        'In production, JWT_SECRET must be set to a strong non-placeholder value of at least 32 characters.'
      );
    }
  } else if (!rawJwtSecret) {
    console.warn(
      '[config] Warning: JWT_SECRET is not set. Using a development-only fallback secret.'
    );
  }

  const allowedOrigins = parseOrigins(source.CLIENT_URL, isProduction);
  if (isProduction && allowedOrigins.length === 0) {
    throw new Error('In production, CLIENT_URL must explicitly list allowed frontend origin(s).');
  }

  const sessionTtlHours = parsePositiveInt(source.SESSION_TTL_HOURS, 8);
  const sessionTtlSeconds = sessionTtlHours * 60 * 60;

  return {
    nodeEnv,
    isProduction,
    port: parsePositiveInt(source.PORT, 5000),
    mongoUri: source.MONGO_URI || 'mongodb://localhost:27017/billmitra',
    jwtSecret: rawJwtSecret || 'billmitra_dev_secret_change_me',
    jwtIssuer: source.JWT_ISSUER?.trim() || 'billmitra-api',
    jwtAudience: source.JWT_AUDIENCE?.trim() || 'billmitra-client',
    sessionTtlHours,
    sessionTtlSeconds,
    sessionTtlMs: sessionTtlSeconds * 1000,
    cookieName: isProduction ? '__Host-billmitra_session' : 'billmitra_session',
    cookieSecure: isProduction,
    cookieSameSite: 'lax',
    csrfHeaderName: 'x-billmitra-csrf',
    allowedOrigins,
    authRateLimitWindowMs: parsePositiveInt(source.AUTH_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    authRateLimitMaxPerIp: parsePositiveInt(source.AUTH_RATE_LIMIT_MAX_IP, 30),
    authRateLimitMaxPerAccount: parsePositiveInt(source.AUTH_RATE_LIMIT_MAX_ACCOUNT, 10),
    trustProxy: isProduction ? 1 : false,
  };
}

export const env: AppConfig = loadConfig(process.env);
