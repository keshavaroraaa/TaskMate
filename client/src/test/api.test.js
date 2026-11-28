import api, { errorMessage, fieldErrors, tokenStore } from "../lib/api";

describe("errorMessage", () => {
  it("prefers the server's message", () => expect(errorMessage({ response: { data: { error: { message: "Nope" } } } })).toBe("Nope"));
  it("explains an unreachable server", () => expect(errorMessage({ request: {} })).toMatch(/Can't reach the server/));
  it("explains a timeout", () => expect(errorMessage({ code: "ECONNABORTED" })).toMatch(/too long/));
  it("falls back", () => expect(errorMessage(new Error("x"), "fallback")).toBe("fallback"));
});

describe("fieldErrors", () => {
  it("maps validation details by field", () => {
    const err = { response: { data: { error: { details: [{ field: "title", message: "Required" }, { field: "", message: "ignored" }] } } } };
    expect(fieldErrors(err)).toEqual({ title: "Required" });
  });
  it("returns an empty object when there are none", () => expect(fieldErrors({})).toEqual({}));
});

describe("request pipeline", () => {
  afterEach(() => { tokenStore.clear(); });
  const call = (adapter, config = {}) => api.get("/x", { adapter, ...config });
  const ok = (config) => Promise.resolve({ data: {}, status: 200, statusText: "OK", headers: {}, config });
  const fail = (status, config, code) => {
    const err = new Error("fail"); err.config = config; err.isAxiosError = true;
    if (status) err.response = { status, data: { error: { code } }, config };
    return Promise.reject(err);
  };

  it("sends the stored token as a Bearer header", async () => {
    tokenStore.set("abc");
    let seen;
    await call((c) => { seen = c.headers.Authorization; return ok(c); });
    expect(seen).toBe("Bearer abc");
  });

  it("retries a GET after a transient failure, then succeeds", async () => {
    let n = 0;
    const res = await call((c) => (++n < 3 ? fail(503, c) : ok(c)));
    expect(res.status).toBe(200);
    expect(n).toBe(3); // 1 attempt + 2 retries
  }, 10000);

  it("does not retry a GET on a client error", async () => {
    let n = 0;
    await expect(call((c) => { n++; return fail(404, c); })).rejects.toBeTruthy();
    expect(n).toBe(1);
  });

  it("never retries a write", async () => {
    let n = 0;
    await expect(api.post("/x", {}, { adapter: (c) => { n++; return fail(503, c); } })).rejects.toBeTruthy();
    expect(n).toBe(1);
  });

  it("clears the token and signals when the session is rejected", async () => {
    tokenStore.set("stale");
    const handler = vi.fn();
    window.addEventListener("tm:unauthorized", handler);
    await expect(call((c) => fail(401, c, "TOKEN_EXPIRED"))).rejects.toBeTruthy();
    window.removeEventListener("tm:unauthorized", handler);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(tokenStore.get()).toBeNull();
  });
});
