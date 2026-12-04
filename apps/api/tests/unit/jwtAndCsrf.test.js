import { describe, expect, it } from 'vitest';
import { loadEnvConfig, parseDurationToSeconds } from '../../src/config/env.js';
import {
  generateCsrfToken,
  tokensMatchConstantTime,
  verifyCsrfTokenSignature,
} from '../../src/modules/auth/csrf.utils.js';
import {
  JWT_ALGORITHM,
  signAccessToken,
  verifyAccessToken,
} from '../../src/modules/auth/jwt.utils.js';
import { USER_ROLES } from '../../src/modules/users/user.model.js';
import { AppError } from '../../src/shared/AppError.js';

const TEST_JWT_SECRET = 'unit_test_jwt_access_secret_min_32_characters_long';
const TEST_CSRF_SECRET = 'unit_test_csrf_hmac_secret_min_32_characters_long';

describe('jwt.utils (unit)', () => {
  it('signs and verifies an HS256 access token with normalized iat and exp claims', () => {
    const nowSec = 1764825000;
    const token = signAccessToken(
      { sub: '65f0a1b2c3d4e5f6a7b8c9d0', role: USER_ROLES.SALES_REP },
      { secret: TEST_JWT_SECRET, expiresInSeconds: 900, nowSec }
    );

    const [headerB64] = token.split('.');
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    expect(header).toEqual({ alg: JWT_ALGORITHM, typ: 'JWT' });

    const decoded = verifyAccessToken(token, { secret: TEST_JWT_SECRET, nowSec: nowSec + 100 });
    expect(decoded).toEqual({
      sub: '65f0a1b2c3d4e5f6a7b8c9d0',
      role: USER_ROLES.SALES_REP,
      iat: nowSec,
      exp: nowSec + 900,
    });
  });

  it('rejects expired tokens with 401 TOKEN_EXPIRED', () => {
    const nowSec = 1764825000;
    const token = signAccessToken(
      { sub: '65f0a1b2c3d4e5f6a7b8c9d0', role: USER_ROLES.ADMIN },
      { secret: TEST_JWT_SECRET, expiresInSeconds: 60, nowSec }
    );

    try {
      verifyAccessToken(token, { secret: TEST_JWT_SECRET, nowSec: nowSec + 60 });
      expect.unreachable('Expected expired token to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect(err.statusCode).toBe(401);
      expect(err.code).toBe('TOKEN_EXPIRED');
    }
  });

  it('rejects tokens with invalid signature or wrong secret', () => {
    const token = signAccessToken(
      { sub: '65f0a1b2c3d4e5f6a7b8c9d0', role: USER_ROLES.SALES_MANAGER },
      { secret: TEST_JWT_SECRET }
    );

    const parts = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        sub: '65f0a1b2c3d4e5f6a7b8c9d0',
        role: USER_ROLES.ADMIN,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
      })
    ).toString('base64url');
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

    expect(() => verifyAccessToken(tamperedToken, { secret: TEST_JWT_SECRET })).toThrow(AppError);
    expect(() =>
      verifyAccessToken(token, { secret: 'different_jwt_secret_at_least_32_characters_long' })
    ).toThrow(AppError);
  });

  it('rejects untrusted JWT header algorithms such as alg=none or alg=HS512', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const payloadB64 = Buffer.from(
      JSON.stringify({ sub: '65f0a1b2c3d4e5f6a7b8c9d0', role: 'admin', iat: nowSec, exp: nowSec + 900 })
    ).toString('base64url');

    const noneHeaderB64 = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url'
    );
    const hs512HeaderB64 = Buffer.from(JSON.stringify({ alg: 'HS512', typ: 'JWT' })).toString(
      'base64url'
    );

    expect(() =>
      verifyAccessToken(`${noneHeaderB64}.${payloadB64}.sig`, { secret: TEST_JWT_SECRET })
    ).toThrow(/Invalid access token header/);
    expect(() =>
      verifyAccessToken(`${hs512HeaderB64}.${payloadB64}.sig`, { secret: TEST_JWT_SECRET })
    ).toThrow(/Invalid access token header/);
  });

  it('rejects invalid claims and missing/short secrets', () => {
    expect(() =>
      signAccessToken({ sub: '', role: USER_ROLES.ADMIN }, { secret: TEST_JWT_SECRET })
    ).toThrow(AppError);
    expect(() =>
      signAccessToken({ sub: '123', role: 'superadmin' }, { secret: TEST_JWT_SECRET })
    ).toThrow(AppError);
    expect(() =>
      signAccessToken({ sub: '123', role: USER_ROLES.ADMIN }, { secret: 'too_short' })
    ).toThrow(/at least 32 characters/);
  });
});

