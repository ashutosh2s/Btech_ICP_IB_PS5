const express = require('express');
const walletController = require('../controllers/wallet.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { authorizeRoles } = require('../middleware/role.middleware');
const validate = require('../middleware/validate.middleware');
const { topupBodySchema, transactionsQuerySchema } = require('../validators/wallet.validator');
const { ROLES } = require('../models/User');

const router = express.Router();

router.use(authenticate);

router.get('/', walletController.getWallet);

router.post(
  '/topup',
  authorizeRoles(ROLES.RIDER),
  validate({ body: topupBodySchema }),
  walletController.topUp
);

router.get(
  '/transactions',
  validate({ query: transactionsQuerySchema }),
  walletController.getTransactions
);

module.exports = router;
