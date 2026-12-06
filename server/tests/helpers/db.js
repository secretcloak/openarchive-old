'use strict';
/**
 * Test database: uses TEST_MONGODB_URI when set (CI runs a MongoDB service), otherwise starts an
 * in-memory MongoDB with mongodb-memory-server.
 */
const mongoose = require('mongoose');

let memoryServer;

async function startDb() {
  let uri = process.env.TEST_MONGODB_URI;
  if (!uri) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri();
  }
  // A separate database per test file keeps files independent
  const dbName = `oa_test_${process.env.JEST_WORKER_ID || 0}_${Date.now()}`;
  await mongoose.connect(uri, { dbName });
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}

async function clearDb() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

async function stopDb() {
  if (mongoose.connection.db) await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
}

module.exports = { startDb, clearDb, stopDb };
