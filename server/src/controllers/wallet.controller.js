const ledgerService = require('../services/ledger.service');
const { sendSuccess } = require('../utils/response');

async function getWallet(req, res, next) {
  try {
    const wallet = await ledgerService.getWalletBalance(req.user.id);
    return sendSuccess(res, {
      statusCode: 200,
      data: { wallet }
    });
  } catch (err) {
    return next(err);
  }
}

async function topUp(req, res, next) {
  try {
    const result = await ledgerService.topUpWallet({
      userId: req.user.id,
      amountPaise: req.body.amountPaise,
      reference: req.body.reference,
      description: req.body.description
    });
    return sendSuccess(res, {
      statusCode: 201,
      data: result,
      message: 'Demo wallet topped up successfully'
    });
  } catch (err) {
    return next(err);
  }
}

async function getTransactions(req, res, next) {
  try {
    const result = await ledgerService.getUserTransactions({
      userId: req.user.id,
      page: req.query.page,
      limit: req.query.limit,
      type: req.query.type
    });
    return sendSuccess(res, {
      statusCode: 200,
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getWallet,
  topUp,
  getTransactions
};
