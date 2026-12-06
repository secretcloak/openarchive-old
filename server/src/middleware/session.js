'use strict';
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const mongoose = require('mongoose');
const config = require('../config');

/**
 * Server-side sessions stored in MongoDB. The browser only holds an opaque, HttpOnly,
 * SameSite=Lax cookie (Secure in production), so tokens are never exposed to JavaScript (NFR-10).
 */
function sessionMiddleware({ store } = {}) {
  return session({
    name: 'oa.sid',
    secret: config.sessionSecret,
    store:
      store ||
      MongoStore.create({
        client: mongoose.connection.getClient(),
        collectionName: 'sessions',
        ttl: 14 * 24 * 60 * 60,
        touchAfter: 24 * 60 * 60,
      }),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    proxy: config.isProd,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProd,
      maxAge: 14 * 24 * 60 * 60 * 1000,
    },
  });
}

module.exports = { sessionMiddleware };
