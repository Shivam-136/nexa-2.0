import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SecurityError } from '../utils/security.errors.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_DOTENV_PATH = path.resolve(__dirname, '../../.env');

/**
 * Loads local .env ONLY in non-production environments (development / test).
 * Production must rely exclusively on externally injected environment variables
 * so a stray .env file on disk can never backfill missing production secrets.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @param {string} [dotenvPath=DEFAULT_DOTENV_PATH]
 * @returns {boolean} True if dotenv loading was attempted, false if skipped in production
 */
export function loadDotenvIfNonProduction(env = process.env, dotenvPath = DEFAULT_DOTENV_PATH) {
  const initialNodeEnv = (env.NODE_ENV || '').trim();
  if (initialNodeEnv === 'production') {
    return false;
  }
  dotenv.config({ path: dotenvPath, processEnv: env });
  return true;
}

// Load .env once from nexa-backend root only when not running in production
loadDotenvIfNonProduction();

export const VALID_NODE_ENVS = new Set(['development', 'test', 'production']);

// Isolated non-production fallback secrets (never valid in production)
export const TEST_ONLY_ACCESS_SECRET = 'nexa_isolated_test_jwt_access_secret_not_for_prod_00001';
export const TEST_ONLY_REFRESH_SECRET = 'nexa_isolated_test_jwt_refresh_secret_not_for_prod_00002';
export const DEV_ONLY_ACCESS_SECRET = 'nexa_isolated_dev_jwt_access_secret_local_only_00001';
export const DEV_ONLY_REFRESH_SECRET = 'nexa_isolated_dev_jwt_refresh_secret_local_only_00002';

export const TEST_ONLY_RAT_SECRET = 'nexa_isolated_test_rat_secret_not_for_production_use_00000';
export const DEV_ONLY_RAT_SECRET = 'nexa_isolated_dev_rat_secret_local_only_not_for_prod_00000';

export const TEST_ONLY_DEVICE_ACCESS_SECRET = 'nexa_isolated_test_device_access_secret_not_prod_00001';
export const TEST_ONLY_DEVICE_REFRESH_SECRET = 'nexa_isolated_test_device_refresh_secret_not_prod_00002';
export const DEV_ONLY_DEVICE_ACCESS_SECRET = 'nexa_isolated_dev_device_access_secret_local_00001';
export const DEV_ONLY_DEVICE_REFRESH_SECRET = 'nexa_isolated_dev_device_refresh_secret_local_00002';

export const KNOWN_INSECURE_SECRETS = new Set([
  'nexa_dev_access_secret_super_secure_key_12345',
  'nexa_dev_refresh_secret_super_secure_key_67890',
  'your_jwt_access_secret_min_32_chars',
  'your_jwt_refresh_secret_min_32_chars',
  'your_rat_secret_min_32_chars',
  'your_device_access_secret_min_32_chars',
  'your_device_refresh_secret_min_32_chars',
  'changeme',
  'secret',
  'password',
  'default',
  TEST_ONLY_ACCESS_SECRET,
  TEST_ONLY_REFRESH_SECRET,
  DEV_ONLY_ACCESS_SECRET,
  DEV_ONLY_REFRESH_SECRET,
  TEST_ONLY_RAT_SECRET,
  DEV_ONLY_RAT_SECRET,
  TEST_ONLY_DEVICE_ACCESS_SECRET,
  TEST_ONLY_DEVICE_REFRESH_SECRET,
  DEV_ONLY_DEVICE_ACCESS_SECRET,
  DEV_ONLY_DEVICE_REFRESH_SECRET,
]);

const DEFAULT_PORT = 5000;
const DEFAULT_MONGODB_URI = 'mongodb://127.0.0.1:27017/nexa';
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
const DEFAULT_OLLAMA_TIMEOUT_MS = 60000;
const DEFAULT_OLLAMA_MODEL = 'llama3.2';
const DEFAULT_DEVICE_HEARTBEAT_STALE_MS = 90000;

