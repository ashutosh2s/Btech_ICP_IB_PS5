const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const mongoSanitize = require('express-mongo-sanitize');
const mongoose = require('mongoose');

const { env } = require('./config/env');
const { sendSuccess } = require('./utils/response');
const { notFoundHandler, errorHandler } = require('./middleware/error.middleware');
const authRoutes = require('./routes/auth.routes');
const fareRoutes = require('./routes/fare.routes');
const rideRoutes = require('./routes/ride.routes');
const walletRoutes = require('./routes/wallet.routes');

function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.clientUrl.split(',').map((o) => o.trim()),
      credentials: true
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(mongoSanitize());

  const apiV1 = express.Router();

  apiV1.get('/health', (req, res) => {
    const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
    return sendSuccess(res, {
      data: {
        status: 'ok',
        service: 'rapido-lite-member2',
        dbState: dbStates[mongoose.connection.readyState] || 'unknown',
        timestamp: new Date().toISOString()
      }
    });
  });

  apiV1.use('/auth', authRoutes);
  apiV1.use('/fares', fareRoutes);
  apiV1.use('/rides', rideRoutes);
  apiV1.use('/wallet', walletRoutes);

  app.use('/api/v1', apiV1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
