const dns = require('dns');
const mongoose = require('mongoose');

async function connectDB(uri) {
  if (!uri) {
    throw new Error('MONGO_URI is required to connect to MongoDB');
  }

  mongoose.set('strictQuery', true);

  try {
    return await mongoose.connect(uri);
  } catch (err) {
    // On some Windows/local networks, Node's c-ares resolver gets ECONNREFUSED on SRV lookups.
    if (
      uri.startsWith('mongodb+srv://') &&
      (err.code === 'ECONNREFUSED' || err.code === 'ETIMEOUT' || /querySrv/i.test(err.message))
    ) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
      return await mongoose.connect(uri);
    }
    throw err;
  }
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDB, disconnectDB };
