const { Ride, RIDE_STATUS, PAYMENT_STATUS } = require('../models/Ride');
const { Estimate } = require('../models/Estimate');
const { getOrSeedActiveSettings } = require('../models/Settings');
const { ROLES } = require('../models/User');
const { calculateCaptainAndPlatformSplit } = require('../utils/money');
const {
  MAX_OTP_ATTEMPTS,
  generateOtp,
  hashOtp,
  verifyOtpHash,
  getOtpExpiryDate
} = require('../utils/otp');
const socketHooks = require('./socket.hooks');
const ApiError = require('../utils/ApiError');

const CANCELLATION_FREE_WINDOW_MS = 2 * 60 * 1000;

/**
 * Legal ride state transitions (Section 4.2):
 * Policy decision: cancellation in ARRIVED state is permitted for ride participants
 * before OTP start, and incurs the cancellation fee if rider cancels > 2 min after ACCEPTED.
 */
const ALLOWED_TRANSITIONS = Object.freeze({
  [RIDE_STATUS.REQUESTED]: [RIDE_STATUS.ACCEPTED, RIDE_STATUS.CANCELLED],
  [RIDE_STATUS.ACCEPTED]: [RIDE_STATUS.ARRIVED, RIDE_STATUS.CANCELLED],
  [RIDE_STATUS.ARRIVED]: [RIDE_STATUS.STARTED, RIDE_STATUS.CANCELLED],
  [RIDE_STATUS.STARTED]: [RIDE_STATUS.COMPLETED],
  [RIDE_STATUS.COMPLETED]: [],
  [RIDE_STATUS.CANCELLED]: []
});

const TERMINAL_STATUSES = new Set([RIDE_STATUS.COMPLETED, RIDE_STATUS.CANCELLED]);

function isLegalTransition(fromStatus, toStatus) {
  return (ALLOWED_TRANSITIONS[fromStatus] || []).includes(toStatus);
}

function serializeRide(ride) {
  const obj = ride.toObject ? ride.toObject() : { ...ride };
  delete obj.otpHash;
  delete obj.__v;
  return {
    id: obj._id.toString(),
    riderId: obj.riderId.toString(),
    captainId: obj.captainId ? obj.captainId.toString() : null,
    pickup: obj.pickup,
    drop: obj.drop,
    route: obj.route,
    status: obj.status,
    estimateId: obj.estimateId.toString(),
    otpAttempts: obj.otpAttempts,
    otpExpiresAt: obj.otpExpiresAt,
    fare: obj.fare,
    paymentMethod: obj.paymentMethod,
    paymentStatus: obj.paymentStatus,
    timestamps: obj.timestamps,
    cancelledBy: obj.cancelledBy,
    cancelReason: obj.cancelReason,
    actualDistanceM: obj.actualDistanceM,
    actualDurationS: obj.actualDurationS,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt
  };
}

async function createRide({ riderId, estimateId, paymentMethod }) {
  const estimate = await Estimate.findById(estimateId);
  if (!estimate) {
    throw new ApiError(404, 'ESTIMATE_NOT_FOUND', 'Fare estimate not found');
  }

  if (estimate.riderId.toString() !== riderId) {
    throw new ApiError(403, 'FORBIDDEN_ESTIMATE', 'You cannot book a ride using another rider\'s estimate');
  }

  if (estimate.expiresAt <= new Date()) {
    throw new ApiError(409, 'ESTIMATE_EXPIRED', 'Fare estimate has expired; please request a new estimate');
  }

  const settings = await getOrSeedActiveSettings();
  const split = calculateCaptainAndPlatformSplit(estimate.fare.totalPaise, settings.captainSharePct);

  const now = new Date();
  try {
    const ride = await Ride.create({
      riderId,
      captainId: null,
      pickup: estimate.pickup,
      drop: estimate.drop,
      route: estimate.route,
      status: RIDE_STATUS.REQUESTED,
      estimateId: estimate._id,
      fare: {
        basePaise: estimate.fare.basePaise,
        distancePaise: estimate.fare.distancePaise,
        timePaise: estimate.fare.timePaise,
        surgeMultiplier: estimate.fare.surgeMultiplier,
        totalPaise: estimate.fare.totalPaise,
        captainSharePaise: split.captainSharePaise,
        platformFeePaise: split.platformFeePaise,
        currency: estimate.fare.currency || settings.currency || 'INR'
      },
      paymentMethod,
      paymentStatus: PAYMENT_STATUS.PENDING,
      timestamps: {
        requestedAt: now
      }
    });

    socketHooks.notifyDispatchNewRide(ride);

    return serializeRide(ride);
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(409, 'ESTIMATE_ALREADY_USED', 'A ride has already been created for this estimate');
    }
    throw err;
  }
}

/**
 * Shared internal contract for Member 1 dispatch service to atomically assign a captain.
 */
