import mongoose from 'mongoose';
import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { runInTransaction } from '../../shared/transaction.js';
import { Activity } from '../activities/activity.model.js';
import { assertCompanyAccess } from '../auth/authorization.policy.js';
import { Company } from '../companies/company.model.js';
import { clampIntentScore, classifyIntentLevel } from './intent.rules.js';

function toObjectId(id) {
  return new mongoose.Types.ObjectId(assertValidObjectId(id, 'id'));
}

/**
 * Deterministically recalculates a company's intentScore and intentLevel from all
 * stored Activity records and persists the result to Company.
 *
 * @param {string | import('mongoose').Types.ObjectId} companyId
 * @param {{ session?: import('mongoose').ClientSession, lastActivityAt?: Date | null }} [options]
 * @returns {Promise<{ intentScore: number, intentLevel: string, lastActivityAt: Date | null, rawScore: number }>}
 */
export async function recalculateCompanyScore(
  companyId,
  { session = undefined, lastActivityAt = undefined } = {}
) {
  const objectId = companyId instanceof mongoose.Types.ObjectId ? companyId : toObjectId(companyId);

  const agg = Activity.aggregate([
    { $match: { company: objectId } },
    {
      $group: {
        _id: '$company',
        rawScore: { $sum: '$pointsAwarded' },
        latestOccurredAt: { $max: '$occurredAt' },
      },
    },
  ]);

  if (session) {
    agg.session(session);
  }

  const [summary] = await agg;
  const rawScore = summary?.rawScore ?? 0;
  const intentScore = clampIntentScore(rawScore);
  const intentLevel = classifyIntentLevel(intentScore);
  const resolvedLastActivityAt =
    lastActivityAt !== undefined ? lastActivityAt : summary?.latestOccurredAt || null;

  const updateFields = {
    intentScore,
    intentLevel,
  };
  if (resolvedLastActivityAt !== undefined) {
    updateFields.lastActivityAt = resolvedLastActivityAt;
  }

  const updated = await Company.findByIdAndUpdate(
    objectId,
    { $set: updateFields },
    { returnDocument: 'after', session }
  );

  if (!updated) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Company not found.');
  }

  return {
    intentScore: updated.intentScore,
    intentLevel: updated.intentLevel,
    lastActivityAt: updated.lastActivityAt,
    rawScore,
  };
}

/**
 * Authorized manual intent recalculation for Admin and Sales Manager.
 *
 * @param {{ id: string, role: string, isActive: boolean }} actor
 * @param {string} companyId
 */
export async function recalculateCompanyIntentForUser(actor, companyId) {
  const objectId = toObjectId(companyId);

  return runInTransaction(async (session) => {
    const company = await Company.findOne({ _id: objectId, isArchived: false }).session(session);
    assertCompanyAccess(actor, company, { action: 'read' });

    const result = await recalculateCompanyScore(objectId, { session });
    return {
      intentScore: result.intentScore,
      intentLevel: result.intentLevel,
      lastActivityAt: result.lastActivityAt,
    };
  });
}