const TRUST_PROXY_PRESETS = new Set(['loopback', 'linklocal', 'uniquelocal']);
const IPV4_OR_CIDR_RE =
  /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}(?:\/(?:3[0-2]|[12]?\d))?$/;

/**
 * Resolves and validates NODE_ENV.
 * Falls back to 'test' when NODE_TEST_CONTEXT is active and NODE_ENV is unset,
 * otherwise 'development'. Throws if an explicit NODE_ENV is unrecognized.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {'development' | 'test' | 'production'}
 */
export function resolveNodeEnv(env = process.env) {
  const raw = env.NODE_ENV;
  if (raw === undefined || String(raw).trim() === '') {
    return env.NODE_TEST_CONTEXT ? 'test' : 'development';
  }
  const normalized = String(raw).trim();
  if (!VALID_NODE_ENVS.has(normalized)) {
    throw new SecurityError(
      `CONFIGURATION_ERROR: Invalid NODE_ENV "${normalized}". Must be one of: development, test, production`,
      500
    );
  }
  return normalized;
}

/**
 * Returns true if running in an automated test environment.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {boolean}
 */
export function isTestEnvironment(env = process.env) {
  return resolveNodeEnv(env) === 'test';
}

/**
 * Checks if a secret value is a known insecure default or placeholder.
 * Never logs or includes the secret value in any output.
 *
 * @param {string} value
 * @returns {boolean}
 */
function isInsecureSecret(value) {
  if (KNOWN_INSECURE_SECRETS.has(value)) return true;
  const lower = value.toLowerCase();
  if (KNOWN_INSECURE_SECRETS.has(lower)) return true;
  if (
    lower.startsWith('your_') ||
    lower.startsWith('replace_') ||
    lower.startsWith('changeme') ||
    lower.startsWith('example_') ||
    lower.startsWith('placeholder_') ||
    lower.startsWith('dummy_')
  ) {
    return true;
  }
  return false;
}

/**
 * Calculates per-character Shannon entropy (bits/char) for a string.
 *
 * @param {string} value
 * @returns {number}
 */
