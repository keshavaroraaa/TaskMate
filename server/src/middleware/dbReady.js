const { connectDB } = require("../config/db");

// Ensures a (cached) connection exists before any route runs. On a warm instance this is a no-op.
module.exports = (_req, _res, next) => connectDB().then(() => next(), next);
