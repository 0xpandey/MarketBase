import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../../src/config/db.js';

/**
 * Verifies the active Mongoose connection targets an isolated *_test database
 * before allowing any destructive test cleanup.
 */
export function assertIsolatedTestDb() {
  const dbName = mongoose.connection?.name || '';
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing destructive test operation on non-test database "${dbName}". Expected *_test.`
    );
  }
}

/**
 * Connects to the isolated test database.
 *
 * @param {string} mongoTestUri
 */
export async function connectTestDb(mongoTestUri) {
  await connectDB(mongoTestUri);
  assertIsolatedTestDb();
}

/**
 * Disconnects from the isolated test database.
 */
export async function disconnectTestDb() {
  await disconnectDB();
}
