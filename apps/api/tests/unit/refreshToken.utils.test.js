import { describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../src/config/env.js';
import {
  REFRESH_TOKEN_BYTES,
  generateOpaqueRefreshToken,
  hashRefreshToken,
  isValidOpaqueRefreshTokenFormat,
} from '../../src/modules/auth/refreshToken.utils.js';

describe('refreshToken.utils (unit)', () => {
  it('generates unique 48-byte (96-char hex) opaque refresh tokens', () => {
    expect(REFRESH_TOKEN_BYTES).toBe(48);

    const token1 = generateOpaqueRefreshToken();
    const token2 = generateOpaqueRefreshToken();

    expect(token1).not.toBe(token2);
    expect(token1).toMatch(/^[a-f0-9]{96}$/);
    expect(isValidOpaqueRefreshTokenFormat(token1)).toBe(true);
  });

  it('rejects malformed opaque refresh token formats', () => {
    expect(isValidOpaqueRefreshTokenFormat('')).toBe(false);
    expect(isValidOpaqueRefreshTokenFormat(null)).toBe(false);
    expect(isValidOpaqueRefreshTokenFormat('short')).toBe(false);
    expect(isValidOpaqueRefreshTokenFormat('z'.repeat(96))).toBe(false);
    expect(isValidOpaqueRefreshTokenFormat('a'.repeat(95))).toBe(false);
  });

  it('hashes opaque refresh tokens deterministically with SHA-256', () => {
    const raw = generateOpaqueRefreshToken();
    const hash1 = hashRefreshToken(raw);
    const hash2 = hashRefreshToken(raw);

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(raw);
    expect(hash1).toMatch(/^[a-f0-9]{64}$/);
    expect(() => hashRefreshToken('')).toThrow();
  });

  it('parses JWT_REFRESH_EXPIRES_IN in loadEnvConfig with 7d default', () => {
    const config = loadEnvConfig({
      NODE_ENV: 'test',
      MONGODB_TEST_URI: 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
    });

    expect(config.jwtRefreshExpiresIn).toBe('7d');
    expect(config.jwtRefreshExpiresInSeconds).toBe(7 * 24 * 60 * 60);
  });
});
