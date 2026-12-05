import http from 'node:http';
import { initEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { initSocketServer, setSocketIoInstance } from './socket/socketServer.js';
import { createTaskDueScheduler } from './jobs/taskDueScheduler.js';
import { ensureDemoCompanies } from './modules/companies/demoCompanies.seed.js';

const env = initEnv();
const logger = createLogger({ level: env.logLevel, nodeEnv: env.nodeEnv });

async function startServer() {
  await connectDB(env.mongoUri, logger);
  await ensureDemoCompanies({ logger });

  const app = createApp({ config: env, logger });
  const server = http.createServer(app);
  const io =
    env.jwtAccessSecret && env.csrfSecret
      ? initSocketServer(server, { config: env, logger })
      : null;
  const taskDueScheduler = createTaskDueScheduler({ logger });

  await new Promise((resolve) => {
    server.listen(env.port, resolve);
  });

  taskDueScheduler.start();

  logger.info(
    {
      port: env.port,
      nodeEnv: env.nodeEnv,
      swaggerEnabled: env.swaggerEnabled,
    },
    `MarketPulse API listening on port ${env.port}`
  );

  let isShuttingDown = false;

  const shutdown = async (signal) => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    logger.info({ signal }, 'Graceful shutdown initiated');
    taskDueScheduler.stop();

    if (io) {
      io.close();
      setSocketIoInstance(null);
    }

    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'Error closing HTTP server');
        process.exit(1);
      }

      try {
        await disconnectDB(logger);
        process.exit(0);
      } catch (dbErr) {
        logger.error({ err: dbErr }, 'Error disconnecting from MongoDB');
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.fatal({ err }, 'Failed to start MarketPulse API server');
  process.exit(1);
});
