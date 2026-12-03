const crypto = require('crypto');
const { env } = require('../config/env');

const MAX_OTP_ATTEMPTS = 5;

function generateOtp() {
  return crypto.randomInt(0, 10000).toString().padStart(4, '0');
}

function getHmacSecret() {
  const secret = env.otpHmacSecret || env.jwtAccessSecret;
  if (!secret) {
    throw new Error('OTP_HMAC_SECRET or JWT_ACCESS_SECRET must be configured');
  }
  return secret;
}

function hashOtp(otp, rideId) {
  return crypto
    .createHmac('sha256', getHmacSecret())
    .update(`${String(rideId)}:${String(otp)}`)
    .digest('hex');
}

function verifyOtpHash(otp, rideId, storedHash) {
  if (!storedHash || !otp) return false;
  const candidateHash = hashOtp(otp, rideId);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getOtpExpiryDate(now = new Date()) {
  const ttlMinutes = env.otpTtlMinutes || 5;
  return new Date(now.getTime() + ttlMinutes * 60 * 1000);
}

module.exports = {
  MAX_OTP_ATTEMPTS,
  generateOtp,
  hashOtp,
  verifyOtpHash,
  getOtpExpiryDate
};
