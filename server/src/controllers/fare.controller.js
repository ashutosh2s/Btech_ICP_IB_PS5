const fareService = require('../services/fare.service');
const { sendSuccess } = require('../utils/response');

async function estimateFare(req, res, next) {
  try {
    const result = await fareService.createFareEstimate({
      riderId: req.user.id,
      pickup: req.body.pickup,
      drop: req.body.drop
    });

    return sendSuccess(res, {
      statusCode: 201,
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  estimateFare
};
