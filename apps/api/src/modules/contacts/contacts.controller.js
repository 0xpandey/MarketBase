import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  archiveContact,
  createContact,
  listContacts,
  setPrimaryContact,
  updateContact,
} from './contacts.service.js';

export const contactsController = {
  list: asyncHandler(async (req, res) => {
    const result = await listContacts(req.user, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),

  create: asyncHandler(async (req, res) => {
    const contact = await createContact(req.user, req.validatedBody);
    return sendSuccess(res, 201, { contact });
  }),

  update: asyncHandler(async (req, res) => {
    const contact = await updateContact(req.user, req.params.id, req.validatedBody);
    return sendSuccess(res, 200, { contact });
  }),

  setPrimary: asyncHandler(async (req, res) => {
    const contact = await setPrimaryContact(req.user, req.params.id);
    return sendSuccess(res, 200, { contact });
  }),

  archive: asyncHandler(async (req, res) => {
    const contact = await archiveContact(req.user, req.params.id);
    return sendSuccess(res, 200, { contact });
  }),
};
