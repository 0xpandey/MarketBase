import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { createCorsMiddleware } from './config/cors.js';
import { createHttpLogger, createLogger } from './config/logger.js';
import { openApiSpec } from './config/swagger.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAuthRoutes } from './modules/auth/auth.routes.js';
import { createUserRoutes } from './modules/users/users.routes.js';
import { createActivityRoutes } from './modules/activities/activities.routes.js';
import { createCompanyRoutes } from './modules/companies/companies.routes.js';
import { createContactRoutes } from './modules/contacts/contacts.routes.js';
import { createLeadRoutes } from './modules/leads/leads.routes.js';
import { createCampaignRoutes } from './modules/campaigns/campaigns.routes.js';
import { createAnalyticsRoutes } from './modules/analytics/analytics.routes.js';
import { createTaskRoutes } from './modules/tasks/tasks.routes.js';
import { createNotificationRoutes } from './modules/notifications/notifications.routes.js';
import { createAiRoutes } from './modules/ai/ai.routes.js';
import healthRoutes from './modules/health/health.routes.js';

/**
 * Builds and configures the Express application without binding to a network port.
 *
 * @param {{
 *   config: {
 *     nodeEnv: string,
 *     isProduction: boolean,
 *     corsOrigins: string[],
 *     logLevel: string,
 *     swaggerEnabled: boolean
 *   },
 *   logger?: import('pino').Logger
 * }} options
 * @returns {import('express').Express}
 */
export function createApp({ config, logger } = {}) {
  if (!config) {
    throw new Error('createApp requires a validated config object.');
  }

  const appLogger =
    logger || createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });

  const app = express();
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(createHttpLogger(appLogger));
  app.use(helmet());
  app.use('/api/v1/activities/ingest', express.json({ limit: '16kb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  // Public ERP demo ingestion routes: allow ERP origin with credentials: false.
  app.use(
    '/api/v1/activities',
    createCorsMiddleware(config.corsOrigins, { credentials: false }),
    createActivityRoutes({ config })
  );

  // CRM & authenticated routes: allow only trusted CRM origins with credentials: true.
  const crmAllowedOrigins =
    Array.isArray(config.authAllowedOrigins) && config.authAllowedOrigins.length > 0
      ? config.authAllowedOrigins
      : config.corsOrigins;
  app.use(createCorsMiddleware(crmAllowedOrigins, { credentials: true }));

  if (config.swaggerEnabled) {
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  }

  app.use('/api/v1/health', healthRoutes);

  if (config.jwtAccessSecret && config.csrfSecret) {
    app.use('/api/v1/auth', createAuthRoutes({ config }));
    app.use('/api/v1/users', createUserRoutes({ config }));
    app.use('/api/v1/companies', createCompanyRoutes({ config }));
    app.use('/api/v1/contacts', createContactRoutes({ config }));
    app.use('/api/v1/leads', createLeadRoutes({ config }));
    app.use('/api/v1/campaigns', createCampaignRoutes({ config }));
    app.use('/api/v1/analytics', createAnalyticsRoutes({ config }));
    app.use('/api/v1/tasks', createTaskRoutes({ config }));
    app.use('/api/v1/notifications', createNotificationRoutes({ config }));
    app.use('/api/v1/ai', createAiRoutes({ config }));
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger: appLogger, isProduction: config.isProduction }));

  return app;
}
