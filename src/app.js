'use strict';
const path = require('node:path');
const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const pinoHttp = require('pino-http');
const { randomUUID } = require('node:crypto');

const config = require('./config');
const logger = require('./logger');
const { securityHeaders } = require('./middleware/security');
const { notFound, errorHandler } = require('./middleware/problem');
const { sessionMiddleware } = require('./middleware/session');
const { csrfToken, csrfProtection } = require('./middleware/csrf');
const { loadUser, enforceAccess } = require('./middleware/auth');

function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Nginx
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.set('layout', 'layouts/main');
  app.locals.baseUrl = config.baseUrl;
  Object.assign(app.locals, require('./views/helpers'));
  app.use(expressLayouts);

  // Structured logs with request IDs (NFR-20)
  app.use(pinoHttp({ logger, genReqId: (req) => req.headers['x-request-id'] || randomUUID() }));
  app.use(securityHeaders());
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(express.json({ limit: '100kb' }));

  app.use((req, res, next) => {
    res.locals.currentPath = req.path;
    next();
  });

  app.use(require('./routes/health'));

  app.use(sessionMiddleware({ store: options.sessionStore }));
  app.use(csrfToken);
  app.use(loadUser);
  app.use(enforceAccess); // 401/403 before anything else (FR-03)
  app.use(csrfProtection);

  app.use(require('./routes/auth').createAuthRouter());
  app.use('/api/v1', require('./routes/api'));
  app.use(require('./routes/library').createLibraryRouter());

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
