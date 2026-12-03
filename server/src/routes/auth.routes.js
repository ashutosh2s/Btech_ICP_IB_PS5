const express = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/auth.controller');
const validate = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');
const { registerBodySchema, loginBodySchema } = require('../validators/auth.validator');
const { env } = require('../config/env');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts. Please try again later.'
    }
  }
});

router.post('/register', authLimiter, validate({ body: registerBodySchema }), authController.register);
router.post('/login', authLimiter, validate({ body: loginBodySchema }), authController.login);
router.get('/me', authenticate, authController.getMe);

module.exports = router;
