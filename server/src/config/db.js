const mongoose = require("mongoose");
const config = require("./env");

/**
 * Connection reuse.
 * The mongoose connection (and its pool) is cached on `global`, so:
 *  - in a long-running process we connect once;
 *  - in a serverless runtime a warm instance reuses the existing pool
 *    instead of opening a new TCP+TLS+auth handshake on every request.
 */
let cached = global.__taskmateMongoose;
if (!cached) cached = global.__taskmateMongoose = { promise: null };

mongoose.set("strictQuery", true);

function connectDB() {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
  if (!cached.promise) {
    cached.promise = mongoose
      .connect(config.mongoUri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 3000, // fail fast instead of hanging for 30s
        socketTimeoutMS: 20000,
        // Ensure indexes exist on connect (a cheap no-op once they do). The unique email index is a correctness
        // guarantee, not just an optimisation. On very large collections you would build indexes via a migration instead.
        autoIndex: true,
      })
      .catch((err) => {
        cached.promise = null; // allow a retry on the next request
        throw err;
      });
  }
  return cached.promise;
}

async function disconnectDB() {
  cached.promise = null;
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
