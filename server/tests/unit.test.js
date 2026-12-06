'use strict';
/** Tests that need no database. */
const request = require('supertest');
const session = require('express-session');
const { createApp } = require('../src/app');
const { requiredRole } = require('../src/middleware/auth');
const { checkPassword, hashToken } = require('../src/services/auth');

const app = createApp({ sessionStore: new session.MemoryStore(), clientDist: '' });

describe('access rules deny by default (FR-03)', () => {
  test.each([
    ['GET', '/items', 'guest'],
    ['GET', '/auth/me', 'guest'],
    ['POST', '/auth/login', 'guest'],
    ['POST', '/auth/register', 'guest'],
    ['POST', '/reports', 'guest'],
    ['GET', '/account/uploads', 'user'],
    ['POST', '/items', 'user'],
    ['DELETE', '/items/abc', 'user'],
    ['PUT', '/anything/new', 'user'],
    ['GET', '/admin/queue', 'admin'],
    ['PATCH', '/admin/items/1', 'admin'],
  ])('%s %s needs %s', (method, path, role) => {
    expect(requiredRole(method, path)).toBe(role);
  });
});

describe('HTTP basics', () => {
  test('API root describes the API', async () => {
    const res = await request(app).get('/api/v1');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'OpenArchive API', version: 'v1' });
  });

  test('sends security headers and hides the framework', async () => {
    const res = await request(app).get('/api/v1');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toBeDefined();
  });

  test('unknown API paths return RFC 9457 problem details', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ type: 'about:blank', status: 404, title: 'Not Found', instance: '/api/v1/nope' });
  });

  test('guests get 401 on protected endpoints', async () => {
    const res = await request(app).post('/api/v1/items').send({});
    expect(res.status).toBe(401);
  });

  test('state-changing requests without a CSRF token are refused', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ login: 'a', password: 'b' });
    expect(res.status).toBe(403);
    expect(res.body.detail).toMatch(/CSRF/);
  });

  test('malformed JSON gives a 400 problem', async () => {
    const res = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });

  test('/healthz reports 503 when the database is not connected', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(503);
  });
});

describe('auth helpers', () => {
  test('password length rules', () => {
    expect(checkPassword('short')).toMatch(/at least 10/);
    expect(checkPassword('a'.repeat(129))).toMatch(/at least 10/);
    expect(checkPassword('long enough password')).toBeNull();
  });

  test('tokens are stored as SHA-256 hashes', () => {
    expect(hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
