const { request, app, setup, teardown } = require("./helpers");

beforeAll(setup);
afterAll(teardown);

test("health check reports status and database state", async () => {
  const res = await request(app).get("/api/health");
  expect(res.status).toBe(200);
  expect(res.body.data).toMatchObject({ status: "ok", db: "connected" });
});
test("unknown routes return a JSON 404", async () => {
  const res = await request(app).get("/api/nope");
  expect(res.status).toBe(404);
  expect(res.body.error.code).toBe("NOT_FOUND");
});
test("security headers are set and x-powered-by is hidden", async () => {
  const res = await request(app).get("/api/health");
  expect(res.headers["x-powered-by"]).toBeUndefined();
  expect(res.headers["x-content-type-options"]).toBe("nosniff");
});
test("CORS allows the configured origin and blocks others", async () => {
  const ok = await request(app).get("/api/health").set("Origin", "http://localhost:5173");
  expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
  const bad = await request(app).get("/api/health").set("Origin", "https://evil.example");
  expect(bad.status).toBe(403);
  expect(bad.headers["access-control-allow-origin"]).toBeUndefined();
});
test("oversized bodies are rejected with 413", async () => {
  const res = await request(app).post("/api/auth/login").send({ email: "a@b.com", password: "x".repeat(60000) });
  expect(res.status).toBe(413);
});
test("error responses never contain stack traces", async () => {
  const res = await request(app).get("/api/tasks");
  expect(JSON.stringify(res.body)).not.toMatch(/at .*\.js:\d+/);
});
