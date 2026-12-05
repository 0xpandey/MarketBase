import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import { createUser, listUsers, updateUser } from './users.service.js';

export const usersController = {
  list: asyncHandler(async (req, res) => {
    const result = await listUsers(req.user, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),

  create: asyncHandler(async (req, res) => {
    const user = await createUser(req.validatedBody);
    return sendSuccess(res, 201, { user });
  }),

  update: asyncHandler(async (req, res) => {
    const user = await updateUser(req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { user });
  }),
};
