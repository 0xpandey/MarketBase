import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  REFRESH_TOKEN_REVOCATION_REASONS,
  RefreshToken,
} from '../../src/modules/auth/refreshToken.model.js';
import { USER_ROLES, User, VALID_USER_ROLES } from '../../src/modules/users/user.model.js';
import { parseBootstrapAdminConfig } from '../../src/scripts/bootstrapAdmin.js';

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

describe('User model schema validation (unit)', () => {
  it('accepts all four approved roles and normalizes name and email', () => {
    expect(VALID_USER_ROLES).toEqual([
      'admin',
      'sales_manager',
      'sales_rep',
      'marketing_manager',
    ]);

    for (const role of VALID_USER_ROLES) {
      const user = new User({
        name: '  Aarav Mehta  ',
        email: '  AARAV.Mehta@MarketPulse.Local  ',
        passwordHash: '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
        role,
      });

      const err = user.validateSync();
      expect(err).toBeUndefined();
      expect(user.name).toBe('Aarav Mehta');
      expect(user.email).toBe('aarav.mehta@marketpulse.local');
      expect(user.isActive).toBe(true);
      expect(user.lastLoginAt).toBeNull();
      expect(user.passwordChangedAt).toBeNull();
    }
  });

  it('requires an explicit role with no default to prevent accidental privilege assignment', () => {
    const userWithoutRole = new User({
      name: 'No Role User',
      email: 'norole@marketpulse.local',
      passwordHash: '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
    });

    const err = userWithoutRole.validateSync();
    expect(err).toBeDefined();
    expect(err.errors.role).toBeDefined();
  });

  it('rejects invalid roles, invalid emails, missing required fields, and unknown fields', () => {
    const invalidRoleUser = new User({
      name: 'Test User',
      email: 'test@marketpulse.local',
      passwordHash: '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
      role: 'superadmin',
    });
    expect(invalidRoleUser.validateSync().errors.role).toBeDefined();

    const invalidEmailUser = new User({
      name: 'Test User',
      email: 'not-an-email',
      passwordHash: '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
      role: USER_ROLES.SALES_REP,
    });
    expect(invalidEmailUser.validateSync().errors.email).toBeDefined();

    const tooLongNameUser = new User({
      name: 'a'.repeat(101),
      email: 'test@marketpulse.local',
      passwordHash: '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
      role: USER_ROLES.SALES_REP,
    });
    expect(tooLongNameUser.validateSync().errors.name).toBeDefined();

    expect(
      () =>
        new User({
          name: 'Test User',
          email: 'test@marketpulse.local',
          passwordHash: '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
          role: USER_ROLES.SALES_REP,
          password: 'plaintext_should_be_rejected',
        })
    ).toThrow();
  });

  it('never exposes passwordHash in toJSON or toObject serialization', () => {
    const user = new User({
      name: 'Priya Sharma',
      email: 'priya@marketpulse.local',
      passwordHash: '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
      role: USER_ROLES.MARKETING_MANAGER,
    });

    const json = user.toJSON();
    const obj = user.toObject();

    expect(json.passwordHash).toBeUndefined();
    expect(json.__v).toBeUndefined();
    expect(obj.passwordHash).toBeUndefined();
    expect(obj.__v).toBeUndefined();
  });
});

describe('RefreshToken model schema validation (unit)', () => {
  it('accepts valid SHA-256 tokenHash and revocation metadata', () => {
    const token = new RefreshToken({
      user: new mongoose.Types.ObjectId(),
      tokenHash: sha256Hex('raw-refresh-token-example'),
      familyId: crypto.randomUUID(),
      isRevoked: true,
      revokedAt: new Date(),
      revokedReason: REFRESH_TOKEN_REVOCATION_REASONS.ROTATED,
      replacedByTokenHash: sha256Hex('next-refresh-token-example'),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdByIp: '127.0.0.1',
      userAgent: 'Vitest/1.0',
    });

    expect(token.validateSync()).toBeUndefined();
  });

  it('rejects raw/non-SHA-256 tokenHash, invalid revocation reason, and unexpected fields', () => {
    const rawToken = new RefreshToken({
      user: new mongoose.Types.ObjectId(),
      tokenHash: 'raw-unhashed-token-value',
      familyId: crypto.randomUUID(),
      expiresAt: new Date(Date.now() + 10000),
    });
    expect(rawToken.validateSync().errors.tokenHash).toBeDefined();

    const invalidReasonToken = new RefreshToken({
      user: new mongoose.Types.ObjectId(),
      tokenHash: sha256Hex('token-1'),
      familyId: crypto.randomUUID(),
      revokedReason: 'arbitrary_reason',
      expiresAt: new Date(Date.now() + 10000),
    });
    expect(invalidReasonToken.validateSync().errors.revokedReason).toBeDefined();

    expect(
      () =>
        new RefreshToken({
          user: new mongoose.Types.ObjectId(),
          tokenHash: sha256Hex('token-2'),
          familyId: crypto.randomUUID(),
          expiresAt: new Date(Date.now() + 10000),
          rawToken: 'should-not-exist',
        })
    ).toThrow();
  });
});

describe('parseBootstrapAdminConfig (unit)', () => {
  it('normalizes valid bootstrap credentials', () => {
    const parsed = parseBootstrapAdminConfig({
      BOOTSTRAP_ADMIN_NAME: '  Platform Admin  ',
      BOOTSTRAP_ADMIN_EMAIL: '  ADMIN@MarketPulse.Local  ',
      BOOTSTRAP_ADMIN_PASSWORD: 'StrongBootstrapPassword#2026',
    });

    expect(parsed).toEqual({
      name: 'Platform Admin',
      email: 'admin@marketpulse.local',
      password: 'StrongBootstrapPassword#2026',
    });
  });

  it('fails safely when required bootstrap env vars are missing or weak without leaking secrets', () => {
    expect(() => parseBootstrapAdminConfig({})).toThrow(/BOOTSTRAP_ADMIN_NAME/);

    expect(() =>
      parseBootstrapAdminConfig({
        BOOTSTRAP_ADMIN_NAME: 'Admin',
        BOOTSTRAP_ADMIN_EMAIL: 'invalid-email',
        BOOTSTRAP_ADMIN_PASSWORD: 'StrongBootstrapPassword#2026',
      })
    ).toThrow(/BOOTSTRAP_ADMIN_EMAIL/);

    expect(() =>
      parseBootstrapAdminConfig({
        BOOTSTRAP_ADMIN_NAME: 'Admin',
        BOOTSTRAP_ADMIN_EMAIL: 'admin@marketpulse.local',
      })
    ).toThrow(/BOOTSTRAP_ADMIN_PASSWORD/);

    const weakSecret = 'short_pw';
    try {
      parseBootstrapAdminConfig({
        BOOTSTRAP_ADMIN_NAME: 'Admin',
        BOOTSTRAP_ADMIN_EMAIL: 'admin@marketpulse.local',
        BOOTSTRAP_ADMIN_PASSWORD: weakSecret,
      });
      expect.unreachable('Expected weak password to throw');
    } catch (err) {
      expect(err.code).toBe('INVALID_PASSWORD');
      expect(err.message).not.toContain(weakSecret);
    }
  });
});
