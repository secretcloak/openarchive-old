'use strict';
/** Accounts and access (FR-01, FR-02, FR-03, NFR-11). Needs MongoDB (in-memory or TEST_MONGODB_URI). */
const User = require('../src/models/User');
const Token = require('../src/models/Token');
const { outbox } = require('../src/services/mailer');
const { startDb, clearDb, stopDb } = require('./helpers/db');
const { makeClient } = require('./helpers/client');

const PASSWORD = 'correct horse battery';
const tokenFrom = (mail, path) => (mail.text.match(new RegExp(`${path}\\?token=([\\w-]+)`)) || [])[1];

async function register(client, overrides = {}) {
  return client.post('/api/v1/auth/register', { username: 'maya', email: 'maya@example.org', password: PASSWORD, ...overrides });
}

async function activeUser(client = makeClient()) {
  await register(client);
  await client.post('/api/v1/auth/verify-email', { token: tokenFrom(outbox.at(-1), '/verify-email') });
  return client;
}

beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
  await clearDb();
  outbox.length = 0;
});

describe('registration and email verification (FR-01)', () => {
  test('creates an unverified user with an Argon2id hash and emails a link', async () => {
    const res = await register(makeClient());
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ username: 'maya', email: 'maya@example.org', status: 'unverified', role: 'user' });
    expect(res.body.user.passwordHash).toBeUndefined();
    const user = await User.findOne({ username: 'maya' }).select('+passwordHash');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(outbox).toHaveLength(1);
    expect(tokenFrom(outbox[0], '/verify-email')).toBeTruthy();
    // only the hash of the token is stored
    const stored = await Token.findOne();
    expect(stored.tokenHash).not.toBe(tokenFrom(outbox[0], '/verify-email'));
  });

  test('returns field errors for invalid input', async () => {
    const res = await register(makeClient(), { username: 'x', email: 'nope', password: 'short' });
    expect(res.status).toBe(422);
    expect(Object.keys(res.body.errors).sort()).toEqual(['email', 'password', 'username']);
  });

  test('rejects a username that differs only in case, and a duplicate email', async () => {
    await register(makeClient());
    const sameName = await register(makeClient(), { username: 'MAYA', email: 'other@example.org' });
    expect(sameName.status).toBe(422);
    expect(sameName.body.errors.username).toBeDefined();
    const sameEmail = await register(makeClient(), { username: 'other' });
    expect(sameEmail.status).toBe(422);
    expect(sameEmail.body.errors.email).toBeDefined();
  });

  test('ignores injected query operators (NoSQL injection)', async () => {
    const res = await register(makeClient(), { username: { $gt: '' }, email: { $ne: null }, password: PASSWORD });
    expect(res.status).toBe(422);
  });

  test('verification link works once', async () => {
    const client = makeClient();
    await register(client);
    const token = tokenFrom(outbox[0], '/verify-email');
    expect((await client.post('/api/v1/auth/verify-email', { token })).status).toBe(200);
    expect((await client.post('/api/v1/auth/verify-email', { token })).status).toBe(400);
    expect((await User.findOne({ username: 'maya' })).status).toBe('active');
  });

  test('expired verification link is refused', async () => {
    const client = makeClient();
    await register(client);
    await Token.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await client.post('/api/v1/auth/verify-email', { token: tokenFrom(outbox[0], '/verify-email') });
    expect(res.status).toBe(400);
  });

  test('resending verification replaces the old link', async () => {
    const client = makeClient();
    await register(client);
    const first = tokenFrom(outbox[0], '/verify-email');
    await client.post('/api/v1/auth/resend-verification', { email: 'maya@example.org' }).then((r) => expect(r.status).toBe(200));
    const second = tokenFrom(outbox[1], '/verify-email');
    expect((await client.post('/api/v1/auth/verify-email', { token: first })).status).toBe(400);
    expect((await client.post('/api/v1/auth/verify-email', { token: second })).status).toBe(200);
  });
});

