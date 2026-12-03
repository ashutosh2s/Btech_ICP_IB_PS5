const rideService = require('../services/ride.service');
const ledgerService = require('../services/ledger.service');
const { sendSuccess } = require('../utils/response');

async function createRide(req, res, next) {
  try {
    const ride = await rideService.createRide({
      riderId: req.user.id,
      estimateId: req.body.estimateId,
      paymentMethod: req.body.paymentMethod
    });

    return sendSuccess(res, {
      statusCode: 201,
      data: { ride },
      message: 'Ride requested successfully'
    });
  } catch (err) {
    return next(err);
  }
}

async function getRideById(req, res, next) {
  try {
    const ride = await rideService.getRideById({
      rideId: req.params.id,
      userId: req.user.id,
      role: req.user.role
    });

    return sendSuccess(res, {
      statusCode: 200,
      data: { ride }
    });
  } catch (err) {
    return next(err);
  }
}

async function getMyRideHistory(req, res, next) {
  try {
    const result = await rideService.getMyRideHistory({
      userId: req.user.id,
      role: req.user.role,
      page: req.query.page,
      limit: req.query.limit,
      status: req.query.status
    });

    return sendSuccess(res, {
      statusCode: 200,
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function markArrived(req, res, next) {
  try {
    const ride = await rideService.markRideArrived({
      rideId: req.params.id,
      captainId: req.user.id
    });

    return sendSuccess(res, {
      statusCode: 200,
      data: { ride },
      message: 'Arrival recorded and OTP issued to rider'
    });
  } catch (err) {
    return next(err);
  }
}

async function startRide(req, res, next) {
  try {
    const ride = await rideService.startRideWithOtp({
      rideId: req.params.id,
      captainId: req.user.id,
      otp: req.body.otp
    });

    return sendSuccess(res, {
      statusCode: 200,
      data: { ride },
      message: 'Ride started'
    });
  } catch (err) {
    return next(err);
  }
}

async function completeRide(req, res, next) {
  try {
    const { ride, idempotent } = await ledgerService.completeAndSettleRide({
      rideId: req.params.id,
      captainId: req.user.id,
      actualDistanceM: req.body.actualDistanceM,
      actualDurationS: req.body.actualDurationS
    });

    return sendSuccess(res, {
      statusCode: 200,
      data: { ride: rideService.serializeRide(ride), idempotent },
      message: idempotent ? 'Ride already completed' : 'Ride completed and settled'
    });
  } catch (err) {
    return next(err);
  }
}

async function cancelRide(req, res, next) {
  try {
    const ride = await rideService.cancelRide({
      rideId: req.params.id,
      userId: req.user.id,
      role: req.user.role,
      reason: req.body.reason,
      onCancellationFee: ledgerService.cancelRideWithLedger
    });

    return sendSuccess(res, {
      statusCode: 200,
      data: { ride },
      message: 'Ride cancelled'
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createRide,
  getRideById,
  getMyRideHistory,
  markArrived,
  startRide,
  completeRide,
  cancelRide
};
