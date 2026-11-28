const { request, app, setup, teardown, register, authed, mkTask } = require("./helpers");
const Task = require("../src/models/Task");

let alice, bob, aliceTask;
beforeAll(async () => {
  await setup();
  alice = await register({ name: "Alice" });
  bob = await register({ name: "Bob" });
  aliceTask = (await mkTask(alice.token, { title: "Alice private", category: "Secret" })).body.data;
  await mkTask(bob.token, { title: "Bob task", category: "Bobs" });
});
afterAll(teardown);

describe("user data isolation", () => {
  test("Bob cannot read Alice's task by id (404, not 403: existence is not leaked)", async () => {
    const res = await request(app).get(`/api/tasks/${aliceTask.id}`).set(authed(bob.token));
    expect(res.status).toBe(404);
  });
  test("Bob cannot update Alice's task, and it is unchanged", async () => {
    const res = await request(app).patch(`/api/tasks/${aliceTask.id}`).set(authed(bob.token)).send({ title: "Hacked" });
    expect(res.status).toBe(404);
    expect((await Task.findById(aliceTask.id)).title).toBe("Alice private");
  });
  test("Bob cannot change Alice's task status", async () => {
    const res = await request(app).patch(`/api/tasks/${aliceTask.id}/status`).set(authed(bob.token)).send({ status: "completed" });
    expect(res.status).toBe(404);
    expect((await Task.findById(aliceTask.id)).status).toBe("todo");
  });
  test("Bob cannot delete Alice's task, and it still exists", async () => {
    expect((await request(app).delete(`/api/tasks/${aliceTask.id}`).set(authed(bob.token))).status).toBe(404);
    expect(await Task.exists({ _id: aliceTask.id })).toBeTruthy();
  });
  test("lists, categories, analytics and activity only include the caller's data", async () => {
    const list = await request(app).get("/api/tasks").set(authed(bob.token));
    expect(list.body.data.map((t) => t.title)).toEqual(["Bob task"]);
    expect((await request(app).get("/api/tasks/categories").set(authed(bob.token))).body.data).toEqual(["Bobs"]);
    expect((await request(app).get("/api/analytics/summary").set(authed(bob.token))).body.data.totals.total).toBe(1);
    const act = await request(app).get("/api/activity").set(authed(bob.token));
    expect(act.body.data.every((a) => a.user === bob.user.id)).toBe(true);
  });
  test("a client-supplied user id is rejected on create and cannot reassign ownership on update", async () => {
    const create = await mkTask(bob.token, { user: alice.user.id });
    expect(create.status).toBe(400);
    const mine = (await mkTask(bob.token, { title: "mine" })).body.data;
    const upd = await request(app).patch(`/api/tasks/${mine.id}`).set(authed(bob.token)).send({ user: alice.user.id });
    expect(upd.status).toBe(400);
    expect((await Task.findById(mine.id)).user.toString()).toBe(bob.user.id);
  });
  test("a NoSQL operator injected into a query param is rejected, not executed", async () => {
    const res = await request(app).get("/api/tasks?status[$ne]=completed").set(authed(bob.token));
    expect(res.status).toBe(400);
  });
  test("a NoSQL operator injected into the login body is rejected", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: { $gt: "" }, password: { $gt: "" } });
    expect(res.status).toBe(400);
  });
});
