const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { User, ROLES } = require('../models/User');
const { env } = require('../config/env');
const ApiError = require('../utils/ApiError');

function normalizeEmail(email) {
  return email ? String(email).trim().toLowerCase() : undefined;
}

function normalizePhone(phone) {
  if (!phone) return undefined;
  return String(phone).trim().replace(/[\s()-]/g, '');
}

function toSafeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email || null,
    phone: user.phone || null,
    role: user.role,
    isActive: user.isActive,
    isPaymentFlagged: Boolean(user.isPaymentFlagged),
    rating: user.rating || { avg: 0, count: 0 },
    createdAt: user.createdAt
  };
}

function signAccessToken(user) {
  if (!env.jwtAccessSecret) {
    throw new Error('JWT_ACCESS_SECRET is not configured');
  }
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

async function registerUser({ name, email, phone, password, role }) {
  if (role === ROLES.ADMIN) {
    throw new ApiError(403, 'FORBIDDEN_ROLE', 'Public registration as ADMIN is not permitted');
  }

  const normalizedEmail = normalizeEmail(email);
  const normalizedPhone = normalizePhone(phone);

  const orConditions = [];
  if (normalizedEmail) orConditions.push({ email: normalizedEmail });
  if (normalizedPhone) orConditions.push({ phone: normalizedPhone });

  const existing = await User.findOne({ $or: orConditions });
  if (existing) {
    throw new ApiError(409, 'EMAIL_OR_PHONE_ALREADY_EXISTS', 'An account with this email or phone already exists');
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptSaltRounds);

  try {
    const userPayload = {
      name: name.trim(),
      passwordHash,
      role
    };
    if (normalizedEmail) userPayload.email = normalizedEmail;
    if (normalizedPhone) userPayload.phone = normalizedPhone;

    const user = await User.create(userPayload);
    const accessToken = signAccessToken(user);

    return {
      user: toSafeUser(user),
      accessToken
    };
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(409, 'EMAIL_OR_PHONE_ALREADY_EXISTS', 'An account with this email or phone already exists');
    }
    throw err;
  }
}

async function loginUser({ identifier, password }) {
  const trimmed = identifier.trim();
  const normalizedEmail = normalizeEmail(trimmed);
  const normalizedPhone = normalizePhone(trimmed);

  const user = await User.findOne({
    $or: [{ email: normalizedEmail }, { phone: normalizedPhone }]
  }).select('+passwordHash');

  if (!user) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Account is deactivated');
  }

  const accessToken = signAccessToken(user);

  return {
    user: toSafeUser(user),
    accessToken
  };
}

async function getCurrentUser(userId) {
  const user = await User.findById(userId);
  if (!user || !user.isActive) {
    throw new ApiError(401, 'UNAUTHORIZED', 'User account is unavailable');
  }
  return toSafeUser(user);
}

module.exports = {
  registerUser,
  loginUser,
  getCurrentUser,
  toSafeUser,
  signAccessToken
};
