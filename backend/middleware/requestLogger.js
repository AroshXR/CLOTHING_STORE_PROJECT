const { randomUUID } = require('node:crypto');
const defaultLogger = require('../utils/logger');
const { requestContext } = defaultLogger;

module.exports = function requestLogger(logger = defaultLogger) {
  return (req, res, next) => {
    // Generate IDs on the server so unrelated requests cannot share a forged ID.
    req.requestId = randomUUID();
    res.setHeader('X-Request-ID', req.requestId);
    const context = { requestId: req.requestId, method: req.method, path: req.originalUrl.split('?')[0] };
    const started = process.hrtime.bigint();
    requestContext.run(context, () => {
      req.log = logger.child(context);
      req.log.debug('HTTP request started');
      let logged = false;
      const complete = aborted => {
        if (logged) return;
        logged = true;
        const statusCode = aborted ? undefined : res.statusCode;
        const fields = { statusCode, aborted, durationMs: Math.round(Number(process.hrtime.bigint() - started) / 1e4) / 100,
          route: req.route?.path, userId: req.user?._id ? String(req.user._id) : undefined };
        const level = aborted ? 'warn' : statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';
        req.log[level](aborted ? 'HTTP request aborted' : 'HTTP request completed', fields);
      };
      res.once('finish', () => complete(false));
      res.once('close', () => { if (!res.writableFinished) complete(true); });
      next();
    });
  };
};
