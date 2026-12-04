import { describe, expect, it, vi } from 'vitest';
import * as dbConfig from '../../src/config/db.js';
import { getHealth } from '../../src/modules/health/health.controller.js';
import { AppError } from '../../src/shared/AppError.js';

describe('health controller', () => {
  it('returns 200 ok payload when database is connected', () => {
    vi.spyOn(dbConfig, 'getDbStatus').mockReturnValue('connected');
    vi.spyOn(dbConfig, 'isDbConnected').mockReturnValue(true);

    const res = {
      statusCode: 0,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    getHealth({}, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.db).toBe('connected');
    expect(typeof res.body.data.uptime).toBe('number');
    expect(typeof res.body.data.timestamp).toBe('string');
  });

  it('throws 503 AppError when database is disconnected', () => {
    vi.spyOn(dbConfig, 'getDbStatus').mockReturnValue('disconnected');
    vi.spyOn(dbConfig, 'isDbConnected').mockReturnValue(false);

    expect(() => getHealth({}, {})).toThrowError(AppError);
    try {
      getHealth({}, {});
    } catch (err) {
      expect(err.statusCode).toBe(503);
      expect(err.code).toBe('SERVICE_UNAVAILABLE');
    }
  });
});
