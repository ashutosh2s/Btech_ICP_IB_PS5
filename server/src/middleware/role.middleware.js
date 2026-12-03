const ApiError = require('../utils/ApiError');

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, 'FORBIDDEN_ROLE', 'You do not have permission to access this resource'));
    }

    return next();
  };
}

module.exports = { authorizeRoles };
