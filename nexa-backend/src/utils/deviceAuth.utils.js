import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { hashToken } from './auth.utils.js';
import { SecurityError } from './security.errors.js';
import {
  getDeviceJwtExpiresConfig,
  validateDeviceJwtSecrets,
} from '../config/env.js';

export const DEVICE_ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
export const DEVICE_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Validates and returns isolated { accessSecret, refreshSecret } for device JWTs.
 * Delegates to centralized environment configuration.
 */
export function validateDeviceJwtSecretsConfig() {
  return validateDeviceJwtSecrets();
}

/**
 * Signs a short-lived device access JWT bound to deviceId, userId, and deviceGeneration.
 */
export function signDeviceAccessToken(
  { deviceId, userId, deviceGeneration },
  expiresIn = getDeviceJwtExpiresConfig().accessExpiresIn
) {
  const { accessSecret } = validateDeviceJwtSecretsConfig();
  return jwt.sign(
    {
      typ: 'nexa_device_access',
      sub: deviceId,
      deviceId,
      userId: String(userId),
      deviceGeneration: Number(deviceGeneration),
      jti: crypto.randomUUID(),
    },
    accessSecret,
    {
      algorithm: 'HS256',
      expiresIn,
    }
  );
}

/**
 * Signs a device refresh JWT bound to deviceId, userId, and deviceGeneration.
 */
export function signDeviceRefreshToken(
  { deviceId, userId, deviceGeneration },
  expiresIn = getDeviceJwtExpiresConfig().refreshExpiresIn
) {
  const { refreshSecret } = validateDeviceJwtSecretsConfig();
  return jwt.sign(
    {
      typ: 'nexa_device_refresh',
      sub: deviceId,
      deviceId,
      userId: String(userId),
      deviceGeneration: Number(deviceGeneration),
      tokenId: crypto.randomUUID(),
    },
    refreshSecret,
    {
      algorithm: 'HS256',
      expiresIn,
    }
  );
}

/**
 * Verifies a device access JWT and enforces its type claim.
 */
export function verifyDeviceAccessToken(token) {
  const { accessSecret } = validateDeviceJwtSecretsConfig();
  const payload = jwt.verify(token, accessSecret, { algorithms: ['HS256'] });
  if (!payload || payload.typ !== 'nexa_device_access') {
    throw new SecurityError('INVALID_DEVICE_TOKEN_TYPE: Expected device access token', 401);
  }
  return payload;
}

/**
 * Verifies a device refresh JWT and enforces its type claim.
 */
export function verifyDeviceRefreshToken(token) {
  const { refreshSecret } = validateDeviceJwtSecretsConfig();
  const payload = jwt.verify(token, refreshSecret, { algorithms: ['HS256'] });
  if (!payload || payload.typ !== 'nexa_device_refresh') {
    throw new SecurityError('INVALID_DEVICE_TOKEN_TYPE: Expected device refresh token', 401);
  }
  return payload;
}

/**
 * Constant-time comparison between a raw token and its stored SHA-256 hex digest.
 */
export function verifyHashedDeviceToken(rawToken, storedHexHash) {
  if (typeof rawToken !== 'string' || typeof storedHexHash !== 'string' || !storedHexHash) {
    return false;
  }
  const calculatedHex = hashToken(rawToken);
  const calcBuf = Buffer.from(calculatedHex, 'hex');
  const storedBuf = Buffer.from(storedHexHash, 'hex');
  if (calcBuf.length === 0 || calcBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(calcBuf, storedBuf);
}

export { hashToken };
