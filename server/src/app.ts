import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppConfig, env } from './config/env';
import { errorHandler } from './middlewares/errorHandler';
import { createOriginGuard } from './middlewares/originGuard';
import { HttpError } from './utils/httpError';
import { createLegacyAuthRouter } from './routes/auth';
import { createV2AuthRouter } from './routes/v2/auth';
import { createV2AdminRouter } from './routes/v2/admin';
import { createV2BusinessRouter } from './routes/v2/business';
import { createV2AssetsRouter } from './routes/v2/assets';
import { createV2CustomersRouter } from './routes/v2/customers';
import { createV2ItemsRouter } from './routes/v2/items';
import { createV2DocumentsRouter } from './routes/v2/documents';
import { createV2TemplatesAdminRouter } from './routes/v2/templates';
import { resolveAssignedTemplateVersion } from './services/templateAssignmentService';
import { createLegacyInvoiceRouter } from './routes/invoice';
import type { IssuanceDependencies } from './types/document';

export interface CreateAppOptions {
  config?: AppConfig;
  /** Internal server/test-only seam. Never populated from HTTP requests. */
  issuanceDeps?: IssuanceDependencies;
  configureRoutes?: (app: express.Express, config: AppConfig) => void;
}

export function createApp(options: CreateAppOptions = {}) {
  const config = options.config || env;
  const app = express();

  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      // API serves JSON/image/PDF responses; CSP is configured on the frontend host.
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          return callback(null, true);
        }
        if (config.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new HttpError(403, 'Origin is not allowed by CORS.', 'CORS_REJECTED'));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-BillMitra-CSRF', 'Idempotency-Key'],
      credentials: true,
    })
  );

  app.use(cookieParser());

  // CSRF & exact-origin protection on all state-changing routes (before body parsing).
  app.use(createOriginGuard(config));

  // Route-scoped higher JSON body limit ONLY for branding asset uploads (2 MiB decoded ≈ 2.7 MiB base64).
  app.post('/api/v2/admin/businesses/:id/assets', express.json({ limit: '4mb' }));

  // Tight default JSON body limit for all other endpoints.
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({ message: 'BillMitra API Running' });
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Versioned V2 APIs
  app.use('/api/v2/auth', createV2AuthRouter(config));
  app.use('/api/v2/admin', createV2AdminRouter(config));
  app.use('/api/v2/admin', createV2TemplatesAdminRouter(config));
  app.use('/api/v2/business', createV2BusinessRouter(config));
  app.use('/api/v2/assets', createV2AssetsRouter(config));
  app.use('/api/v2/customers', createV2CustomersRouter(config));
  app.use('/api/v2/items', createV2ItemsRouter(config));
  // Real published-template resolver is connected, while realIssuanceEnabled ALWAYS
  // defaults to false until explicit production activation after Phase 7 + GST review.
  app.use(
    '/api/v2/documents',
    createV2DocumentsRouter(config, {
      realIssuanceEnabled: false,
      templateResolver: resolveAssignedTemplateVersion,
      ...options.issuanceDeps,
    })
  );

  // Hardened legacy routes (no signup, no query tokens, no Bearer bypass, legacy invoices disabled)
  app.use('/auth', createLegacyAuthRouter(config));
  app.use('/invoice', createLegacyInvoiceRouter(config));

  if (options.configureRoutes) {
    options.configureRoutes(app, config);
  }

  app.use((_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Route not found.' });
  });

  app.use(errorHandler);

  return app;
}
