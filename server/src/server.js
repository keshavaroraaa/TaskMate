const config = require("./config/env");
const app = require("./app");
const { connectDB, disconnectDB } = require("./config/db");

async function main() {
  await connectDB();
  console.log("[db] connected");
  const server = app.listen(config.port, () => console.log(`[api] listening on :${config.port} (${config.nodeEnv})`));

  const shutdown = (sig) => {
    console.log(`[api] ${sig} received, shutting down`);
    server.close(async () => { await disconnectDB(); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  ["SIGINT", "SIGTERM"].forEach((s) => process.on(s, () => shutdown(s)));
}

main().catch((err) => { console.error("[api] failed to start:", err.message); process.exit(1); });
