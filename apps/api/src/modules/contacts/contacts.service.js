import mongoose from 'mongoose';
import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { runInTransaction } from '../../shared/transaction.js';
import {
  assertCompanyAccess,
  assertContactAccess,
  assertNoOwnershipEscalation,
} from '../auth/authorization.policy.js';
import { Company } from '../companies/company.model.js';
import { USER_ROLES, User } from '../users/user.model.js';
import { Contact } from './contact.model.js';
import { ALLOWED_CONTACT_SORT_FIELDS } from './contacts.validation.js';

const PERMITTED_OWNER_ROLES = new Set([
  USER_ROLES.ADMIN,
  USER_ROLES.SALES_MANAGER,
  USER_ROLES.SALES_REP,
]);

function toObjectId(id) {
  return new mongoose.Types.ObjectId(assertValidObjectId(id, 'id'));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function findValidOwner(userId) {
  const user = await User.findById(userId).select('_id name email role isActive').lean();

  if (!user || user.isActive !== true || !PERMITTED_OWNER_ROLES.has(user.role)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Contact owner must be an active Admin, Sales Manager, or Sales Representative.',
      [
        {
          field: 'owner',
          message:
            'Contact owner must be an active Admin, Sales Manager, or Sales Representative.',
        },
      ]
    );
  }

  return user;
}

async function enrichContacts(contactDocs) {
  if (!Array.isArray(contactDocs) || contactDocs.length === 0) {
    return [];
  }

  const plainContacts = contactDocs.map((doc) =>
    typeof doc.toObject === 'function' ? doc.toObject() : { ...doc }
  );

  const companyIds = new Set();
  const ownerIds = new Set();

  for (const contact of plainContacts) {
    if (contact.company) companyIds.add(String(contact.company));
    if (contact.owner) ownerIds.add(String(contact.owner));
  }

  const [companies, owners] = await Promise.all([
    companyIds.size > 0
      ? Company.find({ _id: { $in: [...companyIds] } })
          .select('_id name domain owner isArchived')
          .lean()
      : [],
    ownerIds.size > 0
      ? User.find({ _id: { $in: [...ownerIds] } })
          .select('_id name email role')
          .lean()
      : [],
  ]);

  const companyMap = new Map(companies.map((c) => [String(c._id), c]));
  const ownerMap = new Map(owners.map((u) => [String(u._id), u]));

  return plainContacts.map((contact) => ({
    ...contact,
    id: String(contact._id),
    companySummary: contact.company ? companyMap.get(String(contact.company)) || null : null,
    ownerUser: contact.owner ? ownerMap.get(String(contact.owner)) || null : null,
  }));
}

async function enrichSingleContact(contactDoc) {
  const [enriched] = await enrichContacts([contactDoc]);
  return enriched;
}

/**
 * Lists contacts with RBAC scoping, company filter, search, sorting, and pagination.
 */
