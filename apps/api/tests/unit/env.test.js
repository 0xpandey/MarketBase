import { describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../src/config/env.js';

describe('loadEnvConfig', () => {
  it('loads valid development configuration with safe local defaults', () => {
    const config = loadEnvConfig({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://localhost:27017/marketpulse_dev?replicaSet=rs0',
    });

    expect(config.nodeEnv).toBe('development');
    expect(config.isProduction).toBe(false);
    expect(config.isTest).toBe(false);
    expect(config.port).toBe(5000);
    expect(config.mongoUri).toBe('mongodb://localhost:27017/marketpulse_dev?replicaSet=rs0');
    expect(config.corsOrigins).toEqual(['http://localhost:5173', 'http://localhost:5174']);
    expect(config.logLevel).toBe('info');
    expect(config.swaggerEnabled).toBe(true);
  });

  it('requires MONGODB_TEST_URI ending with _test when NODE_ENV is test', () => {
    const config = loadEnvConfig({
      NODE_ENV: 'test',
      MONGODB_TEST_URI: 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
    });

    expect(config.isTest).toBe(true);
    expect(config.logLevel).toBe('silent');
    expect(config.swaggerEnabled).toBe(false);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'test',
        MONGODB_TEST_URI: 'mongodb://localhost:27017/marketpulse_dev?replicaSet=rs0',
      })
    ).toThrow(/must end with "_test"/);
  });

  it('fails fast when MONGODB_URI is missing or malformed', () => {
    expect(() => loadEnvConfig({ NODE_ENV: 'development' })).toThrow(
      /Missing required environment variable MONGODB_URI/
    );

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'development',
        MONGODB_URI: 'http://localhost:27017/marketpulse_dev',
      })
    ).toThrow(/must be a valid MongoDB URI/);
  });

  it('rejects invalid NODE_ENV and PORT values', () => {
    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'staging',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_dev',
      })
    ).toThrow(/Invalid NODE_ENV/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'development',
        PORT: '70000',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_dev',
      })
    ).toThrow(/Invalid PORT/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'development',
        PORT: 'abc',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_dev',
      })
    ).toThrow(/Invalid PORT/);
  });

  it('does not silently substitute defaults in production mode', () => {
    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_prod',
      })
    ).toThrow(/Missing required environment variable PORT in production mode/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'production',
        PORT: '5000',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_prod',
      })
    ).toThrow(/Missing required environment variable CORS_ORIGINS in production mode/);
  });

  it('rejects wildcard and invalid CORS_ORIGINS entries', () => {
    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_dev',
        CORS_ORIGINS: '*',
      })
    ).toThrow(/wildcard "\*" is prohibited/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://localhost:27017/marketpulse_dev',
        CORS_ORIGINS: 'http://localhost:5173/some-path',
      })
    ).toThrow(/must not include a path/);
  });
});
