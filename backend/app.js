require('dotenv').config({ path: [require('path').join(__dirname, '.env.local'), require('path').join(__dirname, '.env')] });
const mongoose = require('mongoose');
const http = require('http');
const logger = require('./utils/logger').child({ component: 'server' });
if (require.main === module) {
  process.once('uncaughtException', error => { logger.fatal('Uncaught exception; backend exiting', { error }); process.exit(1); });
  process.once('unhandledRejection', reason => { logger.fatal('Unhandled rejection; backend exiting', { error: reason }); process.exit(1); });
}
const createApp = require('./createApp');
const app = createApp();
async function start() {
  logger.info('Backend starting', { environment: process.env.NODE_ENV || 'development' });
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) throw new Error('MONGODB_URI and JWT_SECRET must be configured');
  mongoose.connection.on('error', error => logger.error('MongoDB connection error', { error }));
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  await mongoose.connect(process.env.MONGODB_URI, {
    family: 4, serverSelectionTimeoutMS: 30000, connectTimeoutMS: 30000,
    retryWrites: true, w: 'majority', dbName: process.env.MONGODB_DBNAME
  });
  logger.info('MongoDB connected');
  const server = http.createServer(app);
  require('./utils/socket').initSocket(server);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(process.env.PORT || 5001, () => { server.removeListener('error', reject); resolve(); });
  });
  server.on('error', error => logger.error('HTTP server error', { error }));
  logger.info('Backend server started', { port: server.address().port });
  require('./services/paymentScheduler').start();
  if (process.env.DISABLE_REMINDER_SCHEDULER !== 'true') require('./services/reminderScheduler').startReminderScheduler();
  return server;
}
if (require.main === module) {
  start().catch(error => {
    logger.fatal('Backend startup failed', { error });
    process.exit(1);
  });
}
module.exports = app;
module.exports.start = start;

