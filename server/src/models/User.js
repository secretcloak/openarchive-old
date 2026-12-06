'use strict';
const mongoose = require('mongoose');

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, 'Choose a username.'],
      trim: true,
      match: [USERNAME_RE, 'Use 3 to 30 letters, numbers, dashes or underscores.'],
    },
    // Lower-cased copy so "Maya" and "maya" count as the same name
    usernameLower: { type: String, unique: true, index: true },
    email: {
      type: String,
      required: [true, 'Enter your email address.'],
      trim: true,
      lowercase: true,
      maxlength: [254, 'Enter a valid email address.'],
      match: [EMAIL_RE, 'Enter a valid email address.'],
      unique: true,
      index: true,
    },
    passwordHash: { type: String, required: true, select: false }, // Argon2id (NFR-11)
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    status: { type: String, enum: ['unverified', 'active', 'suspended'], default: 'unverified' },
    displayName: { type: String, trim: true, maxlength: 60 },
    bio: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

userSchema.pre('validate', function setLower() {
  if (this.username) this.usernameLower = this.username.toLowerCase();
});

/** Public shape sent to the browser. Never includes the password hash. */
userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    username: this.username,
    email: this.email,
    role: this.role,
    status: this.status,
    displayName: this.displayName || null,
    bio: this.bio || null,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
module.exports.USERNAME_RE = USERNAME_RE;
module.exports.EMAIL_RE = EMAIL_RE;
