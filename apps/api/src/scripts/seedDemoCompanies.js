import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDB, disconnectDB } from '../config/db.js';
import { initEnv } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import {
  ensureDemoCompanies,
  resetDemoCompanies,
} from '../modules/companies/demoCompanies.seed.js';

/**
 * CLI runner to initialize or reset the 10 MarketPulse / NexusERP demo companies
 * without deleting unrelated CRM user data.
 *
 * Usage:
 *   node apps/api/src/scripts/seedDemoCompanies.js
 *   node apps/api/src/scripts/seedDemoCompanies.js --reset
 */
export async function runSeedDemoCompanies({ reset = false, logger } = {}) {
  if (reset) {
    return resetDemoCompanies({ logger });
  }
  return ensureDemoCompanies({ logger });
}

const __filename = fileURLToPath(import.meta.url);
const isDirectExecution =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  let logger;
  const reset = process.argv.includes('--reset');
  try {
    const envConfig = initEnv();
    logger = createLogger(envConfig);
    await connectDB(envConfig.mongoUri, logger);
    await runSeedDemoCompanies({ reset, logger });
  } catch (err) {
    const safeMessage = err instanceof Error ? err.message : 'Demo companies seed failed.';
    if (logger) {
      logger.error({ code: err?.code || 'DEMO_SEED_ERROR' }, safeMessage);
    } else {
      console.error(`Demo companies seed error: ${safeMessage}`);
    }
    process.exitCode = 1;
  } finally {
    await disconnectDB(logger);
  }
}