function calculateShannonEntropy(value) {
  const counts = new Map();
  for (const ch of value) {
    counts.set(ch, (counts.get(ch) || 0) + 1);
  }
  let entropy = 0;
  const len = value.length;
  for (const count of counts.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

/**
 * Checks whether a production secret has insufficient entropy or trivial repetition/sequences.
 * Preserves valid hex, base64, base64url, and cryptographic passphrases without restrictive charset rules.
 *
 * @param {string} value
 * @returns {boolean}
 */
function isLowEntropySecret(value) {
  const uniqueChars = new Set(value).size;
  if (uniqueChars < 8) {
    return true;
  }

  // Reject pure repeating chunk patterns (e.g. "12345678".repeat(4), "abcd".repeat(8))
  if (/^(.{1,16})\1+$/.test(value)) {
    return true;
  }

  // Reject low per-character Shannon entropy (e.g. "aaaaaaaaaaaaaaaaaaaaaaaaabcdefgh")
  if (calculateShannonEntropy(value) < 2.5) {
    return true;
  }

  // Reject trivial long monotonic ASCII sequences (e.g. "0123456789..." or "abcdef...")
  let sequentialRun = 1;
  for (let i = 1; i < value.length; i += 1) {
    const diff = value.charCodeAt(i) - value.charCodeAt(i - 1);
    if (diff === 1 || diff === -1) {
      sequentialRun += 1;
      if (sequentialRun >= 16) return true;
    } else {
      sequentialRun = 1;
    }
  }

  return false;
}

/**
 * Validates a single secret in production (required, >= 32 chars, not insecure/dev/test, sufficient entropy).
 * Never includes the secret value in error messages.
 *
 * @param {string} name
 * @param {string} value
 */
function assertProductionSecretValid(name, value) {
  if (!value) {
    throw new SecurityError(
      `CONFIGURATION_ERROR: Missing required ${name} in production`,
      500
    );
  }
  if (value.length < 32) {
    throw new SecurityError(
      `CONFIGURATION_ERROR: ${name} must be at least 32 characters in production`,
      500
    );
  }
  if (isInsecureSecret(value)) {
    throw new SecurityError(
      `CONFIGURATION_ERROR: Insecure default or non-production ${name} is prohibited in production`,
      500
    );
  }
  if (isLowEntropySecret(value)) {
    throw new SecurityError(
      `CONFIGURATION_ERROR: ${name} has insufficient entropy or trivial repetition in production`,
      500
    );
  }
}

/**
 * Checks pairwise collisions among a map of secret names to non-empty secret values.
 * Never includes secret values in error messages.
 *
 * @param {Array<[string, string]>} entries
 */
function assertDistinctSecrets(entries) {
  const seen = new Map();
  for (const [name, value] of entries) {
    if (!value) continue;
    const existingName = seen.get(value);
    if (existingName) {
      const involvesDevice =
        name.startsWith('DEVICE_') || existingName.startsWith('DEVICE_');
      const involvesUserOrRat =
        name.startsWith('JWT_') ||
        name === 'RAT_SECRET' ||
        existingName.startsWith('JWT_') ||
        existingName === 'RAT_SECRET';

      if (involvesDevice && involvesUserOrRat) {
        throw new SecurityError(
          `CONFIGURATION_ERROR: ${name} and ${existingName} must be distinct from user JWT and RAT secrets in production`,
          500
        );
      }
      throw new SecurityError(
        `CONFIGURATION_ERROR: ${name} and ${existingName} must be distinct in production`,
        500
      );
    }
    seen.set(value, name);
  }
}

/**
 * Validates and returns user JWT { accessSecret, refreshSecret }.
 * Fails closed in production. Isolates dev and test environments.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {{ accessSecret: string, refreshSecret: string }}
 */
export function validateJwtSecrets(env = process.env) {
  const nodeEnv = resolveNodeEnv(env);
  const envAccess = (env.JWT_ACCESS_SECRET || '').trim();
  const envRefresh = (env.JWT_REFRESH_SECRET || '').trim();

  if (nodeEnv === 'production') {
    assertProductionSecretValid('JWT_ACCESS_SECRET', envAccess);
    assertProductionSecretValid('JWT_REFRESH_SECRET', envRefresh);
    assertDistinctSecrets([
      ['JWT_ACCESS_SECRET', envAccess],
      ['JWT_REFRESH_SECRET', envRefresh],
    ]);
    return { accessSecret: envAccess, refreshSecret: envRefresh };
  }

  if (nodeEnv === 'test') {
    return {
      accessSecret: envAccess || TEST_ONLY_ACCESS_SECRET,
      refreshSecret: envRefresh || TEST_ONLY_REFRESH_SECRET,
    };
  }

  return {
    accessSecret: envAccess || DEV_ONLY_ACCESS_SECRET,
    refreshSecret: envRefresh || DEV_ONLY_REFRESH_SECRET,
  };
}

/**
 * Validates and returns the RAT signing secret.
 * Fails closed in production and ensures distinctness from JWT_ACCESS_SECRET and JWT_REFRESH_SECRET.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {string}
 */
export function validateRatSecret(env = process.env) {
  const nodeEnv = resolveNodeEnv(env);
  const ratSecret = (env.RAT_SECRET || '').trim();

  if (nodeEnv === 'production') {
    assertProductionSecretValid('RAT_SECRET', ratSecret);
    const jwtAccess = (env.JWT_ACCESS_SECRET || '').trim();
    const jwtRefresh = (env.JWT_REFRESH_SECRET || '').trim();
    assertDistinctSecrets([
      ['RAT_SECRET', ratSecret],
      ['JWT_ACCESS_SECRET', jwtAccess],
      ['JWT_REFRESH_SECRET', jwtRefresh],
    ]);
    return ratSecret;
  }

  if (ratSecret) {
    if (ratSecret.length < 32) {
      throw new SecurityError(
        'CONFIGURATION_ERROR: RAT_SECRET must be at least 32 characters',
        500
      );
    }
    return ratSecret;
  }

  return nodeEnv === 'test' ? TEST_ONLY_RAT_SECRET : DEV_ONLY_RAT_SECRET;
}

/**
 * Validates and returns isolated { accessSecret, refreshSecret } for device JWTs.
 * Fails closed in production and detects collisions with user JWT and RAT secrets.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {{ accessSecret: string, refreshSecret: string }}
 */
export function validateDeviceJwtSecrets(env = process.env) {
  const nodeEnv = resolveNodeEnv(env);
  const envAccess = (env.DEVICE_ACCESS_SECRET || '').trim();
  const envRefresh = (env.DEVICE_REFRESH_SECRET || '').trim();

  if (nodeEnv === 'production') {
    assertProductionSecretValid('DEVICE_ACCESS_SECRET', envAccess);
    assertProductionSecretValid('DEVICE_REFRESH_SECRET', envRefresh);

    const userAccess = (env.JWT_ACCESS_SECRET || '').trim();
    const userRefresh = (env.JWT_REFRESH_SECRET || '').trim();
    const ratSecret = (env.RAT_SECRET || '').trim();

    assertDistinctSecrets([
      ['DEVICE_ACCESS_SECRET', envAccess],
      ['DEVICE_REFRESH_SECRET', envRefresh],
      ['JWT_ACCESS_SECRET', userAccess],
      ['JWT_REFRESH_SECRET', userRefresh],
      ['RAT_SECRET', ratSecret],
    ]);

    return { accessSecret: envAccess, refreshSecret: envRefresh };
  }

  if (nodeEnv === 'test') {
    return {
      accessSecret: envAccess || TEST_ONLY_DEVICE_ACCESS_SECRET,
      refreshSecret: envRefresh || TEST_ONLY_DEVICE_REFRESH_SECRET,
    };
  }

  return {
    accessSecret: envAccess || DEV_ONLY_DEVICE_ACCESS_SECRET,
    refreshSecret: envRefresh || DEV_ONLY_DEVICE_REFRESH_SECRET,
  };
}

/**
 * Validates PORT (1..65535 integer, defaults to 5000 when unset).
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {number}
 */
export function validatePort(env = process.env) {
  const raw = env.PORT;
  if (raw === undefined || String(raw).trim() === '') {
    return DEFAULT_PORT;
  }
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: PORT must be an integer between 1 and 65535',
      500
    );
  }
  const port = Number.parseInt(trimmed, 10);
  if (port < 1 || port > 65535) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: PORT must be between 1 and 65535',
      500
    );
  }
  return port;
}

