/**
 * Sends a standardized MarketPulse API success envelope.
 *
 * @param {import('express').Response} res
 * @param {number} statusCode
 * @param {unknown} data
 * @param {Record<string, unknown>} [meta]
 */
export function sendSuccess(res, statusCode, data, meta = undefined) {
  const payload = {
    success: true,
    data,
  };

  if (meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}
