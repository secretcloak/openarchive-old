'use strict';
const config = require('./config');
const logger = require('./config/logger');
const { connectDb, disconnectDb } = require('./config/db');
const { createApp } = require('./app');

async function main() {
  await connectDb();
  const app = createApp();
  const server = app.listen(config.port, () => {
    logger.info(`OpenArchive API listening on port ${config.port} (${config.env})`);
  });

  // Graceful shutdown for Docker and process managers
  const shutdown = (signal) => {
    logger.info({ signal }, 'shutting down');
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  logger.fatal(err, 'failed to start');
  process.exit(1);
});
