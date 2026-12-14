const mongoose = require('mongoose');
const { AppError, badRequest, notFound } = require('../lib/errors');

function toAppError(error) {
  if (error instanceof AppError) return error;
  if (error instanceof mongoose.Error.CastError) return badRequest('Invalid request');
  if (error.type === 'entity.too.large') return new AppError(413, 'too_large', 'The request is too large');
  if (error.type?.startsWith('entity.') || error.type?.startsWith('encoding.')) return badRequest('Invalid request');
  return null;
}

const notFoundHandler = (_req, _res, next) => next(notFound());

function errorHandler(error, req, res, next) {
  const appError = toAppError(error);
  if (!appError || appError.status >= 500) {
    req.log.error({ err: error }, 'request failed');
  }
  if (res.headersSent) return next(error);

  const { status, code, message, details } =
    appError ?? new AppError(500, 'internal', 'Something went wrong. Please try again.');
  return res.status(status).json({ error: { code, message, details, requestId: req.id } });
}

module.exports = { errorHandler, notFoundHandler, toAppError };
