import mongoose from 'mongoose';
import { createApp } from '../app';
import { resolveAssignedTemplateVersion } from '../services/templateAssignmentService';
import { loadSandboxConfig } from './sandboxConfig';

/**
 * Isolated local-only sandbox server entrypoint (`npm run sandbox:dev`).
 *
 * Security guarantees:
 * - Strictly refuses NODE_ENV=production.
 * - Strictly refuses non-loopback bindings and non-sandbox database names.
 * - Uses separate cookie name (billmitra_sandbox_session) and separate JWT secret.
 * - Marks every PDF page with unremovable "TEST DOCUMENT — NOT FOR BUSINESS USE".
 * - NEVER imported by server/src/server.ts or production build entrypoints.
 */
async function startSandboxServer() {
  const cfg = loadSandboxConfig();

  await mongoose.connect(cfg.appConfig.mongoUri);
  const actualDb = mongoose.connection.db?.databaseName || '';
  if (actualDb !== cfg.dbName || !/sandbox/i.test(actualDb) || actualDb === 'billmitra') {
    await mongoose.disconnect();
    throw new Error(`Connected database safety check failed for "${actualDb}". Aborting.`);
  }

  const app = createApp({
    config: cfg.appConfig,
    issuanceDeps: {
      realIssuanceEnabled: true,
      issuanceControl: cfg.issuanceControl,
      sandboxMode: true,
      sequencePrefixOverride: cfg.sequencePrefixes,
      templateResolver: resolveAssignedTemplateVersion,
    },
  });

  const server = app.listen(cfg.appConfig.port, cfg.bindHost, () => {
    console.log('==========================================================');
    console.log('  BILLMITRA LOCAL SANDBOX — TEST MODE ONLY');
    console.log(`  API      : http://${cfg.bindHost}:${cfg.appConfig.port}`);
    console.log(`  Database : ${actualDb} (normal "billmitra" untouched)`);
    console.log(`  Cookie   : ${cfg.appConfig.cookieName}`);
    console.log(`  Prefixes : ${cfg.sequencePrefixes.invoice} / ${cfg.sequencePrefixes.quotation} / ${cfg.sequencePrefixes.challan}`);
    console.log('  Warning  : All PDFs are permanently marked TEST DOCUMENT.');
    console.log('==========================================================');
  });

  const shutdown = () => {
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startSandboxServer().catch((err) => {
  console.error('[sandbox:server] Startup blocked:', err instanceof Error ? err.message : err);
  process.exit(1);
});
