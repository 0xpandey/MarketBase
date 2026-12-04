import mongoose from 'mongoose';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Returns a human-readable Mongoose connection state label.
 *
 * @returns {string}
 */
export function getDbStatus() {
  return READY_STATE_LABELS[mongoose.connection.readyState] || 'unknown';
}

/**
 * Returns true when Mongoose has an active primary connection.
 *
 * @returns {boolean}
 */
export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

/**
 * Connects Mongoose to MongoDB without logging credentials or raw connection URIs.
 *
 * @param {string} uri
 * @param {import('pino').Logger} [logger]
 * @returns {Promise<typeof mongoose>}
 */
export async function connectDB(uri, logger) {
  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });

  if (logger) {
    logger.info(
      {
        dbName: mongoose.connection.name,
        host: mongoose.connection.host,
      },
      'Connected to MongoDB'
    );
  }

  return mongoose;
}

/**
 * Gracefully closes the Mongoose connection.
 *
 * @param {import('pino').Logger} [logger]
 * @returns {Promise<void>}
 */
export async function disconnectDB(logger) {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();

  if (logger) {
    logger.info('Disconnected from MongoDB');
  }
}
