const mongoose = require("mongoose");
const config = require("./env");

let cached = global.__taskmateMongoose;

if (!cached) {
  cached = global.__taskmateMongoose = {
    promise: null,
  };
}

mongoose.set("strictQuery", true);

function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose);
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(config.mongoUri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 8000,
        socketTimeoutMS: 20000,
        tls: true,
        autoIndex: true,
      })
      .then((connection) => {
        console.log("[MongoDB] Connected successfully");
        return connection;
      })
      .catch((err) => {
        console.error("[MongoDB] Error:", err.name);
        console.error("[MongoDB] Message:", err.message);

        for (const [host, server] of err.reason?.servers ?? []) {
          console.error("[MongoDB] Server:", host);
          console.error("[MongoDB] Cause:", server.error?.message);
          console.error("[MongoDB] Code:", server.error?.code);
          console.error(
            "[MongoDB] Nested cause:",
            server.error?.cause?.message
          );
        }

        cached.promise = null;
        throw err;
      });
  }

  return cached.promise;
}

async function disconnectDB() {
  cached.promise = null;
  await mongoose.disconnect();
}

module.exports = {
  connectDB,
  disconnectDB,
};