async function confirmCaptainAssignment({ rideId, captainId }) {
  const now = new Date();
  const updated = await Ride.findOneAndUpdate(
    {
      _id: rideId,
      status: RIDE_STATUS.REQUESTED,
      captainId: null
    },
    {
      $set: {
        captainId,
        status: RIDE_STATUS.ACCEPTED,
        'timestamps.acceptedAt': now
      }
    },
    { new: true }
  );

  if (!updated) {
    const existing = await Ride.findById(rideId).select('status captainId');
    if (!existing) {
      throw new ApiError(404, 'RIDE_NOT_FOUND', 'Ride not found');
    }
    if (existing.status !== RIDE_STATUS.REQUESTED || existing.captainId) {
      throw new ApiError(409, 'RIDE_ALREADY_ASSIGNED', 'Ride is no longer available for assignment');
    }
  }

  socketHooks.emitRideUpdate({
    rideId: updated._id.toString(),
    riderId: updated.riderId.toString(),
    captainId: updated.captainId.toString(),
    status: updated.status,
    timestamps: updated.timestamps
  });

  return serializeRide(updated);
}

async function getRideById({ rideId, userId, role }) {
  const ride = await Ride.findById(rideId);
  if (!ride) {
    throw new ApiError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  }

  const isParticipant =
    role === ROLES.ADMIN ||
    ride.riderId.toString() === userId ||
    (ride.captainId && ride.captainId.toString() === userId);

  if (!isParticipant) {
    throw new ApiError(403, 'NOT_RIDE_PARTICIPANT', 'You are not authorized to view this ride');
  }

  return serializeRide(ride);
}

