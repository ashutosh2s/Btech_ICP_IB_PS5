const jwt = require('jsonwebtoken');
const { User } = require('../models/User');
const { env } = require('../config/env');
const ApiError = require('../utils/ApiError');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Missing or malformed authorization header');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Authentication token is required');
    }

    if (!env.jwtAccessSecret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }

    const decoded = jwt.verify(token, env.jwtAccessSecret);
    if (!decoded || !decoded.sub) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid authentication token');
    }

    const user = await User.findById(decoded.sub).select('_id role isActive');
    if (!user || !user.isActive) {
      throw new ApiError(401, 'UNAUTHORIZED', 'User account is inactive or no longer exists');
    }

    req.user = {
      id: user._id.toString(),
      role: user.role
    };

    return next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return next(new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token'));
    }
    return next(err);
  }
}

module.exports = { authenticate };
