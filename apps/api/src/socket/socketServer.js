import mongoose from 'mongoose';
import { Server as SocketIOServer } from 'socket.io';
import { ACCESS_TOKEN_COOKIE_NAME } from '../modules/auth/auth.cookies.js';
import { verifyAccessToken } from '../modules/auth/jwt.utils.js';
import { User } from '../modules/users/user.model.js';

export const SOCKET_IO_PATH = '/api/v1/socket.io';

let activeIo = null;
let activeLogger = null;

/**
 * Parses a raw Cookie header into a key/value map without throwing on malformed entries.
 *
 * @param {string | undefined} cookieHeader
 * @returns {Record<string, string>}
 */
export function parseCookieHeader(cookieHeader) {
  const cookies = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) {
      continue;
    }
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }

  return cookies;
}

/**
 * Formats the canonical personal room name for a user.
 *
 * @param {string} userId
 * @returns {string}
 */
export function getUserRoom(userId) {
  return `user:${String(userId)}`;
}

/**
 * Sets the active Socket.IO instance (used by server bootstrap and tests).
 *
 * @param {import('socket.io').Server | null} io
 * @param {import('pino').Logger | null} [logger]
 */
export function setSocketIoInstance(io, logger = null) {
  activeIo = io || null;
  activeLogger = logger || null;
}

/**
 * Returns the active Socket.IO instance if initialized.
 *
 * @returns {import('socket.io').Server | null}
 */
export function getSocketIoInstance() {
  return activeIo;
}

/**
 * Authenticates a Socket.IO handshake using the `mp_access_token` HttpOnly cookie,
 * active-user verification, and `iat <= passwordChangedAt` invalidation.
 *
 * @param {{ jwtAccessSecret: string }} options
 */
export function createSocketAuthMiddleware({ jwtAccessSecret }) {
  return async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake?.headers?.cookie);
      const token = cookies[ACCESS_TOKEN_COOKIE_NAME];

      if (typeof token !== 'string' || !token.trim()) {
        return next(new Error('UNAUTHORIZED'));
      }

      const decoded = verifyAccessToken(token, { secret: jwtAccessSecret });
      if (!mongoose.isValidObjectId(decoded.sub)) {
        return next(new Error('UNAUTHORIZED'));
      }

      const user = await User.findById(decoded.sub);
      if (!user || user.isActive !== true) {
        return next(new Error('UNAUTHORIZED'));
      }

      if (user.passwordChangedAt) {
        const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
        if (decoded.iat <= changedAtSec) {
          return next(new Error('TOKEN_INVALIDATED'));
        }
      }

      socket.data.user = Object.freeze({
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      });

      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  };
}

/**
 * Attaches Socket.IO to the existing HTTP server with strict origin allowlist,
 * cookie-based handshake auth, and recipient-only `user:${userId}` rooms.
 *
 * @param {import('node:http').Server} httpServer
 * @param {{
 *   config: { corsOrigins: string[], jwtAccessSecret: string },
 *   logger?: import('pino').Logger
 * }} options
 * @returns {import('socket.io').Server}
 */
export function initSocketServer(httpServer, { config, logger } = {}) {
  const allowedOrigins =
    Array.isArray(config?.authAllowedOrigins) && config.authAllowedOrigins.length > 0
      ? config.authAllowedOrigins
      : config?.corsOrigins || [];
  const allowlist = new Set(allowedOrigins);

  const io = new SocketIOServer(httpServer, {
    path: SOCKET_IO_PATH,
    cors: {
      origin(origin, callback) {
        if (!origin || allowlist.has(origin)) {
          return callback(null, true);
        }
        return callback(new Error('CORS_ORIGIN_DENIED'));
      },
      credentials: true,
      methods: ['GET', 'POST'],
    },
  });

  io.use(createSocketAuthMiddleware({ jwtAccessSecret: config.jwtAccessSecret }));

  io.on('connection', (socket) => {
    const userId = socket.data?.user?.id;
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    const personalRoom = getUserRoom(userId);
    socket.join(personalRoom);

    const rejectRoomMutation = (_payload, ack) => {
      const errorPayload = {
        code: 'FORBIDDEN',
        message: 'Arbitrary room subscriptions are not permitted.',
      };
      if (typeof ack === 'function') {
        ack(errorPayload);
      } else {
        socket.emit('error', errorPayload);
      }
    };

    socket.on('join', rejectRoomMutation);
    socket.on('subscribe', rejectRoomMutation);
    socket.on('room:join', rejectRoomMutation);
  });

  setSocketIoInstance(io, logger || null);
  return io;
}

/**
 * Safely emits `notification:new` to a single recipient's personal room after DB persistence.
 * Never throws or rolls back committed writes if Socket.IO delivery fails.
 *
 * @param {string} recipientId
 * @param {{
 *   id: string,
 *   type: string,
 *   title: string,
 *   message: string,
 *   entityType?: string | null,
 *   entityId?: string | null,
 *   createdAt: string | Date
 * }} payload
 */
export function emitNotificationToUser(recipientId, payload) {
  if (!activeIo || !recipientId) {
    return false;
  }

  try {
    activeIo.to(getUserRoom(recipientId)).emit('notification:new', {
      id: String(payload.id),
      type: payload.type,
      title: payload.title,
      message: payload.message,
      entityType: payload.entityType ?? null,
      entityId: payload.entityId ? String(payload.entityId) : null,
      createdAt:
        payload.createdAt instanceof Date
          ? payload.createdAt.toISOString()
          : payload.createdAt,
    });
    return true;
  } catch (err) {
    activeLogger?.warn({ err, recipientId }, 'Failed to emit notification:new via Socket.IO');
    return false;
  }
}

/**
 * Safely emits `notification:unread_count` to a single recipient's personal room.
 *
 * @param {string} recipientId
 * @param {number} count
 */
export function emitUnreadCountToUser(recipientId, count) {
  if (!activeIo || !recipientId) {
    return false;
  }

  try {
    activeIo.to(getUserRoom(recipientId)).emit('notification:unread_count', {
      count: Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0,
    });
    return true;
  } catch (err) {
    activeLogger?.warn(
      { err, recipientId },
      'Failed to emit notification:unread_count via Socket.IO'
    );
    return false;
  }
}