/**
 * Validates a single MongoDB host[:port] entry (supports hostname, IPv4, and bracketed IPv6).
 * Rejects empty hostnames, malformed ports, and out-of-range ports.
 *
 * @param {string} hostEntry
 * @param {boolean} isSrv
 */
function assertValidMongoHostEntry(hostEntry, isSrv) {
  if (!hostEntry || hostEntry.trim() === '') {
    throw new SecurityError(
      'CONFIGURATION_ERROR: MONGODB_URI must specify a valid host',
      500
    );
  }

  let hostname = '';
  let portStr = null;

  if (hostEntry.startsWith('[')) {
    const closeIdx = hostEntry.indexOf(']');
    if (closeIdx <= 1) {
      throw new SecurityError(
        'CONFIGURATION_ERROR: MONGODB_URI contains an invalid IPv6 host',
        500
      );
    }
    hostname = hostEntry.slice(1, closeIdx);
    const remainder = hostEntry.slice(closeIdx + 1);
    if (remainder.length > 0) {
      if (!remainder.startsWith(':')) {
        throw new SecurityError(
          'CONFIGURATION_ERROR: MONGODB_URI contains a malformed host/port',
          500
        );
      }
      portStr = remainder.slice(1);
    }
  } else {
    if (hostEntry.includes('[') || hostEntry.includes(']')) {
      throw new SecurityError(
        'CONFIGURATION_ERROR: MONGODB_URI contains an invalid host',
        500
      );
    }
    const colonCount = (hostEntry.match(/:/g) || []).length;
    if (colonCount > 1) {
      throw new SecurityError(
        'CONFIGURATION_ERROR: MONGODB_URI contains a malformed host or unbracketed IPv6 address',
        500
      );
    }
    if (colonCount === 1) {
      const idx = hostEntry.indexOf(':');
      hostname = hostEntry.slice(0, idx);
      portStr = hostEntry.slice(idx + 1);
    } else {
      hostname = hostEntry;
    }
  }

  if (!hostname || hostname.trim() === '' || /[@/\\]/.test(hostname)) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: MONGODB_URI must specify a valid hostname',
      500
    );
  }

  if (portStr !== null) {
    if (isSrv) {
      throw new SecurityError(
        'CONFIGURATION_ERROR: mongodb+srv:// URI must not specify a port',
        500
      );
    }
    if (!/^\d+$/.test(portStr)) {
      throw new SecurityError(
        'CONFIGURATION_ERROR: MONGODB_URI contains a malformed port',
        500
      );
    }
    const port = Number.parseInt(portStr, 10);
    if (port < 1 || port > 65535) {
      throw new SecurityError(
        'CONFIGURATION_ERROR: MONGODB_URI port must be between 1 and 65535',
        500
      );
    }
  }
}

