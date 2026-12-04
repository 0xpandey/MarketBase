import mongoose from 'mongoose';

/**
 * Executes `workFn(session)` inside a MongoDB multi-document ACID transaction.
 * Requires MongoDB configured as a replica set (e.g., local rs0).
 * Automatically aborts and rolls back uncommitted writes if `workFn` throws.
 *
 * @template T
 * @param {(session: import('mongoose').ClientSession) => Promise<T>} workFn
 * @returns {Promise<T>}
 */
export async function runInTransaction(workFn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
