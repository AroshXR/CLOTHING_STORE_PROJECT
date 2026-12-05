const logger = require('../utils/logger');

module.exports = function errorHandler(error, req, res, next) {
  const suppliedStatus = error.statusCode || error.status;
  const statusCode = Number.isInteger(suppliedStatus) && suppliedStatus >= 400 && suppliedStatus <= 599
    ? suppliedStatus : ['ValidationError', 'CastError', 'MulterError'].includes(error.name) ? 400 : error.code === 11000 ? 409 : 500;
  (req.log || logger)[statusCode >= 500 ? 'error' : 'warn']('HTTP request failed', { error, statusCode,
    userId: req.user?._id ? String(req.user._id) : undefined });
  if (res.headersSent) return next(error);
  res.status(statusCode).json({ status: 'error',
    message: statusCode >= 500 && !error.statusCode ? 'Internal server error'
      : error.code === 11000 ? 'A conflicting record already exists'
        : error.type === 'entity.parse.failed' ? 'Invalid JSON request body' : error.message,
    requestId: req.requestId });
};
