import crypto from 'node:crypto';

/**
 * Assigns a unique requestId (preserving valid incoming X-Request-Id if safe) and echoes it on the response.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export function requestIdMiddleware(req, res, next) {
  const incoming = req.get('X-Request-Id');
  const isValidIncoming =
    typeof incoming === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming);

  const requestId = isValidIncoming ? incoming : `req_${crypto.randomUUID()}`;
  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
