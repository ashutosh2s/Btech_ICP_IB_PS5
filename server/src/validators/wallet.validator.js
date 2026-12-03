const { z } = require('zod');
const { TRANSACTION_TYPES } = require('../models/Transaction');

const topupBodySchema = z
  .object({
    amountPaise: z
      .number()
      .int('amountPaise must be an integer in paise')
      .min(100, 'Minimum demo top-up is 100 paise (₹1)')
      .max(10000000, 'Maximum single demo top-up is 10000000 paise'),
    reference: z.string().trim().min(4).max(120).optional(),
    description: z.string().trim().max(200).optional()
  })
  .strict();

const transactionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    type: z.enum(Object.values(TRANSACTION_TYPES)).optional()
  })
  .strict();

module.exports = {
  topupBodySchema,
  transactionsQuerySchema
};
