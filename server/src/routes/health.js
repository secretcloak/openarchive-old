'use strict';
const express = require('express');
const mongoose = require('mongoose');

const router = express.Router();

/** Liveness and database check for the uptime monitor and Docker (NFR-17). */
router.get('/healthz', async (req, res) => {
  try {
    await mongoose.connection.db.admin().ping();
    res.set('Cache-Control', 'no-store').json({ status: 'ok', db: 'ok' });
  } catch {
    res.status(503).set('Cache-Control', 'no-store').json({ status: 'degraded', db: 'unreachable' });
  }
});

module.exports = router;
