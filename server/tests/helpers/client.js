'use strict';
const request = require('supertest');
const session = require('express-session');
const { createApp } = require('../../src/app');

/** An app using an in-memory session store, plus a cookie-keeping agent that handles CSRF. */
function makeClient(app = createApp({ sessionStore: new session.MemoryStore(), clientDist: '' })) {
  const agent = request.agent(app);
  let csrf = null;

  async function token() {
    if (!csrf) csrf = (await agent.get('/api/v1/auth/csrf')).body.csrfToken;
    return csrf;
  }

  return {
    app,
    agent,
    get: (url) => agent.get(url),
    async post(url, body = {}) {
      const res = await agent.post(url).set('X-CSRF-Token', await token()).send(body);
      if (res.body && res.body.csrfToken) csrf = res.body.csrfToken; // new session after log-in
      return res;
    },
    async patch(url, body = {}) {
      return agent.patch(url).set('X-CSRF-Token', await token()).send(body);
    },
    async del(url) {
      return agent.delete(url).set('X-CSRF-Token', await token());
    },
  };
}

module.exports = { makeClient };
