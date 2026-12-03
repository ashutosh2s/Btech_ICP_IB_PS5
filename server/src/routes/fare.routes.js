const express = require('express');
const fareController = require('../controllers/fare.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { authorizeRoles } = require('../middleware/role.middleware');
const validate = require('../middleware/validate.middleware');
const { estimateFareBodySchema } = require('../validators/fare.validator');
const { ROLES } = require('../models/User');

const router = express.Router();

router.post(
  '/estimate',
  authenticate,
  authorizeRoles(ROLES.RIDER),
  validate({ body: estimateFareBodySchema }),
  fareController.estimateFare
);

module.exports = router;
