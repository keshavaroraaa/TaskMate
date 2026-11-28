const { ZodError } = require("zod");
const mongoose = require("mongoose");
const config = require("../config/env");

const notFound = (req, res) =>
  res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: `Route ${req.method} ${req.originalUrl.split("?")[0]} not found` } });

// Central error handler. Known errors are translated to safe client messages;
// anything unexpected becomes a generic 500 and the stack is only logged server-side.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, _next) => {
  let status = err.status || 500;
  let code = err.code || "INTERNAL_ERROR";
  let message = err.message;
  let details;

  if (err instanceof ZodError) {
    status = 400; code = "VALIDATION_ERROR"; message = "Please check the highlighted fields";
    details = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400; code = "VALIDATION_ERROR"; message = "Validation failed";
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400; code = "BAD_REQUEST"; message = "Invalid value";
  } else if (err.code === 11000) {
    status = 409; code = "CONFLICT"; message = "That value is already in use";
  } else if (err.type === "entity.parse.failed") {
    status = 400; code = "BAD_JSON"; message = "Request body is not valid JSON";
  } else if (err.type === "entity.too.large") {
    status = 413; code = "PAYLOAD_TOO_LARGE"; message = "Request body is too large";
  } else if (err.name === "MongooseServerSelectionError" || err.name === "MongoNetworkError") {
    status = 503; code = "DB_UNAVAILABLE"; message = "The database is temporarily unavailable. Please try again.";
  } else if (err.message === "CORS_NOT_ALLOWED") {
    status = 403; code = "CORS"; message = "Origin not allowed";
  } else if (!err.isOperational) {
    status = 500; code = "INTERNAL_ERROR"; message = "Something went wrong on our side";
  }

  if (status >= 500 && !config.isTest) console.error(`[error] ${req.method} ${req.originalUrl}`, err);

  res.status(status).json({ success: false, error: { code, message, ...(details ? { details } : {}) } });
};

module.exports = { notFound, errorHandler };
