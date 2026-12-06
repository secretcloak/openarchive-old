'use strict';
const mongoose = require('mongoose');

/**
 * Single-use tokens for email verification (24 h) and password reset (1 h) (FR-01, FR-02).
 * Only a SHA-256 hash is stored, so a database leak does not expose working links.
 * MongoDB deletes expired tokens automatically through the TTL index.
 */
const tokenSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  purpose: { type: String, enum: ['verify_email', 'reset_password'], required: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  usedAt: { type: Date, default: null },
});

module.exports = mongoose.models.Token || mongoose.model('Token', tokenSchema);
