// An error whose message is safe to show to the person using the app.
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (message, details) => new AppError(400, 'bad_request', message, details);
const unauthorized = (message = 'Please sign in') => new AppError(401, 'unauthorized', message);
const forbidden = (message = 'You do not have access to this') => new AppError(403, 'forbidden', message);
const notFound = (message = 'Not found') => new AppError(404, 'not_found', message);
const conflict = (message) => new AppError(409, 'conflict', message);
const tooMany = (message = 'Too many attempts, please wait a moment') => new AppError(429, 'rate_limited', message);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound, conflict, tooMany };
