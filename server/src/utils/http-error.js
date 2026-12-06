'use strict';

class HttpError extends Error {
  constructor(status, title, detail, extra = {}) {
    super(detail || title);
    this.status = status;
    this.title = title;
    this.detail = detail;
    Object.assign(this, extra);
  }
}

const badRequest = (detail, extra) => new HttpError(400, 'Bad Request', detail, extra);
const unauthorized = (detail = 'Please log in first.') => new HttpError(401, 'Unauthorized', detail);
const forbidden = (detail = 'You do not have permission to do that.') => new HttpError(403, 'Forbidden', detail);
const notFound = (detail = 'Not found.') => new HttpError(404, 'Not Found', detail);
const conflict = (detail, extra) => new HttpError(409, 'Conflict', detail, extra);
const unprocessable = (errors, detail = 'Some fields are invalid.') =>
  new HttpError(422, 'Unprocessable Content', detail, { errors });

module.exports = { HttpError, badRequest, unauthorized, forbidden, notFound, conflict, unprocessable };
