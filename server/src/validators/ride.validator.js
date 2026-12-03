const { z } = require('zod');
const { RIDE_STATUS, PAYMENT_METHOD } = require('../models/Ride');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const rideIdParamSchema = z
  .object({
    id: z.string().regex(objectIdRegex, 'Invalid ride ID')
  })
  .strict();

const createRideBodySchema = z
  .object({
    estimateId: z.string().regex(objectIdRegex, 'Invalid estimateId'),
    paymentMethod: z.enum([PAYMENT_METHOD.WALLET, PAYMENT_METHOD.CASH])
  })
  .strict();

const startRideBodySchema = z
  .object({
    otp: z.string().regex(/^\d{4}$/, 'OTP must be exactly 4 digits')
  })
  .strict();

const completeRideBodySchema = z
  .object({
    actualDistanceM: z
      .number()
      .int('actualDistanceM must be an integer in metres')
      .positive('actualDistanceM must be positive')
      .max(500000, 'actualDistanceM exceeds maximum allowed distance'),
    actualDurationS: z
      .number()
      .int('actualDurationS must be an integer in seconds')
      .positive('actualDurationS must be positive')
      .max(86400, 'actualDurationS exceeds maximum allowed duration')
  })
  .strict();

const cancelRideBodySchema = z
  .object({
    reason: z.string().trim().min(2, 'Reason must be at least 2 characters').max(300).optional()
  })
  .strict();

const rideHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    status: z.enum(Object.values(RIDE_STATUS)).optional()
  })
  .strict();

module.exports = {
  rideIdParamSchema,
  createRideBodySchema,
  startRideBodySchema,
  completeRideBodySchema,
  cancelRideBodySchema,
  rideHistoryQuerySchema
};
