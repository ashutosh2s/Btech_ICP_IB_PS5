const http = require('http');
const { env, assertRequiredEnv } = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { createApp } = require('./app');

async function startServer() {
  assertRequiredEnv(['MONGO_URI', 'JWT_ACCESS_SECRET']);
  await connectDB(env.mongoUri);
  console.log('Connected to MongoDB');

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.port, () => {
    console.log(`Rapido-lite server running on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });
}

module.exports = { startServer };
