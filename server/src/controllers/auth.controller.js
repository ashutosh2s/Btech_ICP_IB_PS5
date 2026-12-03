const authService = require('../services/auth.service');
const { sendSuccess } = require('../utils/response');

async function register(req, res, next) {
  try {
    const result = await authService.registerUser(req.body);
    return sendSuccess(res, {
      statusCode: 201,
      data: result,
      message: 'Account registered successfully'
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const result = await authService.loginUser(req.body);
    return sendSuccess(res, {
      statusCode: 200,
      data: result,
      message: 'Login successful'
    });
  } catch (err) {
    return next(err);
  }
}

async function getMe(req, res, next) {
  try {
    const user = await authService.getCurrentUser(req.user.id);
    return sendSuccess(res, {
      statusCode: 200,
      data: { user }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  getMe
};
