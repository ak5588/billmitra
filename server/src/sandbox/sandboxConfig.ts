import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import type { AppConfig } from '../config/env';
import type { IssuanceControlConfig } from '../domain/documents/issuance/issuanceControl';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);
const FORBIDDEN_DB_NAMES = new Set(['billmitra', 'admin', 'local', 'config', 'prod', 'production']);

export interface SandboxRuntimeConfig {
  appConfig: AppConfig;
  bindHost: string;
  dbName: string;
  issuanceControl: IssuanceControlConfig;
  sequencePrefixes: {
    invoice: string;
    quotation: string;
    challan: string;
  };
}

function extractMongoDbName(uri: string): string | null {
  try {
    const parsed = new URL(uri);
    const raw = parsed.pathname.replace(/^\/+/, '').split('/')[0].trim();
    return raw || null;
  } catch {
    return null;
  }
}

function assertLoopbackOrigin(origin: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error(`Invalid ${label} URL in sandbox configuration.`);
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `Sandbox ${label} must use a loopback host (127.0.0.1, ::1, or localhost). Received "${parsed.hostname}".`
    );
  }
  return origin.replace(/\/+$/, '');
}

/**
 * Loads and strictly validates isolated local sandbox configuration.
 * NEVER reads server/.env, NEVER falls back to billmitra, and refuses to start
 * in production or on non-loopback network bindings.
 */
export function loadSandboxConfig(options?: {
  sourceEnv?: NodeJS.ProcessEnv;
  envFilePath?: string;
}): SandboxRuntimeConfig {
  let envMap: NodeJS.ProcessEnv = options?.sourceEnv ? { ...options.sourceEnv } : {};

  if (!options?.sourceEnv) {
    const envPath =
      options?.envFilePath || path.resolve(__dirname, '../../.env.sandbox');
    if (fs.existsSync(envPath)) {
      const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
      envMap = { ...parsed };
    }
    // Respect explicit NODE_ENV from parent shell (e.g. block NODE_ENV=production!).
    if (process.env.NODE_ENV) {
      envMap.NODE_ENV = process.env.NODE_ENV;
    }
  }

  const nodeEnv = (envMap.NODE_ENV || 'development').trim().toLowerCase();
  if (nodeEnv === 'production') {
    throw new Error('BillMitra sandbox runtime is strictly forbidden in NODE_ENV=production.');
  }

  const bindHost = (envMap.SANDBOX_HOST || '127.0.0.1').trim();
  if (!LOOPBACK_HOSTS.has(bindHost)) {
    throw new Error(
      `BillMitra sandbox must bind strictly to a loopback host (127.0.0.1 / ::1). Refusing "${bindHost}".`
    );
  }

  const mongoUri = (envMap.SANDBOX_MONGO_URI || '').trim();
  if (!mongoUri) {
    throw new Error(
      'SANDBOX_MONGO_URI is required. Copy server/.env.sandbox.example to server/.env.sandbox and configure an isolated sandbox database.'
    );
  }

  const dbName = extractMongoDbName(mongoUri);
  if (!dbName || FORBIDDEN_DB_NAMES.has(dbName.toLowerCase()) || !/sandbox/i.test(dbName)) {
    throw new Error(
      `Refusing unsafe sandbox database "${dbName || '<missing>'}". Sandbox database name MUST contain "sandbox" and MUST NOT match "billmitra".`
    );
  }

  const jwtSecret = (envMap.SANDBOX_JWT_SECRET || '').trim();
  if (!jwtSecret || jwtSecret.length < 32 || /change_me|replace_with/i.test(jwtSecret)) {
    throw new Error(
      'SANDBOX_JWT_SECRET must be set to a unique non-placeholder secret of at least 32 characters (different from server/.env).'
    );
  }

  const apiPort = Number(envMap.SANDBOX_PORT || '5100');
  if (!Number.isInteger(apiPort) || apiPort < 1024 || apiPort > 65535 || apiPort === 5000) {
    throw new Error(
      `SANDBOX_PORT must be a non-default port between 1024 and 65535 (cannot be normal API port 5000).`
    );
  }

  const clientOriginRaw = (envMap.SANDBOX_CLIENT_ORIGIN || 'http://127.0.0.1:3100').trim();
  const clientOrigin = assertLoopbackOrigin(clientOriginRaw, 'SANDBOX_CLIENT_ORIGIN');
  if (new URL(clientOrigin).port === '3000') {
    throw new Error('SANDBOX_CLIENT_ORIGIN must not reuse the normal development port 3000.');
  }

  const sessionTtlHours = 8;
  const sessionTtlSeconds = sessionTtlHours * 60 * 60;

  return {
    bindHost,
    dbName,
    appConfig: {
      nodeEnv: 'development',
      isProduction: false,
      port: apiPort,
      mongoUri,
      jwtSecret,
      jwtIssuer: 'billmitra-sandbox-api',
      jwtAudience: 'billmitra-sandbox-client',
      sessionTtlHours,
      sessionTtlSeconds,
      sessionTtlMs: sessionTtlSeconds * 1000,
      cookieName: 'billmitra_sandbox_session',
      cookieSecure: false,
      cookieSameSite: 'lax',
      csrfHeaderName: 'x-billmitra-csrf',
      allowedOrigins: [clientOrigin, 'http://localhost:3100'],
      authRateLimitWindowMs: 15 * 60 * 1000,
      authRateLimitMaxPerIp: 100,
      authRateLimitMaxPerAccount: 30,
      trustProxy: false,
    },
    issuanceControl: {
      realIssuanceEnabled: true,
      documentIssuance: {
        gstInvoice: true,
        nonGstInvoice: true,
        quotation: true,
        challan: true,
      },
      sandboxMode: true,
    },
    sequencePrefixes: {
      invoice: 'TINV',
      quotation: 'TQT',
      challan: 'TDC',
    },
  };
}
