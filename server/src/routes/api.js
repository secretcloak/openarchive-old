'use strict';
const express = require('express');
const pkg = require('../../package.json');
const { loadUser, enforceAccess } = require('../middleware/auth');
const { csrfProtection } = require('../middleware/csrf');
const { notFoundHandler } = require('../middleware/problem');

/** Versioned JSON REST API mounted at /api/v1. */
function createApiRouter() {
  const router = express.Router();
  router.use(express.json({ limit: '100kb' }));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(loadUser);
  router.use(enforceAccess); // 401/403 first (FR-03)
  router.use(csrfProtection);

  router.get('/', (req, res) => {
    res.json({ name: 'OpenArchive API', version: 'v1', build: pkg.version, docs: '/api/v1/openapi.yaml' });
  });
  router.use('/auth', require('./auth').createAuthRouter());

  router.use(notFoundHandler);
  return router;
}

module.exports = { createApiRouter };