export async function listContacts(actor, query) {
  const canViewArchived =
    actor.role === USER_ROLES.ADMIN || actor.role === USER_ROLES.SALES_MANAGER;

  const filter = {};

  if (!(canViewArchived && query.includeArchived)) {
    filter.isArchived = false;
  }

  if (actor.role === USER_ROLES.SALES_REP) {
    const ownedCompanyIds = await Company.find({ owner: toObjectId(actor.id) }).distinct('_id');
    if (query.company) {
      const requestedId = toObjectId(query.company);
      const ownsRequested = ownedCompanyIds.some((id) => String(id) === String(requestedId));
      if (!ownsRequested) {
        return {
          data: { contacts: [] },
          meta: {
            page: query.page,
            limit: query.limit,
            total: 0,
            totalPages: 1,
          },
        };
      }
      filter.company = requestedId;
    } else {
      filter.company = { $in: ownedCompanyIds };
    }
  } else if (query.company) {
    filter.company = toObjectId(query.company);
  }

  if (query.search) {
    const escaped = escapeRegex(query.search);
    const regex = new RegExp(escaped, 'i');
    filter.$or = [
      { firstName: regex },
      { lastName: regex },
      { email: regex },
      { jobTitle: regex },
      {
        $expr: {
          $regexMatch: {
            input: { $concat: ['$firstName', ' ', '$lastName'] },
            regex: escaped,
            options: 'i',
          },
        },
      },
    ];
  }

  const sortSpec = ALLOWED_CONTACT_SORT_FIELDS[query.sort] || { isPrimary: -1, firstName: 1, _id: 1 };
  const skip = (query.page - 1) * query.limit;

  const [contactDocs, total] = await Promise.all([
    Contact.find(filter).sort(sortSpec).skip(skip).limit(query.limit),
    Contact.countDocuments(filter),
  ]);

  const contacts = await enrichContacts(contactDocs);
  const totalPages = total === 0 ? 1 : Math.ceil(total / query.limit);

  return {
    data: { contacts },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

/**
 * Creates a new contact linked to an active, non-archived company.
 */
export async function createContact(actor, payload) {
  const company = await Company.findById(payload.company);
  if (!company) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Company not found.');
  }
  if (company.isArchived) {
    throw new AppError(
      422,
      'COMPANY_ARCHIVED',
      'Cannot create a contact for an archived company.'
    );
  }

  assertCompanyAccess(actor, company, { action: 'update', notFoundOnDeny: true });

  let ownerId = payload.owner;
  if (actor.role === USER_ROLES.SALES_REP) {
    assertNoOwnershipEscalation(actor, payload);
    ownerId = String(actor.id);
  } else {
    ownerId = ownerId || String(company.owner);
  }

  await findValidOwner(ownerId);

  const docData = {
    company: company._id,
    firstName: payload.firstName,
    lastName: payload.lastName,
    email: payload.email,
    isPrimary: payload.isPrimary ?? false,
    owner: ownerId,
  };

  if (payload.phone !== undefined) docData.phone = payload.phone;
  if (payload.jobTitle !== undefined) docData.jobTitle = payload.jobTitle;
  if (payload.department !== undefined) docData.department = payload.department;

  const contact = docData.isPrimary
    ? await runInTransaction(async (session) => {
        await Contact.updateMany(
          { company: company._id, isPrimary: true },
          { $set: { isPrimary: false } },
          { session }
        );
        const [created] = await Contact.create([docData], { session });
        return created;
      })
    : await Contact.create(docData);

  return enrichSingleContact(contact);
}

/**
 * Updates permitted fields on an existing contact.
 */
export async function updateContact(actor, contactId, payload) {
  const contact = await Contact.findById(contactId);
  if (!contact) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Contact not found.');
  }

  const company = await Company.findById(contact.company);
  assertContactAccess(actor, contact, company, { action: 'write', notFoundOnDeny: true });

  if (contact.isArchived) {
    throw new AppError(422, 'CONTACT_ARCHIVED', 'Archived contacts cannot be modified.');
  }

  if (payload.owner !== undefined && String(payload.owner) !== String(contact.owner)) {
    if (actor.role === USER_ROLES.SALES_REP) {
      throw new AppError(403, 'FORBIDDEN', 'Sales Representatives cannot reassign contact owners.');
    }
    await findValidOwner(payload.owner);
    contact.owner = payload.owner;
  }

  const mutableFields = ['firstName', 'lastName', 'email', 'phone', 'jobTitle', 'department'];
  for (const field of mutableFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      contact[field] = payload[field];
    }
  }

  if (payload.isPrimary === true) {
    const updated = await runInTransaction(async (session) => {
      await Contact.updateMany(
        { company: contact.company, _id: { $ne: contact._id }, isPrimary: true },
        { $set: { isPrimary: false } },
        { session }
      );
      contact.isPrimary = true;
      await contact.save({ session });
      return contact;
    });
    return enrichSingleContact(updated);
  }

  if (payload.isPrimary === false) {
    contact.isPrimary = false;
  }

  await contact.save();
  return enrichSingleContact(contact);
}

/**
 * Atomically sets a contact as the sole primary contact for its company.
 */
export async function setPrimaryContact(actor, contactId) {
  const existing = await Contact.findById(contactId);
  if (!existing) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Contact not found.');
  }

  const company = await Company.findById(existing.company);
  assertContactAccess(actor, existing, company, { action: 'write', notFoundOnDeny: true });

  if (existing.isArchived) {
    throw new AppError(422, 'CONTACT_ARCHIVED', 'Cannot set an archived contact as primary.');
  }
  if (company.isArchived) {
    throw new AppError(
      422,
      'COMPANY_ARCHIVED',
      'Cannot modify primary contact on an archived company.'
    );
  }

  const updated = await runInTransaction(async (session) => {
    const contact = await Contact.findById(contactId).session(session);
    if (!contact || contact.isArchived) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Contact not found.');
    }

    await Contact.updateMany(
      { company: contact.company, _id: { $ne: contact._id }, isPrimary: true },
      { $set: { isPrimary: false } },
      { session }
    );

    contact.isPrimary = true;
    await contact.save({ session });
    return contact;
  });

  return enrichSingleContact(updated);
}

/**
 * Soft-archives a contact while preserving historical references.
 */
export async function archiveContact(actor, contactId) {
  const contact = await Contact.findById(contactId);
  if (!contact) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Contact not found.');
  }

  const company = await Company.findById(contact.company);
  assertContactAccess(actor, contact, company, { action: 'write', notFoundOnDeny: true });

  if (!contact.isArchived) {
    contact.isArchived = true;
    contact.archivedAt = new Date();
    contact.isPrimary = false;
    await contact.save();
  }

  return enrichSingleContact(contact);
}
