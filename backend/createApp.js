const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { protect, isAdmin } = require('./middleware/auth');
const { createRateLimits, configureTrustProxy } = require('./middleware/rateLimits');

module.exports = function createApp({ logger, rateLimitOptions } = {}) {
  const app = express();
  configureTrustProxy(app, (rateLimitOptions?.env || process.env).TRUST_PROXY);
  const limits = createRateLimits(rateLimitOptions);
  app.locals.rateLimits = limits;
  app.disable('x-powered-by');
  app.use(require('./middleware/requestLogger')(logger));
  app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });
  const origins = (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',').map(value => value.trim()).filter(Boolean);
  app.use(cors({ origin(origin, done) {
    if (!origin || origins.includes(origin)) return done(null, true);
    const error = new Error('Origin is not allowed'); error.statusCode = 403; done(error);
  }, allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  exposedHeaders: ['X-Request-ID', 'RateLimit', 'RateLimit-Policy', 'Retry-After'] }));
  // Provider traffic has its own generous allowance and never consumes the buyer IP budget.
  app.post('/payment/payhere/notify', limits.payhereNotify,
    express.urlencoded({ extended: false, limit: '16kb', parameterLimit: 30 }), require('./controllers/PaymentController').payhereNotify);
  app.use(limits.api);
  // Reject floods before JSON parsing and bcrypt/database work.
  app.post('/login', limits.login);
  app.post('/register', limits.registration);
  app.use(express.json({ limit: '1mb' }));

  app.get('/uploads/resumes/:filename', protect, async (req, res) => {
    const Applicant = require('./models/ApplicantModel');
    if (path.basename(req.params.filename) !== req.params.filename) return res.sendStatus(400);
    const query = { 'resume.filename': req.params.filename };
    if (!isAdmin(req.user)) {
      query.$or = [
        { userId: req.user._id },
        { userId: { $exists: false }, gmail: req.user.email.toLowerCase() }
      ];
    }
    const application = await Applicant.findOne(query);
    if (!application) return res.sendStatus(404);
    const file = path.join(__dirname, 'uploads', 'resumes', application.resume.filename);
    try { await fs.promises.access(file); } catch { return res.sendStatus(404); }
    res.download(file, application.resume.originalName || 'resume');
  });
  app.use('/uploads/resumes', (_req, res) => res.sendStatus(404));
  app.get('/uploads/:filename', require('./middleware/auth').optionalAuth, require('./controllers/ImageAccessController').serve);

  const routers = {
    '/site-settings': './routes/SiteSettingsRoutes',
    '/users': './routes/UserRoutes', '/applicant': './routes/ApplicantRoutes', '/jobs': './routes/JobRoutes',
    '/supplier': './routes/SupplierRoutes', '/cloth-customizer': './routes/ClothCustomizerRoutes',
    '/customizer-prices': './routes/CustomizerPricesRoutes', '/upload': './routes/UploadRoutes',
    '/payment': './routes/PaymentRoutes', '/inventory': './routes/InventoryRoutes', '/clothing': './routes/ClothingRoutes',
    '/analytics': './routes/AnalyticsRoutes', '/orders': './routes/OrderRoutes', '/deliveries': './routes/DeliveryRoutes',
    '/api/custom-orders': './routes/CustomOrderRoutes',
    '/api/owner': './routes/ownerRoutes', '/api/booking': './routes/bookingRoutes'
  };
  for (const [prefix, file] of Object.entries(routers)) app.use(prefix, require(file));
  const auth = require('./controllers/AuthController');
  app.post('/register', auth.register);
  app.post('/login', limits.loginIdentity, auth.login);
  app.use((_req, res) => res.status(404).json({ status: 'error', message: 'Route not found' }));
  app.use(require('./middleware/errorHandler'));
  return app;
};
