'use strict';
const nodemailer = require('nodemailer');
const config = require('../config');
const logger = require('../config/logger');

/** Messages sent during tests, so tests can read verification and reset links. */
const outbox = [];

let transport;
function getTransport() {
  if (!transport) {
    transport = config.smtpUrl
      ? nodemailer.createTransport(config.smtpUrl)
      : nodemailer.createTransport({ jsonTransport: true });
  }
  return transport;
}

async function sendMail({ to, subject, text, html }) {
  if (config.isTest) {
    outbox.push({ to, subject, text });
    return;
  }
  await getTransport().sendMail({ from: config.mailFrom, to, subject, text, html });
  // Without SMTP in development, print the email so links can be clicked from the log
  if (!config.smtpUrl) logger.info({ to, subject, text }, 'email (SMTP_URL not set, printed instead of sent)');
}

module.exports = { sendMail, outbox };