/**
 * Validates MONGODB_URI. Required in production; defaults to local MongoDB in dev/test.
 * Rejects empty hostnames, malformed ports, and out-of-range ports while preserving
 * valid mongodb:// (including replica sets) and mongodb+srv:// URIs.
 * Never exposes URI credentials in error messages.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {string}
 */
export function validateMongoUri(env = process.env) {
  const nodeEnv = resolveNodeEnv(env);
  const raw = (env.MONGODB_URI || '').trim();

  if (!raw) {
    if (nodeEnv === 'production') {
      throw new SecurityError(
        'CONFIGURATION_ERROR: Missing required MONGODB_URI in production',
        500
      );
    }
    return DEFAULT_MONGODB_URI;
  }

  if (/\s/.test(raw)) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: MONGODB_URI must not contain whitespace',
      500
    );
  }

  const schemeMatch = raw.match(/^(mongodb(?:\+srv)?):\/\/(.+)$/);
  if (!schemeMatch) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: MONGODB_URI must start with mongodb:// or mongodb+srv://',
      500
    );
  }

  const isSrv = schemeMatch[1] === 'mongodb+srv';
  const afterScheme = schemeMatch[2];
  const sepIdx = afterScheme.search(/[/?]/);
  const authority = sepIdx === -1 ? afterScheme : afterScheme.slice(0, sepIdx);
  const atIdx = authority.lastIndexOf('@');

  if (atIdx === 0) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: MONGODB_URI must not have empty userinfo before @',
      500
    );
  }

  const hostsStr = atIdx === -1 ? authority : authority.slice(atIdx + 1);
  if (!hostsStr || hostsStr.trim() === '') {
    throw new SecurityError(
      'CONFIGURATION_ERROR: MONGODB_URI must specify a valid host',
      500
    );
  }

  const hostEntries = hostsStr.split(',');
  if (isSrv && hostEntries.length > 1) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: mongodb+srv:// URI must specify a single host',
      500
    );
  }

  for (const entry of hostEntries) {
    assertValidMongoHostEntry(entry, isSrv);
  }

  return raw;
}

