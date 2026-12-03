const { z } = require('zod');

const pointInputSchema = z
  .object({
    address: z.string().trim().min(2, 'Address is required').max(300),
    lat: z.number().min(-90, 'Latitude must be >= -90').max(90, 'Latitude must be <= 90'),
    lng: z.number().min(-180, 'Longitude must be >= -180').max(180, 'Longitude must be <= 180')
  })
  .strict();

const estimateFareBodySchema = z
  .object({
    pickup: pointInputSchema,
    drop: pointInputSchema
  })
  .strict()
  .refine(
    (data) => data.pickup.lat !== data.drop.lat || data.pickup.lng !== data.drop.lng,
    {
      message: 'Pickup and drop coordinates must be different',
      path: ['drop']
    }
  );

module.exports = {
  estimateFareBodySchema
};
