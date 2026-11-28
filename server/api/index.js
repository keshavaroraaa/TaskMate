// Vercel serverless entry point: the Express app is itself a (req, res) handler.
// The Mongo connection is created lazily on the first request and reused while the instance stays warm.
module.exports = require("../src/app");
