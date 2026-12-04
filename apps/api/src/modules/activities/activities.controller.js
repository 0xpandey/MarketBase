import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  ingestActivity,
  listCompanyActivities,
  listDemoCompanies,
} from './activities.service.js';

export const activitiesController = {
  demoCompanies: asyncHandler(async (_req, res) => {
    const companies = await listDemoCompanies();
    return sendSuccess(res, 200, { companies });
  }),

  ingest: asyncHandler(async (req, res) => {
    const result = await ingestActivity(req.validatedBody);
    return sendSuccess(res, result.statusCode, result.data);
  }),

  listForCompany: asyncHandler(async (req, res) => {
    const result = await listCompanyActivities(req.user, req.params.id, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),
};
