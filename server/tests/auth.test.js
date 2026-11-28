const { request, app, setup, teardown, register, authed, PASSWORD, uniqueEmail } = require("./helpers");
const User = require("../src/models/User");
const jwt = require("jsonwebtoken");

beforeAll(setup);
afterAll(teardown);

describe("registration", () => {
  test("creates an account, returns a token, and never returns the password hash", async () => {
    const { res, body } = await register();
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user.email).toBe(body.email);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });

  test("stores a bcrypt hash, not the plaintext password", async () => {
    const { body } = await register();
    const u = await User.findOne({ email: body.email }).select("+passwordHash");
    expect(u.passwordHash).not.toBe(body.password);
    expect(u.passwordHash).toMatch(/^\$2[aby]\$10\$/);
  });

  test("normalises email to lowercase and rejects duplicates with 409", async () => {
    const email = uniqueEmail();
    await register({ email });
    const dup = await register({ email: email.toUpperCase() });
    expect(dup.res.status).toBe(409);
  });

  test.each([
    ["short password", { password: "a1" }],
    ["password without a number", { password: "onlyletters" }],
    ["password without a letter", { password: "12345678" }],
    ["password over 72 chars", { password: "a1" + "x".repeat(80) }],
    ["bad email", { email: "not-an-email" }],
    ["short name", { name: "A" }],
  ])("rejects %s with 400 and field details", async (_label, override) => {
    const { res } = await register(override);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });
});

describe("login", () => {
  test("succeeds with correct credentials", async () => {
    const { body } = await register();
    const res = await request(app).post("/api/auth/login").send({ email: body.email, password: body.password });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toBeTruthy();
  });

  test("wrong password and unknown email give the same 401 message", async () => {
    const { body } = await register();
    const wrong = await request(app).post("/api/auth/login").send({ email: body.email, password: "Wrong-pass1" });
    const unknown = await request(app).post("/api/auth/login").send({ email: uniqueEmail(), password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  test("rejects a missing body with 400", async () => {
    const res = await request(app).post("/api/auth/login").send({});
    expect(res.status).toBe(400);
  });
});

describe("protected routes and tokens", () => {
  test("GET /auth/me returns the current user", async () => {
    const { token, body } = await register();
    const res = await request(app).get("/api/auth/me").set(authed(token));
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(body.email);
  });

  test("no token, malformed header, and garbage token all give 401", async () => {
    expect((await request(app).get("/api/tasks")).status).toBe(401);
    expect((await request(app).get("/api/tasks").set("Authorization", "Token abc")).status).toBe(401);
    expect((await request(app).get("/api/tasks").set(authed("not.a.jwt"))).status).toBe(401);
  });

  test("a token signed with another secret is rejected", async () => {
    const { user } = await register();
    const forged = jwt.sign({ sub: user.id }, "some-other-secret-some-other-secret-1234");
    expect((await request(app).get("/api/auth/me").set(authed(forged))).status).toBe(401);
  });

  test("an unsigned (alg: none) token is rejected", async () => {
    const { user } = await register();
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const none = `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: user.id })}.`;
    expect((await request(app).get("/api/auth/me").set(authed(none))).status).toBe(401);
  });

  test("an expired token returns 401 TOKEN_EXPIRED", async () => {
    const { user } = await register();
    const expired = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = await request(app).get("/api/auth/me").set(authed(expired));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("TOKEN_EXPIRED");
  });

  test("a valid token for a deleted account is rejected", async () => {
    const { token, user } = await register();
    await User.deleteOne({ _id: user.id });
    expect((await request(app).get("/api/auth/me").set(authed(token))).status).toBe(401);
  });
});

describe("settings", () => {
  test("updates name, bio and theme", async () => {
    const { token } = await register();
    const res = await request(app).patch("/api/users/me").set(authed(token)).send({ name: "New Name", bio: "Hello", theme: "dark" });
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ name: "New Name", bio: "Hello", preferences: { theme: "dark" } });
  });

  test("rejects unknown profile fields such as email", async () => {
    const { token } = await register();
    const res = await request(app).patch("/api/users/me").set(authed(token)).send({ email: "x@y.com" });
    expect(res.status).toBe(400);
  });

  test("changes password: old password stops working, old tokens are revoked, new token works", async () => {
    const { token, body } = await register();
    const bad = await request(app).patch("/api/users/me/password").set(authed(token)).send({ currentPassword: "Nope-nope1", newPassword: "Brand-new-pass1" });
    expect(bad.status).toBe(400);

    const ok = await request(app).patch("/api/users/me/password").set(authed(token)).send({ currentPassword: body.password, newPassword: "Brand-new-pass1" });
    expect(ok.status).toBe(200);

    expect((await request(app).get("/api/auth/me").set(authed(token))).status).toBe(401); // old token revoked
    expect((await request(app).get("/api/auth/me").set(authed(ok.body.data.token))).status).toBe(200);
    expect((await request(app).post("/api/auth/login").send({ email: body.email, password: body.password })).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ email: body.email, password: "Brand-new-pass1" })).status).toBe(200);
  });
});
