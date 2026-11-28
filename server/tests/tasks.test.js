const { request, app, setup, teardown, register, authed, mkTask } = require("./helpers");
const Activity = require("../src/models/Activity");

let token;
beforeAll(async () => { await setup(); ({ token } = await register()); });
afterAll(teardown);

describe("task CRUD", () => {
  test("creates a task with defaults", async () => {
    const res = await mkTask(token, { title: "  Buy milk  " });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ title: "Buy milk", status: "todo", priority: "medium", category: "General", tags: [], dueDate: null, completedAt: null });
    expect(res.body.data.id).toBeTruthy();
  });

  test("creates with all fields; tags are lowercased and de-duplicated; due date is a plain date", async () => {
    const res = await mkTask(token, { title: "Ship", description: "d", priority: "urgent", category: "Work", tags: ["API", "api", "Release"], dueDate: "2030-05-17" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ priority: "urgent", category: "Work", tags: ["api", "release"], dueDate: "2030-05-17" });
  });

  test("reads one task and lists tasks", async () => {
    const { body } = await mkTask(token, { title: "Readable" });
    const one = await request(app).get(`/api/tasks/${body.data.id}`).set(authed(token));
    expect(one.status).toBe(200);
    expect(one.body.data.title).toBe("Readable");
    const list = await request(app).get("/api/tasks").set(authed(token));
    expect(list.status).toBe(200);
    expect(list.body.meta).toMatchObject({ page: 1, limit: 20 });
    expect(list.body.data.length).toBeGreaterThan(0);
  });

  test("updates fields and can clear the due date", async () => {
    const { body } = await mkTask(token, { dueDate: "2030-01-01" });
    const res = await request(app).patch(`/api/tasks/${body.data.id}`).set(authed(token)).send({ title: "Renamed", priority: "low", dueDate: null });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ title: "Renamed", priority: "low", dueDate: null });
  });

  test("complete sets completedAt; reopen clears it", async () => {
    const { body } = await mkTask(token);
    const done = await request(app).patch(`/api/tasks/${body.data.id}/status`).set(authed(token)).send({ status: "completed" });
    expect(done.body.data.status).toBe("completed");
    expect(done.body.data.completedAt).toBeTruthy();
    const reopened = await request(app).patch(`/api/tasks/${body.data.id}/status`).set(authed(token)).send({ status: "in_progress" });
    expect(reopened.body.data).toMatchObject({ status: "in_progress", completedAt: null });
  });

  test("status can also be changed through the general PATCH", async () => {
    const { body } = await mkTask(token);
    const res = await request(app).patch(`/api/tasks/${body.data.id}`).set(authed(token)).send({ status: "completed" });
    expect(res.body.data.completedAt).toBeTruthy();
  });

  test("deletes a task (204) and it is then gone (404)", async () => {
    const { body } = await mkTask(token);
    expect((await request(app).delete(`/api/tasks/${body.data.id}`).set(authed(token))).status).toBe(204);
    expect((await request(app).get(`/api/tasks/${body.data.id}`).set(authed(token))).status).toBe(404);
    expect((await request(app).delete(`/api/tasks/${body.data.id}`).set(authed(token))).status).toBe(404);
  });

  test("writes activity records for created / moved / completed / reopened / deleted", async () => {
    const { token: t, user } = await register();
    const { body } = await mkTask(t, { title: "Tracked" });
    const id = body.data.id;
    const set = (status) => request(app).patch(`/api/tasks/${id}/status`).set(authed(t)).send({ status });
    await set("in_progress"); await set("completed"); await set("todo");
    await request(app).delete(`/api/tasks/${id}`).set(authed(t));
    const actions = (await Activity.find({ user: user.id }).sort({ createdAt: 1 })).map((a) => a.action);
    expect(actions).toEqual(["created", "moved", "completed", "reopened", "deleted"]);
  });
});

describe("validation", () => {
  test.each([
    ["empty title", { title: "   " }],
    ["title too long", { title: "x".repeat(121) }],
    ["bad status", { status: "done" }],
    ["bad priority", { priority: "critical" }],
    ["bad date format", { dueDate: "17/05/2030" }],
    ["impossible date", { dueDate: "2030-02-31" }],
    ["too many tags", { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }],
    ["description too long", { description: "x".repeat(2001) }],
    ["unknown field", { isAdmin: true }],
  ])("create rejects %s", async (_l, override) => {
    const res = await mkTask(token, override);
    expect(res.status).toBe(400);
  });

  test("empty PATCH body is rejected", async () => {
    const { body } = await mkTask(token);
    expect((await request(app).patch(`/api/tasks/${body.data.id}`).set(authed(token)).send({})).status).toBe(400);
  });

  test("malformed ids return 404 and malformed JSON returns 400", async () => {
    expect((await request(app).get("/api/tasks/not-an-id").set(authed(token))).status).toBe(404);
    const res = await request(app).post("/api/tasks").set(authed(token)).set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_JSON");
  });

  test("invalid query values are rejected", async () => {
    expect((await request(app).get("/api/tasks?status=bogus").set(authed(token))).status).toBe(400);
    expect((await request(app).get("/api/tasks?limit=5000").set(authed(token))).status).toBe(400);
  });
});