/**
 * Validates CLIENT_ORIGIN. Required in production; supports comma-separated HTTP/HTTPS origins.
 * Rejects wildcard '*' and malformed URLs.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {string[]}
 */
export function validateClientOrigins(env = process.env) {
  const nodeEnv = resolveNodeEnv(env);
  const raw = (env.CLIENT_ORIGIN || '').trim();

  if (!raw) {
    if (nodeEnv === 'production') {
      throw new SecurityError(
        'CONFIGURATION_ERROR: Missing required CLIENT_ORIGIN in production',
        500
      );
    }
    return [];
  }

  const parts = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: CLIENT_ORIGIN must contain at least one valid origin',
      500
    );
  }

  const normalized = [];
  for (const origin of parts) {
    if (origin === '*') {
      throw new SecurityError(
        'CONFIGURATION_ERROR: CLIENT_ORIGIN wildcard "*" is prohibited',
        500
      );
    }
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new SecurityError(
        'CONFIGURATION_ERROR: CLIENT_ORIGIN contains an invalid URL',
        500
      );
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new SecurityError(
        'CONFIGURATION_ERROR: CLIENT_ORIGIN must use http:// or https://',
        500
      );
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new SecurityError(
        'CONFIGURATION_ERROR: CLIENT_ORIGIN must not contain credentials, query params, or fragments',
        500
      );
    }
    normalized.push(parsed.origin);
  }

  return normalized;
}

/**
 * Validates optional REDIS_URL when configured.
 * Never exposes credentials in error messages.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {string | null}
 */
export function validateRedisUrl(env = process.env) {
  const raw = (env.REDIS_URL || '').trim();
  if (!raw) return null;

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new SecurityError(
      'CONFIGURATION_ERROR: REDIS_URL must be a valid URL',
      500
    );
  }

  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new SecurityError(
      'CONFIGURATION_ERROR: REDIS_URL must use redis:// or rediss://',
      500
    );
  }

  if (!parsed.hostname) {
    throw new SecurityError(
      'CONFIGURATION_ERROR: REDIS_URL must include a hostname',
      500
    );
  }

  return raw;
}

/**
 * Validates optional TRUST_PROXY when configured.
 * Supports boolean ('true'/'false'), non-negative integer hop count,
 * Express presets ('loopback', 'linklocal', 'uniquelocal'), or IPv4/CIDR list.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {boolean | number | string | string[] | undefined}
 */
export function validateTrustProxy(env = process.env) {
  const raw = env.TRUST_PROXY;
  if (raw === undefined || String(raw).trim() === '') {
    return undefined;
  }

  const trimmed = String(raw).trim();
  const lower = trimmed.toLowerCase();

  if (lower === 'true') return true;
  if (lower === 'false') return false;

  if (/^\d+$/.test(trimmed)) {
    const hops = Number.parseInt(trimmed, 10);
    if (hops >= 0 && hops <= 100) return hops;
  }

  if (TRUST_PROXY_PRESETS.has(lower)) {
    return lower;
  }

  const parts = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (
    parts.length > 0 &&
    parts.every((p) => TRUST_PROXY_PRESETS.has(p.toLowerCase()) || IPV4_OR_CIDR_RE.test(p))
  ) {
    return parts.length === 1 ? parts[0] : parts;
  }

  throw new SecurityError(
    'CONFIGURATION_ERROR: Invalid TRUST_PROXY value',
    500
  );
}

export function getJwtExpiresConfig(env = process.env) {
  return {
    accessExpiresIn: (env.JWT_ACCESS_EXPIRES_IN || '').trim() || '15m',
    refreshExpiresIn: (env.JWT_REFRESH_EXPIRES_IN || '').trim() || '7d',
  };
}

export function getDeviceJwtExpiresConfig(env = process.env) {
  return {
    accessExpiresIn: (env.DEVICE_ACCESS_EXPIRES_IN || '').trim() || '15m',
    refreshExpiresIn: (env.DEVICE_REFRESH_EXPIRES_IN || '').trim() || '7d',
  };
}

