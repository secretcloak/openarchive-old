'use strict';
/**
 * Errors as RFC 9457 problem details for the API, and friendly HTML pages for the site (NFR-09).
 */
const logger = require('../logger');

class HttpError extends Error {
  constructor(status, title, detail) {
    super(detail || title);
    this.status = status;
    this.title = title;
    this.detail = detail;
  }
}

function notFound(req, res, next) {
  next(new HttpError(404, 'Not Found', `No resource at ${req.path}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) logger.error({ err, reqId: req.id }, 'unhandled error');

  // Fail closed: never leak internal error messages for 5xx
  const title = status >= 500 ? 'Internal Server Error' : err.title || 'Error';
  const detail = status >= 500 ? undefined : err.detail || err.message;

  if (req.path.startsWith('/api/')) {
    res.status(status).type('application/problem+json').json({
      type: 'about:blank',
      title,
      status,
      ...(detail ? { detail } : {}),
      instance: req.originalUrl,
      ...(status < 500 && err.errors ? { errors: err.errors } : {}),
    });
    return;
  }
  res.status(status).render('pages/error', { title, status, detail });
}

module.exports = { HttpError, notFound, errorHandler };
