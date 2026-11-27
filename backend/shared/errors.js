class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function badRequest(message, code = 'VALIDATION_ERROR') {
  return new ApiError(400, code, message);
}

function unauthorized(message = 'Please log in first.', code = 'UNAUTHORIZED') {
  return new ApiError(401, code, message);
}

function forbidden(message = 'You are not allowed to do this.', code = 'FORBIDDEN') {
  return new ApiError(403, code, message);
}

function notFound(message, code = 'NOT_FOUND') {
  return new ApiError(404, code, message);
}

function conflict(message, code = 'CONFLICT') {
  return new ApiError(409, code, message);
}

function asyncHandler(controllerFunction) {
  return async function (req, res, next) {
    try {
      await controllerFunction(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

function errorHandler(error, req, res, next) {
  if (error instanceof ApiError) {
    return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Request body is not valid JSON.' } });
  }
  console.error(error);
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' } });
}

module.exports = { ApiError, badRequest, unauthorized, forbidden, notFound, conflict, asyncHandler, errorHandler };
