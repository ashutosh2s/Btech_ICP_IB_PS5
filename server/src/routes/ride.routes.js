const express = require('express');
const rideController = require('../controllers/ride.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { authorizeRoles } = require('../middleware/role.middleware');
const validate = require('../middleware/validate.middleware');
const {
  rideIdParamSchema,
  createRideBodySchema,
  startRideBodySchema,
  completeRideBodySchema,
  cancelRideBodySchema,
  rideHistoryQuerySchema
} = require('../validators/ride.validator');
const { ROLES } = require('../models/User');

const router = express.Router();

router.use(authenticate);

router.post(
  '/',
  authorizeRoles(ROLES.RIDER),
  validate({ body: createRideBodySchema }),
  rideController.createRide
);

router.get(
  '/history/me',
  validate({ query: rideHistoryQuerySchema }),
  rideController.getMyRideHistory
);

router.get(
  '/:id',
  validate({ params: rideIdParamSchema }),
  rideController.getRideById
);

router.post(
  '/:id/arrived',
  authorizeRoles(ROLES.CAPTAIN),
  validate({ params: rideIdParamSchema }),
  rideController.markArrived
);

router.post(
  '/:id/start',
  authorizeRoles(ROLES.CAPTAIN),
  validate({ params: rideIdParamSchema, body: startRideBodySchema }),
  rideController.startRide
);

router.post(
  '/:id/complete',
  authorizeRoles(ROLES.CAPTAIN),
  validate({ params: rideIdParamSchema, body: completeRideBodySchema }),
  rideController.completeRide
);

router.post(
  '/:id/cancel',
  validate({ params: rideIdParamSchema, body: cancelRideBodySchema }),
  rideController.cancelRide
);

module.exports = router;
