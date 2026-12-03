const ApiError = require('../utils/ApiError');
const { env } = require('../config/env');

function notFoundHandler(req, res, next) {
  next(new ApiError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_SERVER_ERROR';
  let message = err.message || 'An unexpected error occurred';
  let details = err.details;

  if (err.name === 'ValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(', ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid ${err.path || 'identifier'}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_KEY';
    const fields = Object.keys(err.keyPattern || {});
    message = fields.length > 0 ? `Duplicate value for ${fields.join(', ')}` : 'Duplicate resource';
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'UNAUTHORIZED';
    message = 'Invalid or expired authentication token';
  }

  // Never leak raw internal errors or MongoDB internals in production
  if (statusCode === 500 && env.nodeEnv === 'production') {
    message = 'Internal server error';
    details = undefined;
  }

  const body = {
    success: false,
    error: {
      code,
      message
    }
  };

  if (details && env.nodeEnv !== 'production') {
    body.error.details = details;
  }

  if (statusCode >= 500 && env.nodeEnv !== 'test') {
    console.error(`[Error ${statusCode}] ${code}: ${err.message}`);
  }

  res.status(statusCode).json(body);
}

module.exports = { notFoundHandler, errorHandler };
