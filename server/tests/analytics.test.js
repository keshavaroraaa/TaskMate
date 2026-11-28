const { request, app, setup, teardown, register, authed, mkTask } = require("./helpers");

beforeAll(setup);
afterAll(teardown);

test("summary numbers are computed from the user's real tasks", async () => {
  const { token } = await register();
  const set = (id, status) => request(app).patch(`/api/tasks/${id}/status`).set(authed(token)).send({ status });
  const a = (await mkTask(token, { title: "a", priority: "urgent", dueDate: "2001-01-01" })).body.data; // overdue
  const b = (await mkTask(token, { title: "b", priority: "low" })).body.data;
  const c = (await mkTask(token, { title: "c", priority: "high", dueDate: "2001-01-01" })).body.data;
  await mkTask(token, { title: "d" });
  await set(b.id, "completed");
  await set(c.id, "in_progress");
  void a;

  const res = await request(app).get("/api/analytics/summary?tz=UTC").set(authed(token));
  expect(res.status).toBe(200);
  expect(res.body.data.totals).toMatchObject({ total: 4, completed: 1, pending: 2, inProgress: 1, overdue: 2, completionRate: 25 });
  expect(res.body.data.byPriority).toMatchObject({ urgent: 1, low: 1, high: 1, medium: 1 });
  expect(res.body.data.byStatus).toEqual({ todo: 2, in_progress: 1, completed: 1 });
});

test("an empty account yields zeros, not errors", async () => {
  const { token } = await register();
  const res = await request(app).get("/api/analytics/summary").set(authed(token));
  expect(res.body.data.totals).toMatchObject({ total: 0, completionRate: 0, overdue: 0 });
});

test("today and upcoming lists are bucketed by the caller's date", async () => {
  const { token } = await register();
  const { todayIn } = require("../src/utils/dates");
  const today = todayIn("UTC");
  const tomorrow = new Date(Date.parse(today + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
  await mkTask(token, { title: "due today", dueDate: today });
  await mkTask(token, { title: "due tomorrow", dueDate: tomorrow });
  const res = await request(app).get("/api/analytics/summary?tz=UTC").set(authed(token));
  expect(res.body.data.todayTasks.map((t) => t.title)).toEqual(["due today"]);
  expect(res.body.data.upcoming.map((t) => t.title)).toEqual(["due tomorrow"]);
  expect(res.body.data.totals.dueToday).toBe(1);
});

test("trends returns one bucket per day and counts created/completed", async () => {
  const { token } = await register();
  const t = (await mkTask(token, { title: "x" })).body.data;
  await request(app).patch(`/api/tasks/${t.id}/status`).set(authed(token)).send({ status: "completed" });
  const res = await request(app).get("/api/analytics/trends?days=7&tz=UTC").set(authed(token));
  expect(res.status).toBe(200);
  expect(res.body.data.series).toHaveLength(7);
  expect(res.body.data).toMatchObject({ createdInRange: 1, completedInRange: 1 });
  const last = res.body.data.series[6];
  expect(last).toMatchObject({ created: 1, completed: 1 });
});

test("invalid time zone falls back to UTC instead of failing", async () => {
  const { token } = await register();
  expect((await request(app).get("/api/analytics/summary?tz=Not/AZone").set(authed(token))).status).toBe(200);
  expect((await request(app).get("/api/analytics/trends?days=7&tz=Not/AZone").set(authed(token))).status).toBe(200);
});
