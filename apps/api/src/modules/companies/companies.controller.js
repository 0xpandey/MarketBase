import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  archiveCompany,
  createCompany,
  getCompanyById,
  listCompanies,
  updateCompany,
} from './companies.service.js';

export const companiesController = {
  list: asyncHandler(async (req, res) => {
    const result = await listCompanies(req.user, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),

  getById: asyncHandler(async (req, res) => {
    const company = await getCompanyById(req.user, req.params.id);
    return sendSuccess(res, 200, { company });
  }),

  create: asyncHandler(async (req, res) => {
    const company = await createCompany(req.user, req.validatedBody);
    return sendSuccess(res, 201, { company });
  }),

  update: asyncHandler(async (req, res) => {
    const company = await updateCompany(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { company });
  }),

  archive: asyncHandler(async (req, res) => {
    const company = await archiveCompany(req.user, req.params.id);
    return sendSuccess(res, 200, { company });
  }),
};
