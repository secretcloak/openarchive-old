'use strict';
/**
 * CSRF protection for the cookie-based session (NFR-12). The React app fetches a token from
 * GET /api/v1/auth/csrf and sends it back in the X-CSRF-Token header on every unsafe request.
 */
const crypto = require('node:crypto');
const { forbidden } = require('../utils/http-error');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function issueCsrfToken(req) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(24).toString('base64url');
  }
  return req.session.csrfToken;
}

function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const sent = req.get('x-csrf-token') || '';
  const expected = req.session && req.session.csrfToken;
  const ok =
    expected &&
    sent.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
  if (!ok) return next(forbidden('Invalid or missing CSRF token. Reload the page and try again.'));
  next();
}

module.exports = { issueCsrfToken, csrfProtection };
