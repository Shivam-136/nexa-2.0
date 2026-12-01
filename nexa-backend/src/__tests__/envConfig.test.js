import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEV_ONLY_ACCESS_SECRET,
  DEV_ONLY_DEVICE_ACCESS_SECRET,
  DEV_ONLY_RAT_SECRET,
  KNOWN_INSECURE_SECRETS,
  TEST_ONLY_ACCESS_SECRET,
  TEST_ONLY_DEVICE_ACCESS_SECRET,
  TEST_ONLY_RAT_SECRET,
  loadDotenvIfNonProduction,
  validateClientOrigins,
  validateEnv,
  validateMongoUri,
  validatePort,
  validateRedisUrl,
  validateTrustProxy,
} from '../config/env.js';
import { createApp } from '../app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../..');

function createValidProdEnv(overrides = {}) {
  return {
    NODE_ENV: 'production',
    PORT: '8080',
    MONGODB_URI: 'mongodb+srv://appuser:supersecretpass@cluster0.example.mongodb.net/nexa',
    CLIENT_ORIGIN: 'https://app.nexa.example.com',
    JWT_ACCESS_SECRET: 'prod_jwt_access_secret_9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d',
    JWT_REFRESH_SECRET: 'prod_jwt_refresh_secret_1f2e3d4c5b6a79887766554433221100',
    RAT_SECRET: 'prod_rat_signing_secret_00112233445566778899aabbccddeeff',
    DEVICE_ACCESS_SECRET: 'prod_device_access_secret_ffeeddccbbaa99887766554433221100',
    DEVICE_REFRESH_SECRET: 'prod_device_refresh_secret_abcdef0123456789abcdef0123456789',
    ...overrides,
  };
}

