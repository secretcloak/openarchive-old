'use strict';
/** Errors as RFC 9457 problem details (NFR-09). 5xx details are never sent to clients. */
const mongoose = require('mongoose');
const logger = require('../config/logger');
const { HttpError } = require('../utils/http-error');

function notFoundHandler(req, res, next) {
  next(new HttpError(404, 'Not Found', `No resource at ${req.path}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Turn Mongoose validation errors into 422 with field messages
  if (err instanceof mongoose.Error.ValidationError) {
    const errors = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
    err = new HttpError(422, 'Unprocessable Content', 'Some fields are invalid.', { errors });
  } else if (err instanceof mongoose.Error.CastError) {
    err = new HttpError(404, 'Not Found', 'Not found.');
  } else if (err.type === 'entity.parse.failed') {
    err = new HttpError(400, 'Bad Request', 'The request body is not valid JSON.');
  } else if (err.type === 'entity.too.large') {
    err = new HttpError(413, 'Content Too Large', 'The request body is too large.');
  }

  const status = err.status || err.statusCode || 500;
  if (status >= 500) (req.log || logger).error({ err }, 'unhandled error');

  res
    .status(status)
    .type('application/problem+json')
    .json({
      type: 'about:blank',
      title: status >= 500 ? 'Internal Server Error' : err.title || 'Error',
      status,
      ...(status < 500 && (err.detail || err.message) ? { detail: err.detail || err.message } : {}),
      instance: req.originalUrl,
      ...(status < 500 && err.errors ? { errors: err.errors } : {}),
      ...(req.id ? { requestId: req.id } : {}),
    });
}

module.exports = { notFoundHandler, errorHandler };
