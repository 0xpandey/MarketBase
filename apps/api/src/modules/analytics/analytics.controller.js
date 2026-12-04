import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  getCampaignsAnalytics,
  getIntentAnalytics,
  getLeadsAnalytics,
  getOverviewAnalytics,
  getRecentActivitiesAnalytics,
} from './analytics.service.js';

export const analyticsController = {
  overview: asyncHandler(async (req, res) => {
    const data = await getOverviewAnalytics(req.user, req.validatedQuery);
    return sendSuccess(res, 200, data);
  }),

  leads: asyncHandler(async (req, res) => {
    const data = await getLeadsAnalytics(req.user, req.validatedQuery);
    return sendSuccess(res, 200, data);
  }),

  intent: asyncHandler(async (req, res) => {
    const data = await getIntentAnalytics(req.user, req.validatedQuery);
    return sendSuccess(res, 200, data);
  }),

  campaigns: asyncHandler(async (req, res) => {
    const data = await getCampaignsAnalytics(req.user, req.validatedQuery);
    return sendSuccess(res, 200, data);
  }),

  activities: asyncHandler(async (req, res) => {
    const result = await getRecentActivitiesAnalytics(req.user, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),
};
