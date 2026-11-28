const express = require("express");
const mongoose = require("mongoose");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const config = require("./config/env");
const dbReady = require("./middleware/dbReady");
const routes = require("./routes");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();

app.set("trust proxy", 1); // behind Vercel/Render proxy: use the real client IP for rate limiting
app.disable("x-powered-by");

app.use(helmet());
app.use(
  cors({
    origin(origin, cb) {
      // No Origin header = non-browser client (curl, server-to-server): allowed. Browsers must be on the allow-list.
      if (!origin || config.clientOrigins.includes(origin)) return cb(null, true);
      cb(new Error("CORS_NOT_ALLOWED"));
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  })
);
if (!config.isTest) app.use(morgan(config.isProd ? "combined" : "dev"));
app.use(express.json({ limit: "50kb" }));

// /health must answer even when the database is down, so it is mounted before dbReady.
app.get("/api/health", (_req, res) =>
  res.json({ success: true, data: { status: "ok", db: mongoose.connection.readyState === 1 ? "connected" : "disconnected", uptime: Math.round(process.uptime()), time: new Date().toISOString() } })
);
app.use("/api", dbReady, routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
