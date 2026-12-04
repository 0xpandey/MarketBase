import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/shared/AppError.js';
import { createErrorHandler, notFoundHandler } from '../../src/middleware/errorHandler.js';

function createMockResponse() {
  const res = {
    statusCode: 200,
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
  return res;
}

describe('errorHandler middleware', () => {
  it('formats AppError instances with requestId and details', () => {
    const handler = createErrorHandler({ isProduction: false });
    const req = { id: 'req_test_1', method: 'GET', originalUrl: '/api/v1/health' };
    const res = createMockResponse();

    handler(
      new AppError(503, 'SERVICE_UNAVAILABLE', 'Database connection is unavailable.', [
        { db: 'disconnected' },
      ]),
      req,
      res,
      vi.fn()
    );

    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database connection is unavailable.',
        requestId: 'req_test_1',
        details: [{ db: 'disconnected' }],
      },
    });
  });

  it('maps Mongoose ValidationError, CastError, and duplicate key 11000', () => {
    const handler = createErrorHandler({ isProduction: true });
    const req = { id: 'req_test_2', method: 'POST', originalUrl: '/api/v1/test' };

    const validationRes = createMockResponse();
    handler(
      {
        name: 'ValidationError',
        errors: { email: { path: 'email', message: 'Email is required' } },
      },
      req,
      validationRes,
      vi.fn()
    );
    expect(validationRes.statusCode).toBe(400);
    expect(validationRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(validationRes.body.error.details).toEqual([
      { field: 'email', message: 'Email is required' },
    ]);

    const castRes = createMockResponse();
    handler({ name: 'CastError', path: 'id' }, req, castRes, vi.fn());
    expect(castRes.statusCode).toBe(400);
    expect(castRes.body.error.code).toBe('INVALID_ID');

    const dupRes = createMockResponse();
    handler({ code: 11000, keyPattern: { email: 1 } }, req, dupRes, vi.fn());
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_RESOURCE');
  });

  it('sanitizes unexpected internal errors', () => {
    const handler = createErrorHandler({ isProduction: true });
    const req = { id: 'req_test_3', method: 'GET', originalUrl: '/api/v1/crash' };
    const res = createMockResponse();

    handler(new Error('sensitive internal stack info'), req, res, vi.fn());

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected internal error occurred.',
        requestId: 'req_test_3',
      },
    });
  });

  it('forwards 404 AppError from notFoundHandler', () => {
    const next = vi.fn();
    notFoundHandler({ method: 'GET', originalUrl: '/api/v1/missing' }, {}, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('ROUTE_NOT_FOUND');
  });
});