async function getMyRideHistory({ userId, role, page = 1, limit = 20, status }) {
  const filter = {};
  if (role === ROLES.RIDER) {
    filter.riderId = userId;
  } else if (role === ROLES.CAPTAIN) {
    filter.captainId = userId;
  } else {
    filter.$or = [{ riderId: userId }, { captainId: userId }];
  }

  if (status) {
    filter.status = status;
  }

  const skip = (page - 1) * limit;
  const [rides, total] = await Promise.all([
    Ride.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Ride.countDocuments(filter)
  ]);

  return {
    rides: rides.map(serializeRide),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

async function markRideArrived({ rideId, captainId }) {
  const existing = await Ride.findById(rideId);
  if (!existing) {
    throw new ApiError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  }

  if (!existing.captainId || existing.captainId.toString() !== captainId) {
    throw new ApiError(403, 'NOT_RIDE_PARTICIPANT', 'Only the assigned captain can mark arrival');
  }

  if (!isLegalTransition(existing.status, RIDE_STATUS.ARRIVED)) {
    throw new ApiError(
      400,
      'INVALID_RIDE_TRANSITION',
      `Cannot mark ride arrived from status ${existing.status}`
    );
  }

  const now = new Date();
  const otp = generateOtp();
  const otpHash = hashOtp(otp, rideId);
  const otpExpiresAt = getOtpExpiryDate(now);

  const updated = await Ride.findOneAndUpdate(
    {
      _id: rideId,
      captainId,
      status: RIDE_STATUS.ACCEPTED
    },
    {
      $set: {
        status: RIDE_STATUS.ARRIVED,
        'timestamps.arrivedAt': now,
        otpHash,
        otpAttempts: 0,
        otpExpiresAt
      }
    },
    { new: true }
  );

  if (!updated) {
    throw new ApiError(409, 'INVALID_RIDE_TRANSITION', 'Ride status changed before arrival could be recorded');
  }

  socketHooks.emitRideUpdate({
    rideId: updated._id.toString(),
    riderId: updated.riderId.toString(),
    captainId: updated.captainId.toString(),
    status: updated.status,
    timestamps: updated.timestamps
  });

  // Deliver demo OTP exclusively through the authenticated rider event channel
  socketHooks.emitRideOtp({
    rideId: updated._id.toString(),
    riderId: updated.riderId.toString(),
    otp,
    expiresAt: otpExpiresAt.toISOString()
  });

  // Never include plaintext OTP in the captain's HTTP response
  return serializeRide(updated);
}

async function startRideWithOtp({ rideId, captainId, otp }) {
  const existing = await Ride.findById(rideId).select('+otpHash');
  if (!existing) {
    throw new ApiError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  }

  if (!existing.captainId || existing.captainId.toString() !== captainId) {
    throw new ApiError(403, 'NOT_RIDE_PARTICIPANT', 'Only the assigned captain can start this ride');
  }

  if (!isLegalTransition(existing.status, RIDE_STATUS.STARTED)) {
    throw new ApiError(
      400,
      'INVALID_RIDE_TRANSITION',
      `Cannot start ride from status ${existing.status}`
    );
  }

  if (existing.otpAttempts >= MAX_OTP_ATTEMPTS) {
    throw new ApiError(409, 'OTP_ATTEMPTS_EXCEEDED', 'Maximum OTP attempts exceeded; contact support');
  }

  const now = new Date();
  if (!existing.otpExpiresAt || existing.otpExpiresAt <= now) {
    throw new ApiError(400, 'OTP_EXPIRED', 'OTP has expired');
  }

  const matches = verifyOtpHash(otp, rideId, existing.otpHash);
  if (!matches) {
    const incremented = await Ride.findOneAndUpdate(
      {
        _id: rideId,
        captainId,
        status: RIDE_STATUS.ARRIVED,
        otpAttempts: { $lt: MAX_OTP_ATTEMPTS }
      },
      {
        $inc: { otpAttempts: 1 }
      },
      { new: true }
    );

    if (!incremented || incremented.otpAttempts >= MAX_OTP_ATTEMPTS) {
      throw new ApiError(
        409,
        'OTP_ATTEMPTS_EXCEEDED',
        'Maximum OTP attempts exceeded; ride remains in ARRIVED state for manual handling'
      );
    }

    throw new ApiError(
      400,
      'OTP_INVALID',
      `Invalid OTP (${MAX_OTP_ATTEMPTS - incremented.otpAttempts} attempts remaining)`
    );
  }

  const started = await Ride.findOneAndUpdate(
    {
      _id: rideId,
      captainId,
      status: RIDE_STATUS.ARRIVED,
      otpAttempts: { $lt: MAX_OTP_ATTEMPTS },
      otpExpiresAt: { $gt: now }
    },
    {
      $set: {
        status: RIDE_STATUS.STARTED,
        'timestamps.startedAt': now,
        otpHash: null,
        otpExpiresAt: null
      }
    },
    { new: true }
  );

  if (!started) {
    throw new ApiError(409, 'INVALID_RIDE_TRANSITION', 'Ride could not be started due to concurrent state change');
  }

  socketHooks.emitRideUpdate({
    rideId: started._id.toString(),
    riderId: started.riderId.toString(),
    captainId: started.captainId.toString(),
    status: started.status,
    timestamps: started.timestamps
  });

  return serializeRide(started);
}

async function cancelRide({ rideId, userId, role, reason, onCancellationFee = null }) {
  const existing = await Ride.findById(rideId);
  if (!existing) {
    throw new ApiError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  }

  const isRider = existing.riderId.toString() === userId;
  const isAssignedCaptain = existing.captainId && existing.captainId.toString() === userId;
  const isAdmin = role === ROLES.ADMIN;

  if (!isRider && !isAssignedCaptain && !isAdmin) {
    throw new ApiError(403, 'NOT_RIDE_PARTICIPANT', 'Only a ride participant may cancel this ride');
  }

  if (TERMINAL_STATUSES.has(existing.status)) {
    throw new ApiError(409, 'RIDE_ALREADY_TERMINAL', `Ride is already ${existing.status}`);
  }

  if (!isLegalTransition(existing.status, RIDE_STATUS.CANCELLED)) {
    throw new ApiError(
      400,
      'INVALID_RIDE_TRANSITION',
      `Cannot cancel ride from status ${existing.status}`
    );
  }

  const now = new Date();
  const acceptedAt = existing.timestamps?.acceptedAt;
  const shouldChargeCancelFee =
    isRider &&
    Boolean(existing.captainId) &&
    Boolean(acceptedAt) &&
    now.getTime() - new Date(acceptedAt).getTime() > CANCELLATION_FREE_WINDOW_MS;

  if (shouldChargeCancelFee && typeof onCancellationFee === 'function') {
    const cancelled = await onCancellationFee({
      ride: existing,
      reason: reason || null,
      cancelledBy: role,
      now
    });

    socketHooks.emitRideUpdate({
      rideId: cancelled._id.toString(),
      riderId: cancelled.riderId.toString(),
      captainId: cancelled.captainId ? cancelled.captainId.toString() : null,
      status: cancelled.status,
      timestamps: cancelled.timestamps
    });

    return serializeRide(cancelled);
  }

  const cancelled = await Ride.findOneAndUpdate(
    {
      _id: rideId,
      status: { $in: [RIDE_STATUS.REQUESTED, RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVED] }
    },
    {
      $set: {
        status: RIDE_STATUS.CANCELLED,
        cancelledBy: role,
        cancelReason: reason || null,
        'timestamps.cancelledAt': now,
        otpHash: null,
        otpExpiresAt: null
      }
    },
    { new: true }
  );

  if (!cancelled) {
    throw new ApiError(409, 'RIDE_ALREADY_TERMINAL', 'Ride was already cancelled or transitioned');
  }

  socketHooks.emitRideUpdate({
    rideId: cancelled._id.toString(),
    riderId: cancelled.riderId.toString(),
    captainId: cancelled.captainId ? cancelled.captainId.toString() : null,
    status: cancelled.status,
    timestamps: cancelled.timestamps
  });

  return serializeRide(cancelled);
}

module.exports = {
  ALLOWED_TRANSITIONS,
  CANCELLATION_FREE_WINDOW_MS,
  isLegalTransition,
  serializeRide,
  createRide,
  confirmCaptainAssignment,
  getRideById,
  getMyRideHistory,
  markRideArrived,
  startRideWithOtp,
  cancelRide
};
