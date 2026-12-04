import { getDbStatus, isDbConnected } from '../../config/db.js';
import { AppError } from '../../shared/AppError.js';
import { sendSuccess } from '../../shared/response.js';

/**
 * Returns API and MongoDB connection health status.
 * Responds with 503 if MongoDB is not connected.
 *
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export function getHealth(_req, res) {
  const db = getDbStatus();

  if (!isDbConnected()) {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Database connection is unavailable.', [
      { status: 'degraded', db },
    ]);
  }

  return sendSuccess(res, 200, {
    status: 'ok',
    db,
    uptime: Number(process.uptime().toFixed(2)),
    timestamp: new Date().toISOString(),
  });
}
