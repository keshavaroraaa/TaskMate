process.env.NODE_ENV = "test";
// Tests run against a REAL MongoDB. Point TEST_MONGODB_URI at a throwaway database (it is dropped after the run).
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/taskmate_test";
process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123456";
process.env.CLIENT_ORIGINS = "http://localhost:5173";
