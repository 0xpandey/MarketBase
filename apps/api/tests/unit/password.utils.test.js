import { describe, expect, it } from 'vitest';
import {
  BCRYPT_COST_FACTOR,
  MAX_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
  hashPassword,
  validatePassword,
  verifyPassword,
} from '../../src/modules/auth/password.utils.js';
import { AppError } from '../../src/shared/AppError.js';

describe('password.utils', () => {
  it('uses approved bcrypt cost factor 12 and minimum length 12', () => {
    expect(BCRYPT_COST_FACTOR).toBe(12);
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(MAX_PASSWORD_BYTES).toBe(72);
  });

  it('hashes a valid password with bcrypt cost 12 and verifies it', async () => {
    const plain = 'MarketPulse#2026!';
    const hash = await hashPassword(plain);

    expect(hash).not.toBe(plain);
    expect(hash).toMatch(/^\$2[abxy]\$12\$/);

    await expect(verifyPassword(plain, hash)).resolves.toBe(true);
    await expect(verifyPassword('WrongPassword#2026!', hash)).resolves.toBe(false);
  });

  it('rejects missing, non-string, whitespace-only, too-short, and over-72-byte passwords', async () => {
    const invalidInputs = [
      undefined,
      null,
      123456789012,
      '',
      '            ',
      'shortPass1!',
      'a'.repeat(73),
    ];

    for (const candidate of invalidInputs) {
      expect(() => validatePassword(candidate)).toThrow(AppError);
      await expect(hashPassword(candidate)).rejects.toThrow(AppError);
    }
  });

  it('never leaks the plaintext password in validation error messages', () => {
    const shortSecret = 'TinySec!';
    try {
      validatePassword(shortSecret);
      expect.unreachable('Expected validatePassword to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('INVALID_PASSWORD');
      expect(err.message).not.toContain(shortSecret);
    }
  });

  it('returns false safely on invalid inputs in verifyPassword', async () => {
    const hash = await hashPassword('ValidPassword#2026!');

    await expect(verifyPassword('', hash)).resolves.toBe(false);
    await expect(verifyPassword(null, hash)).resolves.toBe(false);
    await expect(verifyPassword('ValidPassword#2026!', '')).resolves.toBe(false);
    await expect(verifyPassword('ValidPassword#2026!', null)).resolves.toBe(false);
    await expect(verifyPassword('a'.repeat(73), hash)).resolves.toBe(false);
  });
});
