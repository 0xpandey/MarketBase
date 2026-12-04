import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import { recalculateCompanyIntentForUser } from './intent.service.js';

export const intentController = {
  recalculate: asyncHandler(async (req, res) => {
    const result = await recalculateCompanyIntentForUser(req.user, req.params.id);
    return sendSuccess(res, 200, result);
  }),
};
