const crypto = require('crypto');
const mongoose = require('mongoose');
const { Wallet } = require('../models/Wallet');
const {
  Transaction,
  TRANSACTION_TYPES,
  TRANSACTION_DIRECTIONS
} = require('../models/Transaction');
const { Ride, RIDE_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } = require('../models/Ride');
const { User } = require('../models/User');
const { getOrSeedActiveSettings } = require('../models/Settings');
const { resolveLockedFare } = require('../utils/money');
const socketHooks = require('./socket.hooks');
const ApiError = require('../utils/ApiError');

const PLATFORM_OWNER_KEY = 'PLATFORM';

function userOwnerKey(userId) {
  return `user:${String(userId)}`;
}

async function getOrCreateWallet({ ownerKey, userId = null, session = null }) {
  const options = {
    upsert: true,
    new: true,
    setDefaultsOnInsert: true
  };
  if (session) options.session = session;

  return Wallet.findOneAndUpdate(
    { ownerKey },
    {
      $setOnInsert: {
        ownerKey,
        userId,
        balancePaise: 0,
        currency: 'INR',
        isDemo: true
      }
    },
    options
  );
}

async function getWalletBalance(userId) {
  const wallet = await getOrCreateWallet({
    ownerKey: userOwnerKey(userId),
    userId
  });
  return {
    userId: String(userId),
    balancePaise: wallet.balancePaise,
    currency: wallet.currency,
    isDemo: wallet.isDemo,
    updatedAt: wallet.updatedAt
  };
}

