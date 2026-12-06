'use strict';
/**
 * /api/v1/auth: register, verify email, log in and out, reset password (FR-01, FR-02).
 */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const mongoose = require('mongoose');
const auth = require('../services/auth');
const config = require('../config');
const { issueCsrfToken } = require('../middleware/csrf');
const { HttpError, badRequest } = require('../utils/http-error');

const limitHandler = (message) => (req, res, next) => next(new HttpError(429, 'Too Many Requests', message));

function regenerate(req) {
  return new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
}

function createAuthRouter() {
  const router = express.Router();

  // 5 failed log-ins per 15 minutes per IP and login name (NFR-11)
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `${req.ip}|${String(req.body?.login || '').toLowerCase()}`,
    handler: limitHandler('Too many attempts. Please wait 15 minutes and try again.'),
  });
  // Endpoints that send email
  const mailLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: config.isTest ? 1000 : 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: limitHandler('Too many requests. Please try again later.'),
  });

  router.get('/csrf', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ csrfToken: issueCsrfToken(req) });
  });

  router.get('/me', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ user: req.user ? req.user.toPublic() : null });
  });

  router.post('/register', mailLimiter, async (req, res) => {
    const user = await auth.register(req.body || {});
    res.status(201).json({ user: user.toPublic(), message: `We sent a confirmation link to ${user.email}.` });
  });

  router.post('/verify-email', async (req, res) => {
    const user = await auth.verifyEmail(req.body?.token);
    if (!user) throw badRequest('This confirmation link is invalid, already used or expired.');
    res.json({ user: user.toPublic(), message: 'Your email is confirmed. You can log in now.' });
  });

  router.post('/resend-verification', mailLimiter, async (req, res) => {
    await auth.resendVerification(req.body?.email);
    res.json({ message: 'If that account is waiting for confirmation, we sent a new link.' });
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const result = await auth.authenticate(req.body?.login, req.body?.password);
    if (result.error) throw new HttpError(401, 'Unauthorized', result.error, result.code ? { code: result.code } : {});
    await regenerate(req); // new session ID at log-in (NFR-11)
    req.session.userId = result.user._id.toString();
    const csrfToken = issueCsrfToken(req);
    res.json({ user: result.user.toPublic(), csrfToken });
  });

  router.post('/logout', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('oa.sid').status(204).end();
    });
  });

  router.post('/forgot-password', mailLimiter, async (req, res) => {
    await auth.requestPasswordReset(req.body?.email);
    res.json({ message: 'If an account uses that address, we sent a link to reset the password. It is valid for 1 hour.' });
  });

  router.post('/reset-password', async (req, res) => {
    const sessions = mongoose.connection.db ? mongoose.connection.db.collection('sessions') : null;
    const ok = await auth.resetPassword(req.body?.token, req.body?.password, sessions);
    if (!ok) throw badRequest('This reset link is invalid, already used or expired. Request a new one.');
    res.json({ message: 'Your password has been changed. You can log in with it now.' });
  });

  return router;
}

module.exports = { createAuthRouter };
