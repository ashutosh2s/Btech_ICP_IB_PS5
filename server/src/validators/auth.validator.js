const { z } = require('zod');
const { ROLES } = require('../models/User');

const phoneRegex = /^\+?[0-9]{10,15}$/;

const registerBodySchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().email('Invalid email format').toLowerCase().optional(),
    phone: z
      .string()
      .trim()
      .transform((val) => val.replace(/[\s()-]/g, ''))
      .refine((val) => phoneRegex.test(val), 'Phone must be 10 to 15 digits')
      .optional(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must not exceed 128 characters'),
    role: z.enum([ROLES.RIDER, ROLES.CAPTAIN, ROLES.ADMIN])
  })
  .strict()
  .refine((data) => Boolean(data.email || data.phone), {
    message: 'Either email or phone is required',
    path: ['email']
  });

const loginBodySchema = z
  .object({
    identifier: z.string().trim().min(3, 'Email or phone is required').max(150),
    password: z.string().min(1, 'Password is required').max(128)
  })
  .strict();

module.exports = {
  registerBodySchema,
  loginBodySchema
};
