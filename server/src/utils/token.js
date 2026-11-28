const jwt = require("jsonwebtoken");
const config = require("../config/env");

const signToken = (user) =>
  jwt.sign({ sub: String(user._id), v: user.tokenVersion || 0 }, config.jwtSecret, { expiresIn: config.jwtExpiresIn, algorithm: "HS256" });

// `algorithms` is pinned so a token cannot downgrade the verification algorithm.
const verifyToken = (token) => jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });

module.exports = { signToken, verifyToken };
