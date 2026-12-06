'use strict';
require('dotenv').config({ quiet: true });

const env = process.env.NODE_ENV || 'development';

const config = {
  env,
  isProd: env === 'production',
  isTest: env === 'test',
  port: Number(process.env.PORT) || 4000,
  // Public address of the site, used in emails and permanent links
  baseUrl: (process.env.BASE_URL || 'http://localhost:5173').replace(/\/$/, ''),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/openarchive',
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-secret-change-me',
  storageDir: process.env.STORAGE_DIR || './storage',
  smtpUrl: process.env.SMTP_URL || '',
  mailFrom: process.env.MAIL_FROM || 'OpenArchive <no-reply@openarchive.local>',
  // Number of reverse proxies in front of the app (Nginx = 1), so client IPs are correct
  trustProxy: Number(process.env.TRUST_PROXY ?? 1),
  // Path to the built React app, served by Express in production
  clientDist: process.env.CLIENT_DIST || '',
  logLevel: process.env.LOG_LEVEL || (env === 'test' ? 'silent' : 'info'),
};

// Refuse to start in production with unsafe defaults
if (config.isProd && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('SESSION_SECRET must be set to at least 32 random characters in production');
}

module.exports = config;