describe('csrf.utils (unit)', () => {
  it('generates unique HMAC-signed CSRF tokens and verifies valid signatures', () => {
    const token1 = generateCsrfToken(TEST_CSRF_SECRET);
    const token2 = generateCsrfToken(TEST_CSRF_SECRET);

    expect(token1).not.toBe(token2);
    expect(token1).toMatch(/^[a-f0-9]{64}\.[a-f0-9]{64}$/);
    expect(verifyCsrfTokenSignature(token1, TEST_CSRF_SECRET)).toBe(true);
    expect(tokensMatchConstantTime(token1, token1)).toBe(true);
    expect(tokensMatchConstantTime(token1, token2)).toBe(false);
  });

  it('rejects tampered, malformed, or differently signed CSRF tokens', () => {
    const token = generateCsrfToken(TEST_CSRF_SECRET);
    const [nonce, sig] = token.split('.');
    const tamperedSig = `${nonce}.${sig.slice(0, -1)}${sig.endsWith('0') ? '1' : '0'}`;

    expect(verifyCsrfTokenSignature(tamperedSig, TEST_CSRF_SECRET)).toBe(false);
    expect(
      verifyCsrfTokenSignature(token, 'other_csrf_secret_at_least_32_characters_long')
    ).toBe(false);
    expect(verifyCsrfTokenSignature('invalid-format', TEST_CSRF_SECRET)).toBe(false);
    expect(verifyCsrfTokenSignature('', TEST_CSRF_SECRET)).toBe(false);
  });
});

describe('env auth secret & duration validation (unit)', () => {
  it('parses JWT durations and enforces secrets in production', () => {
    expect(parseDurationToSeconds('15m', 'JWT_ACCESS_EXPIRES_IN')).toBe(900);
    expect(parseDurationToSeconds('900s', 'JWT_ACCESS_EXPIRES_IN')).toBe(900);
    expect(() => parseDurationToSeconds('0m', 'JWT_ACCESS_EXPIRES_IN')).toThrow();
    expect(() => parseDurationToSeconds('abc', 'JWT_ACCESS_EXPIRES_IN')).toThrow();

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'production',
        PORT: '5000',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_prod?replicaSet=rs0',
        CORS_ORIGINS: 'https://crm.example.com',
        AUTH_ALLOWED_ORIGINS: 'https://crm.example.com',
      })
    ).toThrow(/JWT_ACCESS_SECRET/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'test',
        MONGODB_TEST_URI: 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
        JWT_ACCESS_SECRET: 'too_short',
      })
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('validates AUTH_ALLOWED_ORIGINS separately from CORS_ORIGINS and requires it in production', () => {
    const devConfig = loadEnvConfig({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://localhost:27017/marketpulse_dev?replicaSet=rs0',
      CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
    });
    expect(devConfig.corsOrigins).toEqual(['http://localhost:5173', 'http://localhost:5174']);
    expect(devConfig.authAllowedOrigins).toEqual(['http://localhost:5173']);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'production',
        PORT: '5000',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_prod?replicaSet=rs0',
        CORS_ORIGINS: 'https://crm.example.com',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        CSRF_SECRET: TEST_CSRF_SECRET,
      })
    ).toThrow(/AUTH_ALLOWED_ORIGINS/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'test',
        MONGODB_TEST_URI: 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
        AUTH_ALLOWED_ORIGINS: '*',
      })
    ).toThrow(/AUTH_ALLOWED_ORIGINS/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'test',
        MONGODB_TEST_URI: 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
        AUTH_ALLOWED_ORIGINS: '',
      })
    ).toThrow(/AUTH_ALLOWED_ORIGINS/);
  });
});
