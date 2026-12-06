'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const express = require('express');
const compression = require('compression');
const pinoHttp = require('pino-http');

const config = require('./config');
const logger = require('./config/logger');
const { securityHeaders } = require('./middleware/security');
const { sessionMiddleware } = require('./middleware/session');
const { notFoundHandler, errorHandler } = require('./middleware/problem');
const { createApiRouter } = require('./routes/api');

function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  // Structured logs with request IDs (NFR-20)
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = req.headers['x-request-id'] || randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/healthz' },
    }),
  );
  app.use(securityHeaders());
  app.use(compression());

  app.use(require('./routes/health'));
  app.use(sessionMiddleware({ store: options.sessionStore }));
  app.use('/api/v1', createApiRouter());

  // In production, Express also serves the built React app (single origin, no CORS needed)
  const dist = options.clientDist ?? config.clientDist;
  if (dist && fs.existsSync(path.join(dist, 'index.html'))) {
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    // Client-side routes: send index.html for any other GET that accepts HTML
    app.get(/.*/, (req, res, next) => {
      if (!req.accepts('html')) return next();
      res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