async function getUserTransactions({ userId, page = 1, limit = 20, type }) {
  const filter = { userId };
  if (type) {
    filter.type = type;
  }
  const skip = (page - 1) * limit;
  const [transactions, total] = await Promise.all([
    Transaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Transaction.countDocuments(filter)
  ]);

  return {
    transactions: transactions.map((tx) => ({
      id: tx._id.toString(),
      rideId: tx.rideId ? tx.rideId.toString() : null,
      type: tx.type,
      direction: tx.direction,
      amountPaise: tx.amountPaise,
      balanceAfterPaise: tx.balanceAfterPaise,
      reference: tx.reference,
      description: tx.description,
      isMock: tx.isMock,
      createdAt: tx.createdAt
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

async function appendTransactionEntry(data, session) {
  try {
    const [tx] = await Transaction.create([data], { session });
    return tx;
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(409, 'DUPLICATE_TRANSACTION_REFERENCE', 'Duplicate transaction reference rejected');
    }
    throw err;
  }
}

async function topUpWallet({ userId, amountPaise, reference, description }) {
  const ownerKey = userOwnerKey(userId);
  const txReference = reference || `topup:${userId}:${crypto.randomUUID()}`;

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      await getOrCreateWallet({ ownerKey, userId, session });

      const updatedWallet = await Wallet.findOneAndUpdate(
        { ownerKey },
        { $inc: { balancePaise: amountPaise } },
        { new: true, session }
      );

      const tx = await appendTransactionEntry(
        {
          ownerKey,
          userId,
          rideId: null,
          type: TRANSACTION_TYPES.TOPUP,
          direction: TRANSACTION_DIRECTIONS.CREDIT,
          amountPaise,
          balanceAfterPaise: updatedWallet.balancePaise,
          reference: txReference,
          description: description || 'Demo/mock wallet top-up',
          isMock: true
        },
        session
      );

      result = {
        wallet: {
          userId: String(userId),
          balancePaise: updatedWallet.balancePaise,
          currency: updatedWallet.currency,
          isDemo: true
        },
        transaction: {
          id: tx._id.toString(),
          type: tx.type,
          direction: tx.direction,
          amountPaise: tx.amountPaise,
          balanceAfterPaise: tx.balanceAfterPaise,
          reference: tx.reference,
          description: tx.description,
          isMock: tx.isMock,
          createdAt: tx.createdAt
        }
      };
    });

    return result;
  } finally {
    await session.endSession();
  }
}

/**
 * Atomically complete a ride, apply the 20% fare-lock policy, settle wallet/cash payment,
 * and write immutable ledger entries in one MongoDB transaction.
 */
async function completeAndSettleRide({ rideId, captainId, actualDistanceM, actualDurationS }) {
  const session = await mongoose.startSession();
  let completedRide = null;
  let idempotent = false;

  try {
    await session.withTransaction(async () => {
      const ride = await Ride.findById(rideId).session(session);
      if (!ride) {
        throw new ApiError(404, 'RIDE_NOT_FOUND', 'Ride not found');
      }

      if (!ride.captainId || ride.captainId.toString() !== captainId) {
        throw new ApiError(403, 'NOT_RIDE_PARTICIPANT', 'Only the assigned captain can complete this ride');
      }

      // Idempotent completion: repeated request does not double-charge
      if (ride.status === RIDE_STATUS.COMPLETED) {
        completedRide = ride;
        idempotent = true;
        return;
      }

      if (ride.status !== RIDE_STATUS.STARTED) {
        throw new ApiError(
          400,
          'INVALID_RIDE_TRANSITION',
          `Cannot complete ride from status ${ride.status}`
        );
      }

      const settings = await getOrSeedActiveSettings();
      const { fare: finalFare } = resolveLockedFare({
        lockedFare: ride.fare,
        estimatedDistanceM: ride.route.distanceM,
        actualDistanceM,
        actualDurationS,
        settings
      });

      const now = new Date();
      let paymentStatus = PAYMENT_STATUS.CASH_DUE;

      if (ride.paymentMethod === PAYMENT_METHOD.WALLET) {
        const riderKey = userOwnerKey(ride.riderId);
        await getOrCreateWallet({ ownerKey: riderKey, userId: ride.riderId, session });

        // Attempt atomic non-negative debit from rider wallet
        const debitedRiderWallet = await Wallet.findOneAndUpdate(
          {
            ownerKey: riderKey,
            balancePaise: { $gte: finalFare.totalPaise }
          },
          { $inc: { balancePaise: -finalFare.totalPaise } },
          { new: true, session }
        );

        if (!debitedRiderWallet) {
          // Problem-statement fallback: mark CASH_DUE and flag rider account
          paymentStatus = PAYMENT_STATUS.CASH_DUE;
          await User.findByIdAndUpdate(
            ride.riderId,
            { $set: { isPaymentFlagged: true } },
            { session }
          );
        } else {
          paymentStatus = PAYMENT_STATUS.PAID;

          const captainKey = userOwnerKey(ride.captainId);
          await getOrCreateWallet({ ownerKey: captainKey, userId: ride.captainId, session });
          const creditedCaptainWallet = await Wallet.findOneAndUpdate(
            { ownerKey: captainKey },
            { $inc: { balancePaise: finalFare.captainSharePaise } },
            { new: true, session }
          );

          await getOrCreateWallet({ ownerKey: PLATFORM_OWNER_KEY, userId: null, session });
          const creditedPlatformWallet = await Wallet.findOneAndUpdate(
            { ownerKey: PLATFORM_OWNER_KEY },
            { $inc: { balancePaise: finalFare.platformFeePaise } },
            { new: true, session }
          );

          await appendTransactionEntry(
            {
              ownerKey: riderKey,
              userId: ride.riderId,
              rideId: ride._id,
              type: TRANSACTION_TYPES.RIDE_PAYMENT,
              direction: TRANSACTION_DIRECTIONS.DEBIT,
              amountPaise: finalFare.totalPaise,
              balanceAfterPaise: debitedRiderWallet.balancePaise,
              reference: `ride:${rideId}:rider-debit`,
              description: `Ride payment for ride ${rideId}`,
              isMock: true
            },
            session
          );

          if (finalFare.captainSharePaise > 0) {
            await appendTransactionEntry(
              {
                ownerKey: captainKey,
                userId: ride.captainId,
                rideId: ride._id,
                type: TRANSACTION_TYPES.CAPTAIN_EARNING,
                direction: TRANSACTION_DIRECTIONS.CREDIT,
                amountPaise: finalFare.captainSharePaise,
                balanceAfterPaise: creditedCaptainWallet.balancePaise,
                reference: `ride:${rideId}:captain-earning`,
                description: `Captain earning for ride ${rideId}`,
                isMock: true
              },
              session
            );
          }

          if (finalFare.platformFeePaise > 0) {
            await appendTransactionEntry(
              {
                ownerKey: PLATFORM_OWNER_KEY,
                userId: null,
                rideId: ride._id,
                type: TRANSACTION_TYPES.PLATFORM_FEE,
                direction: TRANSACTION_DIRECTIONS.CREDIT,
                amountPaise: finalFare.platformFeePaise,
                balanceAfterPaise: creditedPlatformWallet.balancePaise,
                reference: `ride:${rideId}:platform-fee`,
                description: `Platform commission for ride ${rideId}`,
                isMock: true
              },
              session
            );
          }
        }
      }

      const updatedRide = await Ride.findOneAndUpdate(
        {
          _id: rideId,
          status: RIDE_STATUS.STARTED,
          paymentStatus: PAYMENT_STATUS.PENDING
        },
        {
          $set: {
            status: RIDE_STATUS.COMPLETED,
            paymentStatus,
            fare: finalFare,
            actualDistanceM,
            actualDurationS,
            'timestamps.completedAt': now
          }
        },
        { new: true, session }
      );

      if (!updatedRide) {
        throw new ApiError(409, 'PAYMENT_ALREADY_PROCESSED', 'Ride completion conflicted with an existing update');
      }

      completedRide = updatedRide;
    });
  } finally {
    await session.endSession();
  }

  if (!idempotent && completedRide) {
    socketHooks.emitRideUpdate({
      rideId: completedRide._id.toString(),
      riderId: completedRide.riderId.toString(),
      captainId: completedRide.captainId.toString(),
      status: completedRide.status,
      timestamps: completedRide.timestamps
    });
    socketHooks.emitRidePayment({
      rideId: completedRide._id.toString(),
      riderId: completedRide.riderId.toString(),
      captainId: completedRide.captainId.toString(),
      paymentStatus: completedRide.paymentStatus,
      amountPaise: completedRide.fare.totalPaise
    });
  }

  return { ride: completedRide, idempotent };
}

/**
 * Atomically cancel a ride and process the cancellation fee (if rider cancels > 2 min after ACCEPTED).
 */
async function cancelRideWithLedger({ ride, reason, cancelledBy, now }) {
  const session = await mongoose.startSession();
  let cancelledRide = null;

  try {
    await session.withTransaction(async () => {
      const freshRide = await Ride.findOne({
        _id: ride._id,
        status: { $in: [RIDE_STATUS.REQUESTED, RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVED] }
      }).session(session);

      if (!freshRide) {
        throw new ApiError(409, 'RIDE_ALREADY_TERMINAL', 'Ride was already cancelled or transitioned');
      }

      const settings = await getOrSeedActiveSettings();
      const cancelFeePaise = Math.round(settings.cancelFeePaise || 0);
      let paymentStatus = freshRide.paymentStatus;

      if (cancelFeePaise > 0 && freshRide.captainId) {
        const riderKey = userOwnerKey(freshRide.riderId);
        await getOrCreateWallet({ ownerKey: riderKey, userId: freshRide.riderId, session });

        const debitedRider = await Wallet.findOneAndUpdate(
          {
            ownerKey: riderKey,
            balancePaise: { $gte: cancelFeePaise }
          },
          { $inc: { balancePaise: -cancelFeePaise } },
          { new: true, session }
        );

        if (debitedRider) {
          paymentStatus = PAYMENT_STATUS.PAID;
          const captainKey = userOwnerKey(freshRide.captainId);
          await getOrCreateWallet({ ownerKey: captainKey, userId: freshRide.captainId, session });
          const creditedCaptain = await Wallet.findOneAndUpdate(
            { ownerKey: captainKey },
            { $inc: { balancePaise: cancelFeePaise } },
            { new: true, session }
          );

          await appendTransactionEntry(
            {
              ownerKey: riderKey,
              userId: freshRide.riderId,
              rideId: freshRide._id,
              type: TRANSACTION_TYPES.CANCEL_FEE,
              direction: TRANSACTION_DIRECTIONS.DEBIT,
              amountPaise: cancelFeePaise,
              balanceAfterPaise: debitedRider.balancePaise,
              reference: `ride:${freshRide._id}:cancel-fee-debit`,
              description: `Late cancellation fee for ride ${freshRide._id}`,
              isMock: true
            },
            session
          );

          await appendTransactionEntry(
            {
              ownerKey: captainKey,
              userId: freshRide.captainId,
              rideId: freshRide._id,
              type: TRANSACTION_TYPES.CANCEL_FEE,
              direction: TRANSACTION_DIRECTIONS.CREDIT,
              amountPaise: cancelFeePaise,
              balanceAfterPaise: creditedCaptain.balancePaise,
              reference: `ride:${freshRide._id}:cancel-fee-credit`,
              description: `Cancellation fee compensation for ride ${freshRide._id}`,
              isMock: true
            },
            session
          );
        } else {
          paymentStatus = PAYMENT_STATUS.CASH_DUE;
          await User.findByIdAndUpdate(
            freshRide.riderId,
            { $set: { isPaymentFlagged: true } },
            { session }
          );
        }
      }

      cancelledRide = await Ride.findOneAndUpdate(
        {
          _id: freshRide._id,
          status: { $in: [RIDE_STATUS.REQUESTED, RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVED] }
        },
        {
          $set: {
            status: RIDE_STATUS.CANCELLED,
            cancelledBy,
            cancelReason: reason,
            paymentStatus,
            'timestamps.cancelledAt': now,
            otpHash: null,
            otpExpiresAt: null
          }
        },
        { new: true, session }
      );
    });

    return cancelledRide;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  PLATFORM_OWNER_KEY,
  userOwnerKey,
  getOrCreateWallet,
  getWalletBalance,
  getUserTransactions,
  topUpWallet,
  completeAndSettleRide,
  cancelRideWithLedger
};
