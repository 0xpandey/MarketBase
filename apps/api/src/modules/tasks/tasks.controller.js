import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  completeTask,
  createTask,
  deleteTask,
  getTaskById,
  listTasks,
  updateTask,
} from './tasks.service.js';

export const tasksController = {
  list: asyncHandler(async (req, res) => {
    const result = await listTasks(req.user, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),

  getById: asyncHandler(async (req, res) => {
    const task = await getTaskById(req.user, req.params.id);
    return sendSuccess(res, 200, { task });
  }),

  create: asyncHandler(async (req, res) => {
    const task = await createTask(req.user, req.validatedBody);
    return sendSuccess(res, 201, { task });
  }),

  update: asyncHandler(async (req, res) => {
    const task = await updateTask(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { task });
  }),

  complete: asyncHandler(async (req, res) => {
    const task = await completeTask(req.user, req.params.id);
    return sendSuccess(res, 200, { task });
  }),

  remove: asyncHandler(async (req, res) => {
    await deleteTask(req.user, req.params.id);
    return res.status(204).send();
  }),
};
