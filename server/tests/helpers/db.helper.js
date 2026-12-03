process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test_jwt_secret_key_for_rapido_lite_32_chars';
process.env.OTP_HMAC_SECRET = process.env.OTP_HMAC_SECRET || 'test_otp_hmac_secret_key_rapido_lite';
process.env.BCRYPT_SALT_ROUNDS = process.env.BCRYPT_SALT_ROUNDS || '4';

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

let replSet;

async function startTestDb() {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1 }
  });
  const uri = replSet.getUri();
  await mongoose.connect(uri);
  // Ensure indexes are built before tests rely on unique constraints
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init())
  );
  return uri;
}

async function clearTestDb() {
  const collections = mongoose.connection.collections;
  await Promise.all(
    Object.values(collections).map((collection) => collection.deleteMany({}))
  );
}

async function stopTestDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (replSet) {
    await replSet.stop();
  }
}

module.exports = {
  startTestDb,
  clearTestDb,
  stopTestDb
};
