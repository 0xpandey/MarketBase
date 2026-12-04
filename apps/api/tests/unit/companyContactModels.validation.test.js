import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { Company } from '../../src/modules/companies/company.model.js';
import { Contact } from '../../src/modules/contacts/contact.model.js';

describe('Company & Contact Mongoose model validation', () => {
  const validOwnerId = new mongoose.Types.ObjectId();
  const validCompanyId = new mongoose.Types.ObjectId();

  it('applies Company defaults and validates valid firmographics', async () => {
    const company = new Company({
      name: 'Aura Jewels Pvt Ltd',
      industry: 'Jewellery',
      country: 'India',
      companySize: 'medium',
      owner: validOwnerId,
      domain: 'AuraJewels.COM',
      website: 'https://aurajewels.com',
      employeeCount: 120,
      annualRevenue: 5000000,
    });

    await company.validate();

    expect(company.status).toBe('prospect');
    expect(company.intentScore).toBe(0);
    expect(company.intentLevel).toBe('low');
    expect(company.isDemoAccount).toBe(false);
    expect(company.isArchived).toBe(false);
    expect(company.domain).toBe('aurajewels.com');
  });

  it('rejects invalid Company URLs, sizes, negative revenue, and unknown fields', async () => {
    const badCompany = new Company({
      name: 'Bad Co',
      industry: 'Retail',
      country: 'India',
      companySize: 'gigantic',
      owner: validOwnerId,
      website: 'ftp://invalid.example.com',
      employeeCount: 0,
      annualRevenue: -10,
    });

    await expect(badCompany.validate()).rejects.toThrow();

    expect(
      () =>
        new Company({
          name: 'Strict Co',
          industry: 'Retail',
          country: 'India',
          companySize: 'small',
          owner: validOwnerId,
          unexpectedField: 'nope',
        })
    ).toThrow();
  });

  it('applies Contact defaults, normalizes email, and rejects invalid emails', async () => {
    const contact = new Contact({
      company: validCompanyId,
      firstName: 'Priya',
      lastName: 'Shah',
      email: '  PRIYA@AuraJewels.COM  ',
      owner: validOwnerId,
    });

    await contact.validate();

    expect(contact.email).toBe('priya@aurajewels.com');
    expect(contact.isPrimary).toBe(false);
    expect(contact.isArchived).toBe(false);

    const badContact = new Contact({
      company: validCompanyId,
      firstName: 'Bad',
      lastName: 'Email',
      email: 'not-an-email',
      owner: validOwnerId,
    });

    await expect(badContact.validate()).rejects.toThrow();
  });
});
