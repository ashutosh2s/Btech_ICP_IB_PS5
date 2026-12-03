const mongoose = require('mongoose');
const { locationSchema } = require('./Estimate');

const RIDE_STATUS = Object.freeze({
  REQUESTED: 'REQUESTED',
  ACCEPTED: 'ACCEPTED',
  ARRIVED: 'ARRIVED',
  STARTED: 'STARTED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED'
});

const PAYMENT_METHOD = Object.freeze({
  WALLET: 'WALLET',
  CASH: 'CASH'
});

const PAYMENT_STATUS = Object.freeze({
  PENDING: 'PENDING',
  PAID: 'PAID',
  CASH_DUE: 'CASH_DUE',
  REFUNDED: 'REFUNDED'
});

const rideSchema = new mongoose.Schema(
  {
    riderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    captainId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    pickup: {
      type: locationSchema,
      required: true
    },
    drop: {
      type: locationSchema,
      required: true
    },
    route: {
      polyline: { type: String, default: '' },
      distanceM: { type: Number, required: true, min: 1 },
      durationS: { type: Number, required: true, min: 1 }
    },
    status: {
      type: String,
      enum: Object.values(RIDE_STATUS),
      default: RIDE_STATUS.REQUESTED,
      required: true
    },
    estimateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Estimate',
      required: true,
      unique: true
    },
    otpHash: {
      type: String,
      select: false,
      default: null
    },
    otpAttempts: {
      type: Number,
      default: 0,
      min: 0
    },
    otpExpiresAt: {
      type: Date,
      default: null
    },
    fare: {
      basePaise: { type: Number, required: true, min: 0 },
      distancePaise: { type: Number, required: true, min: 0 },
      timePaise: { type: Number, required: true, min: 0 },
      surgeMultiplier: { type: Number, required: true, min: 1 },
      totalPaise: { type: Number, required: true, min: 0 },
      captainSharePaise: { type: Number, required: true, min: 0 },
      platformFeePaise: { type: Number, required: true, min: 0 },
      currency: { type: String, default: 'INR' }
    },
    paymentMethod: {
      type: String,
      enum: Object.values(PAYMENT_METHOD),
      required: true
    },
    paymentStatus: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.PENDING,
      required: true
    },
    timestamps: {
      requestedAt: { type: Date, default: null },
      acceptedAt: { type: Date, default: null },
      arrivedAt: { type: Date, default: null },
      startedAt: { type: Date, default: null },
      completedAt: { type: Date, default: null },
      cancelledAt: { type: Date, default: null }
    },
    cancelledBy: {
      type: String,
      enum: ['RIDER', 'CAPTAIN', 'ADMIN', 'SYSTEM', null],
      default: null
    },
    cancelReason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: null
    },
    actualDistanceM: {
      type: Number,
      min: 0,
      default: null
    },
    actualDurationS: {
      type: Number,
      min: 0,
      default: null
    }
  },
  {
    timestamps: true
  }
);

rideSchema.index({ riderId: 1, createdAt: -1 });
rideSchema.index({ captainId: 1, createdAt: -1 });
rideSchema.index({ status: 1, createdAt: -1 });

const Ride = mongoose.model('Ride', rideSchema);

module.exports = {
  Ride,
  RIDE_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS
};
