import crypto from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../src/config/env.js';
import { hashPassword, verifyPassword } from '../../src/modules/auth/password.utils.js';
import { RefreshToken } from '../../src/modules/auth/refreshToken.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import { runBootstrapAdmin } from '../../src/scripts/bootstrapAdmin.js';
import {
  assertIsolatedTestDb,
  connectTestDb,
  disconnectTestDb,
} from '../setup/testDb.js';

const envConfig = loadEnvConfig({
  NODE_ENV: 'test',
  MONGODB_TEST_URI:
    process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
  LOG_LEVEL: 'silent',
});

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

describe('Authentication data layer (MongoDB integration)', () => {
  beforeAll(async () => {
    await connectTestDb(envConfig.mongoUri);
    await User.syncIndexes();
    await RefreshToken.syncIndexes();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await RefreshToken.deleteMany({});
    await User.deleteMany({});
  });

  afterAll(async () => {
    assertIsolatedTestDb();
    await RefreshToken.deleteMany({});
    await User.deleteMany({});
    await disconnectTestDb();
  });

  it('persists User with hashed password, enforces unique email, and hides passwordHash by default', async () => {
    const plainPassword = 'SalesManager#2026!';
    const passwordHash = await hashPassword(plainPassword);

    const created = await User.create({
      name: 'Rohan Kapoor',
      email: 'Rohan.Kapoor@MarketPulse.Local',
      passwordHash,
      role: USER_ROLES.SALES_MANAGER,
    });

    expect(created.email).toBe('rohan.kapoor@marketpulse.local');
    expect(created.toJSON().passwordHash).toBeUndefined();

    const defaultFetched = await User.findById(created._id);
    expect(defaultFetched.passwordHash).toBeUndefined();

    const withHash = await User.findById(created._id).select('+passwordHash');
    expect(withHash.passwordHash).toBe(passwordHash);
    expect(withHash.passwordHash).not.toBe(plainPassword);
    await expect(verifyPassword(plainPassword, withHash.passwordHash)).resolves.toBe(true);
    expect(withHash.toJSON().passwordHash).toBeUndefined();

    await expect(
      User.create({
        name: 'Duplicate Email',
        email: 'rohan.kapoor@marketpulse.local',
        passwordHash,
        role: USER_ROLES.SALES_REP,
      })
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('verifies required User and RefreshToken indexes in MongoDB', async () => {
    const userIndexes = await User.collection.indexes();
    const emailIdx = userIndexes.find((idx) => idx.key?.email === 1);
    const roleActiveIdx = userIndexes.find((idx) => idx.key?.role === 1 && idx.key?.isActive === 1);

    expect(emailIdx).toBeDefined();
    expect(emailIdx.unique).toBe(true);
    expect(roleActiveIdx).toBeDefined();

    const tokenIndexes = await RefreshToken.collection.indexes();
    const tokenHashIdx = tokenIndexes.find((idx) => idx.key?.tokenHash === 1);
    const userRevokedIdx = tokenIndexes.find(
      (idx) => idx.key?.user === 1 && idx.key?.isRevoked === 1
    );
    const familyIdx = tokenIndexes.find((idx) => idx.key?.familyId === 1);
    const ttlIdx = tokenIndexes.find((idx) => idx.key?.expiresAt === 1);

    expect(tokenHashIdx).toBeDefined();
    expect(tokenHashIdx.unique).toBe(true);
    expect(userRevokedIdx).toBeDefined();
    expect(familyIdx).toBeDefined();
    expect(ttlIdx).toBeDefined();
    expect(ttlIdx.expireAfterSeconds).toBe(0);
  });

  it('persists RefreshToken linked to User and enforces unique tokenHash', async () => {
    const passwordHash = await hashPassword('RepPassword#2026!');
    const user = await User.create({
      name: 'Neha Verma',
      email: 'neha@marketpulse.local',
      passwordHash,
      role: USER_ROLES.SALES_REP,
    });

    const tokenHash = sha256Hex('opaque-refresh-token-value-1');
    const familyId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const tokenDoc = await RefreshToken.create({
      user: user._id,
      tokenHash,
      familyId,
      expiresAt,
      createdByIp: '127.0.0.1',
    });

    expect(tokenDoc.isRevoked).toBe(false);
    expect(tokenDoc.tokenHash).toBe(tokenHash);

    await expect(
      RefreshToken.create({
        user: user._id,
        tokenHash,
        familyId,
        expiresAt,
      })
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('bootstraps initial Admin safely and prevents duplicate or overwriting bootstrap runs', async () => {
    const firstPassword = 'InitialAdmin#2026!';
    const firstResult = await runBootstrapAdmin({
      rawEnv: {
        BOOTSTRAP_ADMIN_NAME: 'Primary Admin',
        BOOTSTRAP_ADMIN_EMAIL: 'admin@marketpulse.local',
        BOOTSTRAP_ADMIN_PASSWORD: firstPassword,
      },
    });

    expect(firstResult.created).toBe(true);
    expect(firstResult.admin.role).toBe(USER_ROLES.ADMIN);
    expect(firstResult.admin.email).toBe('admin@marketpulse.local');
    expect(firstResult.admin.passwordHash).toBeUndefined();

    const storedAdmin = await User.findById(firstResult.admin._id).select('+passwordHash');
    expect(storedAdmin.passwordHash).not.toBe(firstPassword);
    await expect(verifyPassword(firstPassword, storedAdmin.passwordHash)).resolves.toBe(true);

    const secondResult = await runBootstrapAdmin({
      rawEnv: {
        BOOTSTRAP_ADMIN_NAME: 'Attempted Overwrite Admin',
        BOOTSTRAP_ADMIN_EMAIL: 'second-admin@marketpulse.local',
        BOOTSTRAP_ADMIN_PASSWORD: 'AnotherStrongPassword#2026!',
      },
    });

    expect(secondResult).toEqual({
      created: false,
      reason: 'ADMIN_ALREADY_EXISTS',
    });

    const admins = await User.find({ role: USER_ROLES.ADMIN }).select('+passwordHash');
    expect(admins).toHaveLength(1);
    expect(admins[0].name).toBe('Primary Admin');
    expect(admins[0].email).toBe('admin@marketpulse.local');
    expect(admins[0].passwordHash).toBe(storedAdmin.passwordHash);
  });

  it('fails safely when bootstrap configuration is missing or invalid without creating any user', async () => {
    await expect(
      runBootstrapAdmin({
        rawEnv: {
          BOOTSTRAP_ADMIN_NAME: 'Admin',
          BOOTSTRAP_ADMIN_EMAIL: 'admin@marketpulse.local',
          BOOTSTRAP_ADMIN_PASSWORD: 'short',
        },
      })
    ).rejects.toThrow(/at least 12 characters/);

    const count = await User.countDocuments({});
    expect(count).toBe(0);
  });
});
