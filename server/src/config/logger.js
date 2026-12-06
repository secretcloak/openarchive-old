'use strict';
const pino = require('pino');
const config = require('./index');

module.exports = pino({
  level: config.logLevel,
  redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
});