export function getDeviceHeartbeatStaleMs(env = process.env) {
  const raw = env.DEVICE_HEARTBEAT_STALE_MS;
  return raw && Number(raw) > 0 ? Number(raw) : DEFAULT_DEVICE_HEARTBEAT_STALE_MS;
}

export function getGeminiEnvConfig(env = process.env) {
  return {
    apiKey: (env.GEMINI_API_KEY || '').trim(),
    model: (env.GEMINI_MODEL || '').trim() || DEFAULT_GEMINI_MODEL,
  };
}

export function getOllamaEnvConfig(env = process.env) {
  const timeoutRaw = env.OLLAMA_REQUEST_TIMEOUT_MS;
  const timeoutParsed = timeoutRaw ? Number.parseInt(timeoutRaw, 10) : NaN;
  return {
    baseUrl: (env.OLLAMA_BASE_URL || '').trim() || DEFAULT_OLLAMA_BASE_URL,
    requestTimeoutMs:
      !Number.isNaN(timeoutParsed) && timeoutParsed > 0
        ? timeoutParsed
        : DEFAULT_OLLAMA_TIMEOUT_MS,
    model: (env.OLLAMA_MODEL || '').trim() || DEFAULT_OLLAMA_MODEL,
  };
}

/**
 * Validates and returns the full centralized backend environment configuration.
 * Fails closed in production if any required variable is missing, weak, insecure,
 * malformed, or collides with another secret.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 */
export function validateEnv(env = process.env) {
  const nodeEnv = resolveNodeEnv(env);
  const port = validatePort(env);
  const mongoUri = validateMongoUri(env);
  const clientOrigins = validateClientOrigins(env);
  const redisUrl = validateRedisUrl(env);
  const trustProxy = validateTrustProxy(env);

  const jwtSecrets = validateJwtSecrets(env);
  const ratSecret = validateRatSecret(env);
  const deviceJwtSecrets = validateDeviceJwtSecrets(env);

  // Full cross-secret collision check across all 5 secrets in production
  if (nodeEnv === 'production') {
    assertDistinctSecrets([
      ['JWT_ACCESS_SECRET', jwtSecrets.accessSecret],
      ['JWT_REFRESH_SECRET', jwtSecrets.refreshSecret],
      ['RAT_SECRET', ratSecret],
      ['DEVICE_ACCESS_SECRET', deviceJwtSecrets.accessSecret],
      ['DEVICE_REFRESH_SECRET', deviceJwtSecrets.refreshSecret],
    ]);
  }

  const jwtExpires = getJwtExpiresConfig(env);
  const deviceJwtExpires = getDeviceJwtExpiresConfig(env);

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    isDevelopment: nodeEnv === 'development',
    isTest: nodeEnv === 'test',
    port,
    mongoUri,
    clientOrigin: clientOrigins[0] || '',
    clientOrigins,
    redisUrl,
    trustProxy,
    jwt: {
      accessSecret: jwtSecrets.accessSecret,
      refreshSecret: jwtSecrets.refreshSecret,
      accessExpiresIn: jwtExpires.accessExpiresIn,
      refreshExpiresIn: jwtExpires.refreshExpiresIn,
    },
    rat: {
      secret: ratSecret,
    },
    deviceJwt: {
      accessSecret: deviceJwtSecrets.accessSecret,
      refreshSecret: deviceJwtSecrets.refreshSecret,
      accessExpiresIn: deviceJwtExpires.accessExpiresIn,
      refreshExpiresIn: deviceJwtExpires.refreshExpiresIn,
    },
    deviceHeartbeatStaleMs: getDeviceHeartbeatStaleMs(env),
    gemini: getGeminiEnvConfig(env),
    ollama: getOllamaEnvConfig(env),
  };
}
