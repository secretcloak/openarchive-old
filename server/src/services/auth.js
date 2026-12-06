'use strict';
/**
 * Accounts and authentication (FR-01, FR-02, NFR-11).
 */
const crypto = require('node:crypto');
const argon2 = require('argon2');
const User = require('../models/User');
const Token = require('../models/Token');
const config = require('../config');
const { sendMail } = require('./mailer');
const { unprocessable } = require('../utils/http-error');

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
// OWASP-recommended Argon2id settings
const ARGON_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const MIN_PASSWORD = 10;
const MAX_PASSWORD = 128;

let dummy;
const dummyHash = () => (dummy ??= argon2.hash('not-a-real-password', ARGON_OPTIONS));

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const str = (v) => (typeof v === 'string' ? v : '');

function checkPassword(password) {
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    return `Use at least ${MIN_PASSWORD} characters.`;
  }
  return null;
}

async function createToken(userId, purpose, ttlMs) {
  const token = crypto.randomBytes(32).toString('base64url');
  await Token.create({ user: userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

/** Marks a token used and returns its user id, or null if unknown, used or expired. */
async function consumeToken(token, purpose) {
  if (!token) return null;
  const doc = await Token.findOneAndUpdate(
    { tokenHash: hashToken(token), purpose, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
  );
  return doc ? doc.user : null;
}

async function sendVerificationEmail(user) {
  await Token.deleteMany({ user: user._id, purpose: 'verify_email', usedAt: null });
  const token = await createToken(user._id, 'verify_email', VERIFY_TTL_MS);
  const link = `${config.baseUrl}/verify-email?token=${token}`;
  await sendMail({
    to: user.email,
    subject: 'Confirm your OpenArchive account',
    text: `Hi ${user.username},\n\nWelcome to OpenArchive. Confirm your email address within 24 hours:\n${link}\n\nIf you did not create an account, ignore this email.`,
  });
}

async function register(input) {
  const username = str(input.username).trim();
  const email = str(input.email).trim().toLowerCase();
  const password = str(input.password);

  const errors = {};
  const pwError = checkPassword(password);
  if (pwError) errors.password = pwError;
  const user = new User({ username, email, passwordHash: 'pending' });
  const validation = user.validateSync();
  if (validation) for (const [k, v] of Object.entries(validation.errors)) errors[k] = v.message;
  if (Object.keys(errors).length) throw unprocessable(errors);

  const taken = await User.findOne({ $or: [{ usernameLower: username.toLowerCase() }, { email }] }).lean();
  if (taken) {
    throw unprocessable(
      taken.email === email
        ? { email: 'An account with this email already exists. Try logging in.' }
        : { username: 'That username is taken.' },
    );
  }

  user.passwordHash = await argon2.hash(password, ARGON_OPTIONS);
  try {
    await user.save();
  } catch (err) {
    if (err.code === 11000) throw unprocessable({ username: 'That username or email is already registered.' });
    throw err;
  }
  await sendVerificationEmail(user);
  return user;
}

async function verifyEmail(token) {
  const userId = await consumeToken(str(token), 'verify_email');
  if (!userId) return null;
  return User.findOneAndUpdate({ _id: userId, status: 'unverified' }, { $set: { status: 'active' } }, { new: true });
}

/** Re-sends the verification link. Always succeeds, so it does not reveal which emails exist. */
async function resendVerification(email) {
  const user = await User.findOne({ email: str(email).trim().toLowerCase(), status: 'unverified' });
  if (user) await sendVerificationEmail(user);
}

/** Returns { user } or { error } with a generic message (NFR-11). */
async function authenticate(login, password) {
  const value = str(login).trim();
  const user = await User.findOne({
    $or: [{ usernameLower: value.toLowerCase() }, { email: value.toLowerCase() }],
  }).select('+passwordHash');
  // Verify against a dummy hash when the user is unknown, so timing does not reveal which accounts exist
  const hash = user ? user.passwordHash : await dummyHash();
  const ok = await argon2.verify(hash, str(password)).catch(() => false);
  if (!user || !ok) return { error: 'Incorrect username, email or password.' };
  if (user.status === 'unverified') return { error: 'Please confirm your email address first.', code: 'unverified' };
  if (user.status === 'suspended') return { error: 'This account is suspended. Contact us if you think this is a mistake.', code: 'suspended' };
  return { user };
}

async function requestPasswordReset(email) {
  const user = await User.findOne({ email: str(email).trim().toLowerCase() });
  if (!user) return;
  const token = await createToken(user._id, 'reset_password', RESET_TTL_MS);
  await sendMail({
    to: user.email,
    subject: 'Reset your OpenArchive password',
    text: `Use this link within 1 hour to choose a new password:\n${config.baseUrl}/reset-password?token=${token}\n\nIf you did not ask for this, ignore this email. Your password stays the same.`,
  });
}

async function resetPassword(token, password, sessionCollection) {
  const pwError = checkPassword(str(password));
  if (pwError) throw unprocessable({ password: pwError });
  const userId = await consumeToken(str(token), 'reset_password');
  if (!userId) return false;
  const passwordHash = await argon2.hash(str(password), ARGON_OPTIONS);
  await User.updateOne({ _id: userId }, { $set: { passwordHash } });
  // Sign the user out everywhere (sessions store userId as a string)
  if (sessionCollection) {
    await sessionCollection.deleteMany({ session: { $regex: `"userId":"${userId.toString()}"` } });
  }
  return true;
}

module.exports = {
  register, verifyEmail, resendVerification, authenticate, requestPasswordReset, resetPassword,
  hashToken, checkPassword,
};
