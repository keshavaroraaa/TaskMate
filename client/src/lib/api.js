import axios from "axios";

const TOKEN_KEY = "tm-token";
export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* storage unavailable */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ } },
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 15000, // a hung request fails visibly instead of spinning forever
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const t = tokenStore.get();
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

const MAX_RETRIES = 2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Only retry what is safe to repeat: idempotent reads, and only for transient failures
// (no response at all, a timeout, or a gateway-style 502/503/504). Writes are never retried.
const isTransient = (err) => !err.response || [502, 503, 504].includes(err.response.status);

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const cfg = err.config;
    if (cfg && cfg.method === "get" && isTransient(err) && (cfg.__retries || 0) < MAX_RETRIES && !axios.isCancel(err)) {
      cfg.__retries = (cfg.__retries || 0) + 1;
      await sleep(400 * 2 ** (cfg.__retries - 1));
      return api(cfg);
    }
    const code = err.response?.data?.error?.code;
    const isAuthCall = cfg?.url?.startsWith("/auth/login") || cfg?.url?.startsWith("/auth/register");
    if (err.response?.status === 401 && !isAuthCall && ["TOKEN_EXPIRED", "TOKEN_REVOKED", "UNAUTHORIZED"].includes(code)) {
      tokenStore.clear();
      window.dispatchEvent(new CustomEvent("tm:unauthorized", { detail: { code } }));
    }
    return Promise.reject(err);
  }
);

/** Turns any thrown error into a message that is safe and useful to show to a person. */
export function errorMessage(err, fallback = "Something went wrong. Please try again.") {
  if (err?.response) return err.response.data?.error?.message || fallback;
  if (err?.code === "ECONNABORTED") return "The server took too long to respond. Please try again.";
  if (err?.request) return "Can't reach the server. Check your connection and try again.";
  return fallback;
}

/** Field-level errors from the API ({field, message}[]) as an object keyed by field. */
export function fieldErrors(err) {
  const details = err?.response?.data?.error?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details.filter((d) => d.field).map((d) => [d.field, d.message]));
}

const unwrap = (p) => p.then((r) => r.data);

export const authApi = {
  register: (body) => unwrap(api.post("/auth/register", body)),
  login: (body) => unwrap(api.post("/auth/login", body)),
  me: () => unwrap(api.get("/auth/me")),
};
export const userApi = {
  update: (body) => unwrap(api.patch("/users/me", body)),
  changePassword: (body) => unwrap(api.patch("/users/me/password", body)),
};
export const taskApi = {
  list: (params) => unwrap(api.get("/tasks", { params })),
  categories: () => unwrap(api.get("/tasks/categories")),
  create: (body) => unwrap(api.post("/tasks", body)),
  update: (id, body) => unwrap(api.patch(`/tasks/${id}`, body)),
  setStatus: (id, status) => unwrap(api.patch(`/tasks/${id}/status`, { status })),
  remove: (id) => api.delete(`/tasks/${id}`),
};
export const statsApi = {
  summary: (tz) => unwrap(api.get("/analytics/summary", { params: { tz } })),
  trends: (tz, days) => unwrap(api.get("/analytics/trends", { params: { tz, days } })),
  activity: (params) => unwrap(api.get("/activity", { params })),
};

export default api;
