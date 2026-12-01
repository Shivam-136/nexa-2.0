import { resolveNodeEnv } from '../config/env.js';

/**
 * Global error handling middleware for NEXA 2.0 backend.
 */
export function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  const statusCode = err.statusCode || err.status || 500;
  const message = err.message || 'Internal Server Error';
  const isDev = resolveNodeEnv() === 'development';

  console.error(`[Server Error] ${req.method} ${req.url}:`, {
    status: statusCode,
    message,
    stack: isDev ? err.stack : undefined,
  });

  return res.status(statusCode).json({
    success: false,
    error: message,
    ...(isDev && { details: err.stack }),
  });
}

/**
 * 404 Route Not Found handler.
 */
export function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    error: `Endpoint not found: ${req.method} ${req.originalUrl}`,
  });
}
