const { ZodError } = require('zod');
const ApiError = require('../utils/ApiError');

function validate(schemas = {}) {
  return (req, res, next) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const details = err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message
        }));
        return next(new ApiError(400, 'VALIDATION_ERROR', details[0]?.message || 'Validation failed', details));
      }
      next(err);
    }
  };
}

module.exports = validate;
