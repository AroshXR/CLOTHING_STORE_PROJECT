const logger = require('../utils/logger').child({ component: 'socket' });
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { isAdmin } = require('../middleware/auth');

let ioInstance = null;

function initSocket(server) {
  if (ioInstance) return ioInstance;
  ioInstance = new Server(server, {
    cors: {
      origin: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',').map(value => value.trim()).filter(Boolean),
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: false
    }
  });

  // Applicant events contain private recruitment information.
  ioInstance.use(async (socket, next) => {
    try {
      if (!process.env.JWT_SECRET || typeof socket.handshake.auth?.token !== 'string') throw new Error('Authentication required');
      const decoded = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
      if (typeof decoded.id !== 'string' || !/^[a-f\d]{24}$/i.test(decoded.id)) throw new Error('Invalid session');
      const user = await User.findById(decoded.id).select('_id type role');
      if (!user || !isAdmin(user)) throw new Error('Administrator access required');
      socket.data.userId = String(user._id);
      next();
    } catch (error) {
      logger.warn('Socket authentication failed', { error, socketId: socket.id });
      next(new Error('Administrator authentication required'));
    }
  });

  ioInstance.on('connection', (socket) => {
    logger.info('Socket connected', { socketId: socket.id, userId: socket.data.userId });
    socket.on('error', error => logger.error('Socket error', { error, socketId: socket.id }));
    socket.on('disconnect', reason => {
      logger.info('Socket disconnected', { socketId: socket.id, reason });
    });
  });

  return ioInstance;
}

function getIO() {
  return ioInstance;
}

module.exports = { initSocket, getIO };
