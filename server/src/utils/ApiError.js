class ApiError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code || "ERROR";
    this.details = details;
    this.isOperational = true;
  }
  static badRequest(msg, details) { return new ApiError(400, msg, "BAD_REQUEST", details); }
  static unauthorized(msg = "Authentication required") { return new ApiError(401, msg, "UNAUTHORIZED"); }
  static notFound(msg = "Resource not found") { return new ApiError(404, msg, "NOT_FOUND"); }
  static conflict(msg) { return new ApiError(409, msg, "CONFLICT"); }
}
module.exports = ApiError;
