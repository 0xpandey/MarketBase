import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  archiveLead,
  attributeLeadCampaign,
  createLead,
  getLeadById,
  linkLeadCompany,
  listLeads,
  transitionLeadStatus,
  updateLead,
} from './leads.service.js';

export const leadsController = {
  list: asyncHandler(async (req, res) => {
    const result = await listLeads(req.user, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),

  getById: asyncHandler(async (req, res) => {
    const lead = await getLeadById(req.user, req.params.id);
    return sendSuccess(res, 200, { lead });
  }),

  create: asyncHandler(async (req, res) => {
    const lead = await createLead(req.user, req.validatedBody);
    return sendSuccess(res, 201, { lead });
  }),

  update: asyncHandler(async (req, res) => {
    const lead = await updateLead(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { lead });
  }),

  updateStatus: asyncHandler(async (req, res) => {
    const lead = await transitionLeadStatus(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { lead });
  }),

  linkCompany: asyncHandler(async (req, res) => {
    const lead = await linkLeadCompany(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { lead });
  }),

  attributeCampaign: asyncHandler(async (req, res) => {
    const lead = await attributeLeadCampaign(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { lead });
  }),

  archive: asyncHandler(async (req, res) => {
    const lead = await archiveLead(req.user, req.params.id);
    return sendSuccess(res, 200, { lead });
  }),
};
