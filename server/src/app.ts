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
import { createLegacyInvoiceRouter } from './routes/invoice';

export interface CreateAppOptions {
  config?: AppConfig;
  configureRoutes?: (app: express.Express, config: AppConfig) => void;
}

export function createApp(options: CreateAppOptions = {}) {
  const config = options.config || env;
  const app = express();

  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      // API serves JSON/PDF responses; CSP is configured on the frontend host.
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Non-browser requests without Origin pass CORS; state-changing mutations
        // are still strictly checked by originGuard.
        if (!origin) {
          return callback(null, true);
        }
        if (config.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new HttpError(403, 'Origin is not allowed by CORS.', 'CORS_REJECTED'));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-BillMitra-CSRF'],
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // CSRF & exact-origin protection on all state-changing routes (including login & legacy).
  app.use(createOriginGuard(config));

  app.get('/', (_req, res) => {
    res.json({ message: 'BillMitra API Running' });
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Versioned V2 APIs
  app.use('/api/v2/auth', createV2AuthRouter(config));

  // Hardened legacy routes (no signup, no query tokens, no Bearer bypass)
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
