const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { verifyToken } = require("../utils/token");

/**
 * Authentication: the identity comes ONLY from the verified JWT. No controller ever reads a
 * user id from the request body, params or query for authorisation purposes.
 */
const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) throw ApiError.unauthorized();

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    throw err.name === "TokenExpiredError"
      ? new ApiError(401, "Session expired. Please sign in again.", "TOKEN_EXPIRED")
      : ApiError.unauthorized("Invalid token");
  }

  const user = await User.findById(payload.sub);
  if (!user) throw ApiError.unauthorized("Account no longer exists");

  // A password change bumps tokenVersion, which invalidates every token issued before it.
  if ((payload.v || 0) !== user.tokenVersion) {
    throw new ApiError(401, "Password was changed. Please sign in again.", "TOKEN_REVOKED");
  }

  req.user = user;
  next();
});

module.exports = { protect };