describe('log in and log out (FR-02, NFR-11)', () => {
  test('unverified users cannot log in', async () => {
    const client = makeClient();
    await register(client);
    const res = await client.post('/api/v1/auth/login', { login: 'maya', password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('unverified');
  });

  test('logs in with username or email, renews the session and sets a safe cookie', async () => {
    const client = await activeUser();
    const before = (await client.get('/api/v1/auth/csrf')).headers['set-cookie'];
    const res = await client.post('/api/v1/auth/login', { login: 'MAYA@example.org', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('maya');
    const cookie = res.headers['set-cookie'].find((c) => c.startsWith('oa.sid='));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    if (before) expect(cookie.split(';')[0]).not.toBe(before[0].split(';')[0]);
    expect((await client.get('/api/v1/auth/me')).body.user.username).toBe('maya');
  });

  test('wrong password gives a generic error', async () => {
    const client = await activeUser();
    const res = await client.post('/api/v1/auth/login', { login: 'maya', password: 'wrong password!!' });
    expect(res.status).toBe(401);
    expect(res.body.detail).toBe('Incorrect username, email or password.');
    const unknown = await client.post('/api/v1/auth/login', { login: 'nobody', password: PASSWORD });
    expect(unknown.body.detail).toBe('Incorrect username, email or password.');
  });

  test('rate-limits repeated failed log-ins', async () => {
    const client = await activeUser();
    for (let i = 0; i < 5; i++) await client.post('/api/v1/auth/login', { login: 'maya', password: 'wrong password!!' });
    const res = await client.post('/api/v1/auth/login', { login: 'maya', password: PASSWORD });
    expect(res.status).toBe(429);
  });

  test('logout ends the session', async () => {
    const client = await activeUser();
    await client.post('/api/v1/auth/login', { login: 'maya', password: PASSWORD });
    expect((await client.post('/api/v1/auth/logout')).status).toBe(204);
    expect((await client.get('/api/v1/auth/me')).body.user).toBeNull();
  });

  test('suspended users are logged out on their next request', async () => {
    const client = await activeUser();
    await client.post('/api/v1/auth/login', { login: 'maya', password: PASSWORD });
    await User.updateOne({ username: 'maya' }, { $set: { status: 'suspended' } });
    expect((await client.get('/api/v1/auth/me')).body.user).toBeNull();
  });
});

describe('password reset (FR-02)', () => {
  test('reset link changes the password once', async () => {
    const client = await activeUser();
    await client.post('/api/v1/auth/forgot-password', { email: 'maya@example.org' });
    const token = tokenFrom(outbox.at(-1), '/reset-password');
    const newPassword = 'a brand new passphrase';
    expect((await client.post('/api/v1/auth/reset-password', { token, password: newPassword })).status).toBe(200);
    expect((await client.post('/api/v1/auth/reset-password', { token, password: newPassword })).status).toBe(400);
    expect((await makeClient().post('/api/v1/auth/login', { login: 'maya', password: PASSWORD })).status).toBe(401);
    expect((await makeClient().post('/api/v1/auth/login', { login: 'maya', password: newPassword })).status).toBe(200);
  });

  test('rejects a short new password', async () => {
    const client = await activeUser();
    await client.post('/api/v1/auth/forgot-password', { email: 'maya@example.org' });
    const token = tokenFrom(outbox.at(-1), '/reset-password');
    const res = await client.post('/api/v1/auth/reset-password', { token, password: 'short' });
    expect(res.status).toBe(422);
  });

  test('does not reveal whether an email is registered', async () => {
    const res = await makeClient().post('/api/v1/auth/forgot-password', { email: 'nobody@example.org' });
    expect(res.status).toBe(200);
    expect(outbox).toHaveLength(0);
  });
});

describe('role-based access (FR-03)', () => {
  test('logged-in users without the admin role get 403 on admin routes', async () => {
    const client = await activeUser();
    await client.post('/api/v1/auth/login', { login: 'maya', password: PASSWORD });
    expect((await client.get('/api/v1/admin/queue')).status).toBe(403);
  });

  test('admins pass the admin access check', async () => {
    const client = await activeUser();
    await User.updateOne({ username: 'maya' }, { $set: { role: 'admin' } });
    await client.post('/api/v1/auth/login', { login: 'maya', password: PASSWORD });
    // No admin endpoints yet, so a 404 (not 403) shows the access check passed
    expect((await client.get('/api/v1/admin/queue')).status).toBe(404);
  });
});
