'use strict';
/**
 * Role-based access control (FR-03). Every API request is checked against ACCESS_RULES on
 * the server. The first matching rule wins; a request that matches no rule needs a logged-in
 * user, so new endpoints are closed to guests by default.
 */
const User = require('../models/User');
const { unauthorized, forbidden } = require('../utils/http-error');

const ROLE_RANK = { guest: 0, user: 1, admin: 2 };

const ACCESS_RULES = [
  { path: /^\/admin(\/|$)/, role: 'admin' },
  { methods: ['GET'], path: /^\/auth\/me$/, role: 'guest' },
  { methods: ['GET', 'HEAD', 'OPTIONS'], path: /^\/(account|me)(\/|$)/, role: 'user' },
  { methods: ['GET', 'HEAD', 'OPTIONS'], path: /.*/, role: 'guest' },
  {
    methods: ['POST'],
    path: /^\/auth\/(register|login|logout|verify-email|resend-verification|forgot-password|reset-password)$/,
    role: 'guest',
  },
  { methods: ['POST'], path: /^\/reports$/, role: 'guest' },
];

/** Role needed for a method and a path relative to /api/v1. */
function requiredRole(method, path) {
  const rule = ACCESS_RULES.find((r) => (!r.methods || r.methods.includes(method)) && r.path.test(path));
  return rule ? rule.role : 'user';
}

async function loadUser(req, res, next) {
  req.user = null;
  if (req.session && req.session.userId) {
    const user = await User.findById(req.session.userId);
    if (user && user.status === 'active') req.user = user;
    else delete req.session.userId;
  }
  next();
}

function enforceAccess(req, res, next) {
  const needed = requiredRole(req.method, req.path);
  const have = req.user ? req.user.role : 'guest';
  if (ROLE_RANK[have] >= ROLE_RANK[needed]) return next();
  next(req.user ? forbidden() : unauthorized());
}

module.exports = { loadUser, enforceAccess, requiredRole, ACCESS_RULES };