describe("search, filter, sort, pagination", () => {
  let t;
  beforeAll(async () => {
    ({ token: t } = await register());
    const data = [
      { title: "Alpha report", priority: "low", category: "Work", dueDate: "2020-01-01" },
      { title: "Beta (draft)", priority: "urgent", category: "Home", dueDate: "2031-01-01", status: "in_progress" },
      { title: "Gamma", priority: "high", category: "Work", status: "completed" },
      { title: "alpha again", priority: "medium", category: "Work", dueDate: "2030-06-01" },
    ];
    for (const d of data) await mkTask(t, d);
  });
  const get = (qs) => request(app).get(`/api/tasks?${qs}`).set(authed(t));
  const titles = (r) => r.body.data.map((x) => x.title);

  test("search is case-insensitive and treats input literally (regex chars are escaped)", async () => {
    expect(titles(await get("q=ALPHA")).sort()).toEqual(["Alpha report", "alpha again"]);
    expect(titles(await get("q=" + encodeURIComponent("(draft)")))).toEqual(["Beta (draft)"]);
    expect((await get("q=" + encodeURIComponent(".*"))).body.data).toHaveLength(0);
  });
  test("filters by status, priority and category", async () => {
    expect(titles(await get("status=completed"))).toEqual(["Gamma"]);
    expect(titles(await get("priority=urgent"))).toEqual(["Beta (draft)"]);
    expect((await get("category=Work")).body.meta.total).toBe(3);
  });
  test("filters by deadline: overdue excludes completed, none finds undated", async () => {
    expect(titles(await get("due=overdue"))).toEqual(["Alpha report"]);
    expect(titles(await get("due=none"))).toEqual(["Gamma"]);
    expect(titles(await get("dueFrom=2030-01-01&dueTo=2030-12-31"))).toEqual(["alpha again"]);
  });
  test("sorts by priority and by due date", async () => {
    expect(titles(await get("sort=priority&order=desc"))).toEqual(["Beta (draft)", "Gamma", "alpha again", "Alpha report"]);
    const byDue = titles(await get("sort=dueDate&order=asc&due=none")).concat();
    expect(byDue).toEqual(["Gamma"]);
    expect(titles(await get("sort=dueDate&order=asc&dueFrom=2000-01-01"))[0]).toBe("Alpha report");
  });
  test("sorting by due date always puts undated tasks last, in both directions", async () => {
    const asc = titles(await get("sort=dueDate&order=asc"));
    const desc = titles(await get("sort=dueDate&order=desc"));
    expect(asc).toEqual(["Alpha report", "alpha again", "Beta (draft)", "Gamma"]);
    expect(desc).toEqual(["Beta (draft)", "alpha again", "Alpha report", "Gamma"]);
    const page2 = await get("sort=dueDate&order=asc&limit=3&page=2");
    expect(titles(page2)).toEqual(["Gamma"]);
    expect(page2.body.data[0]).not.toHaveProperty("_noDue");
    expect(page2.body.data[0].id).toBeTruthy();
  });
  test("paginates", async () => {
    const p1 = await get("limit=3&page=1&sort=createdAt&order=asc");
    const p2 = await get("limit=3&page=2&sort=createdAt&order=asc");
    expect(p1.body.data).toHaveLength(3);
    expect(p2.body.data).toHaveLength(1);
    expect(p1.body.meta).toMatchObject({ total: 4, pages: 2 });
  });
  test("lists distinct categories for this user", async () => {
    const res = await request(app).get("/api/tasks/categories").set(authed(t));
    expect(res.body.data).toEqual(["Home", "Work"]);
  });
});


describe("activity history", () => {
  test("is paginated, newest first, with meta; the default page size is 15", async () => {
    const { token: t } = await register();
    for (let i = 1; i <= 7; i++) await mkTask(t, { title: `Task ${i}` });
    const p1 = await request(app).get("/api/activity?limit=5&page=1").set(authed(t));
    const p2 = await request(app).get("/api/activity?limit=5&page=2").set(authed(t));
    expect(p1.status).toBe(200);
    expect(p1.body.meta).toMatchObject({ page: 1, limit: 5, total: 7, pages: 2 });
    expect(p1.body.data).toHaveLength(5);
    expect(p2.body.data).toHaveLength(2);
    expect(p1.body.data[0].details).toBe('Created "Task 7"');
    const all = [...p1.body.data, ...p2.body.data].map((a) => a.id);
    expect(new Set(all).size).toBe(7); // no duplicates across pages
    const dflt = await request(app).get("/api/activity").set(authed(t));
    expect(dflt.body.meta.limit).toBe(15);
  });
  test("rejects out-of-range paging values", async () => {
    const { token: t } = await register();
    expect((await request(app).get("/api/activity?limit=500").set(authed(t))).status).toBe(400);
    expect((await request(app).get("/api/activity?page=0").set(authed(t))).status).toBe(400);
  });
});
