import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  createCampaign,
  enrollCampaignAccounts,
  getCampaignById,
  getCampaignMetrics,
  listAttributionCandidates,
  listCampaignAccounts,
  listCampaigns,
  removeCampaignAccount,
  transitionCampaignStatus,
  updateCampaign,
  updateCampaignAccountStatus,
} from './campaigns.service.js';

export const campaignsController = {
  list: asyncHandler(async (req, res) => {
    const result = await listCampaigns(req.user, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),

  create: asyncHandler(async (req, res) => {
    const campaign = await createCampaign(req.user, req.validatedBody);
    return sendSuccess(res, 201, { campaign });
  }),

  getById: asyncHandler(async (req, res) => {
    const result = await getCampaignById(req.user, req.params.id);
    return sendSuccess(res, 200, result);
  }),

  getMetrics: asyncHandler(async (req, res) => {
    const result = await getCampaignMetrics(req.user, req.params.id);
    return sendSuccess(res, 200, result);
  }),

  update: asyncHandler(async (req, res) => {
    const campaign = await updateCampaign(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { campaign });
  }),

  updateStatus: asyncHandler(async (req, res) => {
    const campaign = await transitionCampaignStatus(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { campaign });
  }),

  listAccounts: asyncHandler(async (req, res) => {
    const result = await listCampaignAccounts(req.user, req.params.id, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),

  enrollAccounts: asyncHandler(async (req, res) => {
    const enrollment = await enrollCampaignAccounts(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { enrollment });
  }),

  updateAccountStatus: asyncHandler(async (req, res) => {
    const account = await updateCampaignAccountStatus(
      req.user,
      req.params.id,
      req.params.companyId,
      req.validatedBody
    );
    return sendSuccess(res, 200, { account });
  }),

  removeAccount: asyncHandler(async (req, res) => {
    const result = await removeCampaignAccount(req.user, req.params.id, req.params.companyId);
    return sendSuccess(res, 200, result);
  }),

  listAttributionCandidates: asyncHandler(async (req, res) => {
    const result = await listAttributionCandidates(req.user, req.params.id, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),
};
