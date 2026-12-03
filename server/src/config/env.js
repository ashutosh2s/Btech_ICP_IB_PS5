const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGO_URI || '',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '1d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS) || 12,
  otpTtlMinutes: Number(process.env.OTP_TTL_MINUTES) || 5,
  otpHmacSecret: process.env.OTP_HMAC_SECRET || process.env.JWT_ACCESS_SECRET || '',
  minFarePaise: Number(process.env.MIN_FARE_PAISE) || 3000
};

function assertRequiredEnv(keys = ['MONGO_URI', 'JWT_ACCESS_SECRET']) {
  const missing = keys.filter((key) => !process.env[key] || String(process.env[key]).trim() === '');
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

module.exports = { env, assertRequiredEnv };