describe('NEXA 2.0 Centralized Environment Configuration (M3.5.2)', () => {
  it('1. accepts a valid production configuration', () => {
    const cfg = validateEnv(
      createValidProdEnv({
        REDIS_URL: 'rediss://:redispass@cache.nexa.example.com:6380',
        TRUST_PROXY: '1',
      })
    );

    assert.equal(cfg.nodeEnv, 'production');
    assert.equal(cfg.isProduction, true);
    assert.equal(cfg.port, 8080);
    assert.equal(cfg.clientOrigin, 'https://app.nexa.example.com');
    assert.deepEqual(cfg.clientOrigins, ['https://app.nexa.example.com']);
    assert.equal(cfg.redisUrl, 'rediss://:redispass@cache.nexa.example.com:6380');
    assert.equal(cfg.trustProxy, 1);
    assert.equal(cfg.jwt.accessSecret, createValidProdEnv().JWT_ACCESS_SECRET);
    assert.equal(cfg.jwt.refreshSecret, createValidProdEnv().JWT_REFRESH_SECRET);
    assert.equal(cfg.rat.secret, createValidProdEnv().RAT_SECRET);
    assert.equal(cfg.deviceJwt.accessSecret, createValidProdEnv().DEVICE_ACCESS_SECRET);
    assert.equal(cfg.deviceJwt.refreshSecret, createValidProdEnv().DEVICE_REFRESH_SECRET);
  });

  it('2. rejects missing required secrets and required config in production', () => {
    const requiredVars = [
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'RAT_SECRET',
      'DEVICE_ACCESS_SECRET',
      'DEVICE_REFRESH_SECRET',
      'MONGODB_URI',
      'CLIENT_ORIGIN',
    ];

    for (const key of requiredVars) {
      const env = createValidProdEnv({ [key]: '' });
      assert.throws(
        () => validateEnv(env),
        /CONFIGURATION_ERROR/,
        `Expected missing ${key} in production to fail closed`
      );
    }
  });

  it('3. rejects weak secrets (< 32 chars) in production', () => {
    const secretKeys = [
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'RAT_SECRET',
      'DEVICE_ACCESS_SECRET',
      'DEVICE_REFRESH_SECRET',
    ];

    for (const key of secretKeys) {
      const env = createValidProdEnv({ [key]: 'too_short_secret_12345' });
      assert.throws(
        () => validateEnv(env),
        /at least 32 characters/,
        `Expected weak ${key} to be rejected`
      );
    }
  });

  it('4. rejects known insecure default and dev/test-only secrets in production', () => {
    const insecureSamples = [
      'nexa_dev_access_secret_super_secure_key_12345',
      'nexa_dev_refresh_secret_super_secure_key_67890',
      'your_jwt_access_secret_min_32_chars',
      DEV_ONLY_ACCESS_SECRET,
      TEST_ONLY_ACCESS_SECRET,
      DEV_ONLY_RAT_SECRET,
      TEST_ONLY_RAT_SECRET,
      DEV_ONLY_DEVICE_ACCESS_SECRET,
      TEST_ONLY_DEVICE_ACCESS_SECRET,
    ];

    for (const badSecret of insecureSamples) {
      assert.ok(
        KNOWN_INSECURE_SECRETS.has(badSecret),
        `Expected sample to be tracked in KNOWN_INSECURE_SECRETS`
      );
      const env = createValidProdEnv({ JWT_ACCESS_SECRET: badSecret });
      assert.throws(
        () => validateEnv(env),
        /CONFIGURATION_ERROR.*prohibited in production/
      );
    }
  });

  it('5. detects duplicate secrets across all secret pairs in production', () => {
    const base = createValidProdEnv();

    // JWT_ACCESS_SECRET === JWT_REFRESH_SECRET
    assert.throws(
      () => validateEnv({ ...base, JWT_REFRESH_SECRET: base.JWT_ACCESS_SECRET }),
      /must be distinct/
    );

    // DEVICE_ACCESS_SECRET === DEVICE_REFRESH_SECRET
    assert.throws(
      () => validateEnv({ ...base, DEVICE_REFRESH_SECRET: base.DEVICE_ACCESS_SECRET }),
      /must be distinct/
    );

    // DEVICE_ACCESS_SECRET === JWT_ACCESS_SECRET
    assert.throws(
      () => validateEnv({ ...base, DEVICE_ACCESS_SECRET: base.JWT_ACCESS_SECRET }),
      /must be distinct/
    );

    // DEVICE_REFRESH_SECRET === RAT_SECRET
    assert.throws(
      () => validateEnv({ ...base, DEVICE_REFRESH_SECRET: base.RAT_SECRET }),
      /must be distinct/
    );
  });

  it('6. detects JWT_REFRESH_SECRET and RAT_SECRET collision in production', () => {
    const base = createValidProdEnv();
    assert.throws(
      () => validateEnv({ ...base, RAT_SECRET: base.JWT_REFRESH_SECRET }),
      /CONFIGURATION_ERROR.*must be distinct/
    );
  });

  it('7. rejects invalid MongoDB URIs and accepts valid ones', () => {
    assert.throws(
      () => validateMongoUri({ NODE_ENV: 'production', MONGODB_URI: 'http://localhost:27017/nexa' }),
      /CONFIGURATION_ERROR/
    );
    assert.throws(
      () => validateMongoUri({ NODE_ENV: 'production', MONGODB_URI: 'mongodb://' }),
      /CONFIGURATION_ERROR/
    );
    assert.throws(
      () => validateMongoUri({ NODE_ENV: 'production', MONGODB_URI: 'mongodb://host with spaces/db' }),
      /CONFIGURATION_ERROR/
    );

    assert.equal(
      validateMongoUri({ NODE_ENV: 'production', MONGODB_URI: 'mongodb://127.0.0.1:27017/nexa' }),
      'mongodb://127.0.0.1:27017/nexa'
    );
  });

  it('8. rejects invalid PORT values and accepts valid ones', () => {
    for (const badPort of ['0', '-1', '65536', 'abc', '5000.5', '5000abc']) {
      assert.throws(
        () => validatePort({ PORT: badPort }),
        /CONFIGURATION_ERROR/,
        `Expected PORT="${badPort}" to be rejected`
      );
    }

    assert.equal(validatePort({}), 5000);
    assert.equal(validatePort({ PORT: '3001' }), 3001);
  });

  it('9. rejects invalid NODE_ENV values', () => {
    for (const badEnv of ['staging', 'prod', 'local', 'invalid']) {
      assert.throws(
        () => validateEnv({ NODE_ENV: badEnv }),
        /CONFIGURATION_ERROR.*Invalid NODE_ENV/
      );
    }
  });

  it('10. loads development configuration with isolated dev defaults', () => {
    const cfg = validateEnv({ NODE_ENV: 'development' });
    assert.equal(cfg.nodeEnv, 'development');
    assert.equal(cfg.isDevelopment, true);
    assert.equal(cfg.isProduction, false);
    assert.equal(cfg.port, 5000);
    assert.equal(cfg.mongoUri, 'mongodb://127.0.0.1:27017/nexa');
    assert.equal(cfg.jwt.accessSecret, DEV_ONLY_ACCESS_SECRET);
    assert.equal(cfg.rat.secret, DEV_ONLY_RAT_SECRET);
    assert.equal(cfg.deviceJwt.accessSecret, DEV_ONLY_DEVICE_ACCESS_SECRET);
  });

  it('11. loads test configuration with isolated test defaults', () => {
    const cfg = validateEnv({ NODE_ENV: 'test' });
    assert.equal(cfg.nodeEnv, 'test');
    assert.equal(cfg.isTest, true);
    assert.equal(cfg.isProduction, false);
    assert.equal(cfg.jwt.accessSecret, TEST_ONLY_ACCESS_SECRET);
    assert.equal(cfg.rat.secret, TEST_ONLY_RAT_SECRET);
    assert.equal(cfg.deviceJwt.accessSecret, TEST_ONLY_DEVICE_ACCESS_SECRET);
    assert.notEqual(cfg.jwt.accessSecret, DEV_ONLY_ACCESS_SECRET);
    assert.notEqual(cfg.rat.secret, DEV_ONLY_RAT_SECRET);
  });

  it('12. never exposes secret or credential values in validation error messages', () => {
    const sensitiveSecret = 'super_secret_leaked_value_1234567890_must_not_appear';
    const shortSecret = 'weak_secret_987654321';
    const sensitiveMongo = 'mongodb://admin:MyTopSecretDbPass99@db.example.com/nexa';
    const sensitiveRedis = 'redis://default:MyRedisPass99@';

    // Collision error must not leak secret value
    try {
      validateEnv(
        createValidProdEnv({
          JWT_ACCESS_SECRET: sensitiveSecret,
          RAT_SECRET: sensitiveSecret,
        })
      );
      assert.fail('Expected collision error');
    } catch (err) {
      assert.equal(err.message.includes(sensitiveSecret), false);
    }

    // Weak secret error must not leak secret value
    try {
      validateEnv(createValidProdEnv({ JWT_ACCESS_SECRET: shortSecret }));
      assert.fail('Expected weak secret error');
    } catch (err) {
      assert.equal(err.message.includes(shortSecret), false);
    }

    // Invalid Mongo URI error must not leak credentials
    try {
      validateMongoUri({ NODE_ENV: 'production', MONGODB_URI: `${sensitiveMongo} extra` });
      assert.fail('Expected invalid Mongo URI error');
    } catch (err) {
      assert.equal(err.message.includes('MyTopSecretDbPass99'), false);
    }

    // Invalid Redis URL error must not leak credentials
    try {
      validateRedisUrl({ REDIS_URL: sensitiveRedis });
      assert.fail('Expected invalid Redis URL error');
    } catch (err) {
      assert.equal(err.message.includes('MyRedisPass99'), false);
    }
  });

  it('validates optional REDIS_URL, TRUST_PROXY, and CLIENT_ORIGIN when configured', () => {
    assert.equal(validateRedisUrl({}), null);
    assert.equal(validateRedisUrl({ REDIS_URL: 'redis://127.0.0.1:6379' }), 'redis://127.0.0.1:6379');
    assert.throws(() => validateRedisUrl({ REDIS_URL: 'http://127.0.0.1:6379' }), /CONFIGURATION_ERROR/);

    assert.equal(validateTrustProxy({}), undefined);
    assert.equal(validateTrustProxy({ TRUST_PROXY: 'true' }), true);
    assert.equal(validateTrustProxy({ TRUST_PROXY: 'false' }), false);
    assert.equal(validateTrustProxy({ TRUST_PROXY: '2' }), 2);
    assert.equal(validateTrustProxy({ TRUST_PROXY: 'loopback' }), 'loopback');
    assert.equal(validateTrustProxy({ TRUST_PROXY: '10.0.0.0/8' }), '10.0.0.0/8');
    assert.throws(() => validateTrustProxy({ TRUST_PROXY: 'invalid_proxy' }), /CONFIGURATION_ERROR/);

    assert.deepEqual(
      validateClientOrigins({
        NODE_ENV: 'production',
        CLIENT_ORIGIN: 'https://a.example.com, https://b.example.com/',
      }),
      ['https://a.example.com', 'https://b.example.com']
    );
    assert.throws(
      () => validateClientOrigins({ NODE_ENV: 'production', CLIENT_ORIGIN: '*' }),
      /CONFIGURATION_ERROR/
    );
    assert.throws(
      () => validateClientOrigins({ NODE_ENV: 'production', CLIENT_ORIGIN: 'not-a-url' }),
      /CONFIGURATION_ERROR/
    );
  });

  it('13. prevents .env from loading or backfilling missing secrets in production', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexa-dotenv-test-'));
    const tempEnvFile = path.join(tmpDir, '.env');
    try {
      fs.writeFileSync(
        tempEnvFile,
        [
          'MONGODB_URI=mongodb://127.0.0.1:27017/from_dotenv',
          'CLIENT_ORIGIN=https://from-dotenv.example.com',
          'JWT_ACCESS_SECRET=dotenv_jwt_access_secret_0123456789abcdef_0123456789',
          'JWT_REFRESH_SECRET=dotenv_jwt_refresh_secret_0123456789abcdef_0123456789',
          'RAT_SECRET=dotenv_rat_secret_0123456789abcdef_0123456789abcdef',
          'DEVICE_ACCESS_SECRET=dotenv_dev_access_secret_0123456789abcdef_0123456789',
          'DEVICE_REFRESH_SECRET=dotenv_dev_refresh_secret_0123456789abcdef_0123456789',
        ].join('\n')
      );

      // In production, loadDotenvIfNonProduction must refuse to load .env
      const prodEnv = { NODE_ENV: 'production' };
      const loadedProd = loadDotenvIfNonProduction(prodEnv, tempEnvFile);
      assert.equal(loadedProd, false);
      assert.equal(prodEnv.MONGODB_URI, undefined);
      assert.equal(prodEnv.JWT_ACCESS_SECRET, undefined);
      assert.throws(() => validateEnv(prodEnv), /CONFIGURATION_ERROR.*Missing required/);

      // In development/test, loadDotenvIfNonProduction loads .env normally
      const devEnv = { NODE_ENV: 'development' };
      const loadedDev = loadDotenvIfNonProduction(devEnv, tempEnvFile);
      assert.equal(loadedDev, true);
      assert.equal(devEnv.MONGODB_URI, 'mongodb://127.0.0.1:27017/from_dotenv');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('14. rejects malformed MongoDB hosts/ports and preserves valid standalone, SRV, and replica set URIs', () => {
    const invalidUris = [
      'mongodb://:27017/nexa',
      'mongodb://localhost:/nexa',
      'mongodb://localhost:abc/nexa',
      'mongodb://localhost:27017abc/nexa',
      'mongodb://localhost:0/nexa',
      'mongodb://localhost:65536/nexa',
      'mongodb://host1:27017,,host2:27017/nexa',
      'mongodb://[::1/nexa',
      'mongodb+srv://cluster0.example.mongodb.net:27017/nexa',
      'mongodb+srv://host1.example.net,host2.example.net/nexa',
    ];

    for (const badUri of invalidUris) {
      assert.throws(
        () => validateMongoUri({ NODE_ENV: 'production', MONGODB_URI: badUri }),
        /CONFIGURATION_ERROR/,
        `Expected invalid Mongo URI "${badUri}" to be rejected`
      );
    }

    const validUris = [
      'mongodb://127.0.0.1:27017/nexa',
      'mongodb://[::1]:27017/nexa',
      'mongodb://user:pass@host1:27017,host2:27018/nexa?replicaSet=rs0',
      'mongodb+srv://appuser:pass@cluster0.example.mongodb.net/nexa?retryWrites=true',
    ];

    for (const okUri of validUris) {
      assert.equal(
        validateMongoUri({ NODE_ENV: 'production', MONGODB_URI: okUri }),
        okUri
      );
    }
  });

  it('15. rejects low-entropy/repeated production secrets while accepting cryptographic secrets', () => {
    const weakSecrets = [
      'a'.repeat(32),
      '0'.repeat(64),
      'abab'.repeat(8),
      '12345678'.repeat(4),
      'aaaaaaaaaaaaaaaaaaaaaaaaabcdefgh',
      'abcdefghijklmnopqrstuvwxyz012345',
      'placeholder_secret_value_0123456789abcdef',
    ];

    for (const weak of weakSecrets) {
      assert.throws(
        () => validateEnv(createValidProdEnv({ JWT_ACCESS_SECRET: weak })),
        /CONFIGURATION_ERROR/,
        `Expected weak/low-entropy secret to be rejected`
      );
    }

    const strongSecrets = [
      crypto.randomBytes(32).toString('hex'),
      crypto.randomBytes(32).toString('base64url'),
      crypto.randomBytes(32).toString('base64'),
    ];

    for (const strong of strongSecrets) {
      const cfg = validateEnv(createValidProdEnv({ JWT_ACCESS_SECRET: strong }));
      assert.equal(cfg.jwt.accessSecret, strong);
    }
  });

  it('16. validates server.js startup error handling before app.js import hoisting', () => {
    const runServerExpectFail = (envOverrides) => {
      try {
        execFileSync(process.execPath, ['src/server.js'], {
          cwd: BACKEND_ROOT,
          env: {
            PATH: process.env.PATH,
            SystemRoot: process.env.SystemRoot,
            ...envOverrides,
          },
          encoding: 'utf8',
          stdio: 'pipe',
        });
        assert.fail('Expected server.js to exit with non-zero status');
      } catch (err) {
        return { status: err.status, stderr: err.stderr || '' };
      }
    };

    // Missing variables in production must fail cleanly without .env backfilling
    const missingRes = runServerExpectFail({ NODE_ENV: 'production' });
    assert.equal(missingRes.status, 1);
    assert.match(missingRes.stderr, /\[Startup Configuration Error\] CONFIGURATION_ERROR: Missing required MONGODB_URI in production/);

    // Invalid TRUST_PROXY must be caught by server.js startup handler (not uncaught in app.js)
    const proxyRes = runServerExpectFail(
      createValidProdEnv({ TRUST_PROXY: 'invalid_proxy' })
    );
    assert.equal(proxyRes.status, 1);
    assert.match(proxyRes.stderr, /\[Startup Configuration Error\] CONFIGURATION_ERROR: Invalid TRUST_PROXY value/);

    // Invalid NODE_ENV must be caught by server.js startup handler (not uncaught in rateLimit.middleware.js)
    const envRes = runServerExpectFail({ NODE_ENV: 'staging' });
    assert.equal(envRes.status, 1);
    assert.match(envRes.stderr, /\[Startup Configuration Error\] CONFIGURATION_ERROR: Invalid NODE_ENV/);
  });

  it('17. enforces production-only CORS origins and preserves development CORS', async () => {
    const prodApp = createApp({
      NODE_ENV: 'production',
      CLIENT_ORIGIN: 'https://app.nexa.example.com',
    });
    const prodServer = prodApp.listen(0);
    await new Promise((resolve) => prodServer.once('listening', resolve));
    const prodPort = prodServer.address().port;

    try {
      const allowedRes = await fetch(`http://127.0.0.1:${prodPort}/health`, {
        headers: { Origin: 'https://app.nexa.example.com' },
      });
      assert.equal(allowedRes.status, 200);
      assert.equal(
        allowedRes.headers.get('access-control-allow-origin'),
        'https://app.nexa.example.com'
      );

      for (const devOrigin of ['http://localhost:3000', 'http://127.0.0.1:5173']) {
        const blockedRes = await fetch(`http://127.0.0.1:${prodPort}/health`, {
          headers: { Origin: devOrigin },
        });
        assert.equal(blockedRes.status, 500);
        assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
      }
    } finally {
      await new Promise((resolve) => prodServer.close(resolve));
    }

    const devApp = createApp({ NODE_ENV: 'development' });
    const devServer = devApp.listen(0);
    await new Promise((resolve) => devServer.once('listening', resolve));
    const devPort = devServer.address().port;

    try {
      const devRes = await fetch(`http://127.0.0.1:${devPort}/health`, {
        headers: { Origin: 'http://localhost:3000' },
      });
      assert.equal(devRes.status, 200);
      assert.equal(
        devRes.headers.get('access-control-allow-origin'),
        'http://localhost:3000'
      );
    } finally {
      await new Promise((resolve) => devServer.close(resolve));
    }
  });
});
