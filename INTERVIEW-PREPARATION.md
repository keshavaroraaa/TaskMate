# TaskMate — Complete Engineering Documentation and Interview Handbook

> **How to use this document.** Every code block in sections 9 and elsewhere is extracted mechanically from the project's real files when this handbook is built, and every API example is real output captured from the running server. Nothing is paraphrased from memory. Where something is *not* implemented, the text says so, and section 17 separates "done" from "future".
>
> **Verification status, stated plainly.** Automated tests actually run during the build: **69 backend tests** (against a real MongoDB 8.3 server) and **77 frontend tests**, all passing; **38 browser checks** in headless Firefox against the production build; **axe-core accessibility audits** (WCAG 2.0/2.1 A and AA) of the landing page, sign-in, all seven app screens and the task dialog in light and dark theme with 0 violations; `npm audit` showing 0 vulnerabilities in production dependencies. **Not verified:** deployment to Vercel and MongoDB Atlas (no accounts were available), cold-start times on Vercel, behaviour under real load, real-device mobile testing (the narrowest browser test ran at ~500 px width), screen-reader testing, and animation frame rate on GPU-accelerated devices (frame timing was only measured on a CPU-only renderer; see section 4.16).

---

## Table of contents

1. Project overview
2. Complete architecture
3. Folder structure, file by file
4. Frontend deep dive
5. Backend deep dive
6. Authentication and security
7. MongoDB and database design
8. Every API endpoint
9. Important code explanations
10. Performance and scalability
11. Testing
12. Deployment and DevOps
13. Technical trade-offs
14. Interview questions and answers (140+)
15. Explaining the project in interviews
16. Honest resume description
17. Future improvements

---

# 1. Project overview

**What is TaskMate?** A personal task-management web app. A user registers, signs in, and manages tasks with a title, description, status (To Do / In Progress / Completed), priority (Low / Medium / High / Urgent), category, tags and an optional due date. They see the work as a list, a Kanban board and a calendar, and get a dashboard and analytics computed from their own data.

**What problem does it solve?** It gives one person a single, fast place to see *what is due today, what is overdue, and how much they actually finish*, without the weight of a team project tool.

**Why was it built?** As a portfolio-grade, end-to-end full-stack project: real authentication, a real database, real authorization, and no fake data, so it can be demonstrated and defended in an SDE interview.

**Who are its users?** Individuals managing personal or work to-dos. There is deliberately no team/sharing model (see Future improvements).

**Main features (all implemented and exercised by tests):**

- Registration, login, logout, persistent sessions (JWT), protected routes, change password (revokes other sessions)
- Task CRUD, complete/reopen, priorities, due dates, categories, tags
- Search by title; filter by status, priority, category and deadline; sort by created date, due date, priority; pagination
- Kanban board with drag-and-drop **persisted to MongoDB**, plus a keyboard/touch-friendly "Move to…" menu
- Calendar with month and week views, per-day task panel, "add task on this date"
- Dashboard (greeting, counts, today, upcoming, recent activity) and analytics (completion rate, productivity trend, distribution by status and priority), all aggregated from real records
- Settings: profile, theme (light/dark/system, saved to the account), password, sign-out
- Light and dark themes (cross-fading on switch), responsive layout, accessible names/focus handling
- A public landing page with a CSS-3D product showcase (pointer tilt, scroll-driven product story), a paginated Activity history page, a collapsible macOS-style sidebar, animated lists, dialogs and numbers, and skeleton loading states (all motion honours `prefers-reduced-motion`)

**What makes it technically interesting?**

1. **Authorization by construction.** Every task query is scoped by `user: req.user._id`, and that id comes only from the verified JWT. Other people's tasks are indistinguishable from nonexistent ones (404, not 403).
2. **Real session revocation with stateless JWTs** using a per-user `tokenVersion` claim (this fixed a real bug a test found — see Q&A).
3. **Date handling done right:** due dates are calendar dates (`YYYY-MM-DD`), not instants, so they never shift across time zones; "today" is computed in the *user's* IANA time zone.
4. **One-round-trip analytics** with `$facet`, with index-friendly leading `$match` stages.
5. **Serverless-friendly Express:** cached Mongoose connection, health endpoint that doesn't depend on the database, stateless app.
6. **Optimistic UI with rollback** on the Kanban board, and retry-with-backoff only for safe (idempotent GET) requests.

---

# 2. Complete architecture

## 2.1 System context

```mermaid
flowchart LR
  U[User's browser] -->|HTTPS, static files| FE[Vercel static hosting<br/>React SPA bundle]
  U -->|HTTPS JSON /api/*<br/>Authorization: Bearer JWT| API[Vercel serverless function<br/>Express app]
  API -->|Mongoose, pooled TLS connection| DB[(MongoDB Atlas M0)]
```

In local development the Vite dev server serves the SPA and **proxies** `/api` to `localhost:5000`, so the browser sees a single origin and CORS is not involved.

## 2.2 Backend layers

```mermaid
flowchart TD
  R[routes/index.js<br/>URL + method + middleware order] --> M1[middleware: rate limit, protect, validate]
  M1 --> C[controllers<br/>HTTP in/out only]
  C --> S[services<br/>business rules, queries]
  S --> MO[models<br/>Mongoose schemas, indexes]
  MO --> DB[(MongoDB)]
  C -.errors.-> EH[middleware/errorHandler.js<br/>one place that shapes error responses]
```

This is "MVC-inspired": models (data), controllers (HTTP adapters), and — instead of views — JSON responses. **Services** hold logic that is more than HTTP plumbing (ownership scoping, status transitions, activity logging, aggregations) so it can be unit-tested and reused without Express.

## 2.3 Request–response lifecycle (e.g. `PATCH /api/tasks/:id/status`)

```mermaid
sequenceDiagram
  participant B as Browser (axios)
  participant A as Express app
  participant MW as Middleware chain
  participant SV as taskService
  participant DB as MongoDB
  B->>A: PATCH /api/tasks/abc/status {status:"completed"} + Bearer token
  A->>A: helmet, cors (origin allow-list), json parser (50kb)
  A->>A: dbReady (reuse cached connection)
  A->>MW: apiLimiter
  MW->>MW: protect: verify JWT, load user, check tokenVersion
  MW->>MW: validateIdParam, validate(setStatus) with Zod (.strict)
  MW->>SV: controller.setStatus(req.user._id, id, status)
  SV->>DB: findOne({_id:id, user:userId})
  alt not found or not yours
    SV-->>B: 404 NOT_FOUND (via errorHandler)
  else found
    SV->>DB: save() (validators, priorityRank hook)
    SV->>DB: Activity.create (best effort)
    SV-->>B: 200 {success:true, data:task}
  end
```

## 2.4 Authentication flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant API as API
  B->>API: POST /auth/login {email,password}
  API->>API: find user, bcrypt.compare (dummy hash if unknown email)
  API-->>B: 200 {user, token (HS256, sub, v, iat, exp)}
  B->>B: localStorage["tm-token"] = token
  loop every request
    B->>API: Authorization: Bearer token
    API->>API: verify signature+exp, load user, compare v with user.tokenVersion
  end
  Note over B,API: password change bumps tokenVersion → all older tokens get 401 TOKEN_REVOKED
  API-->>B: 401 TOKEN_EXPIRED / TOKEN_REVOKED
  B->>B: axios interceptor clears token, fires "tm:unauthorized" → AuthContext → /login
```

## 2.5 Frontend architecture

```mermaid
flowchart TD
  main[main.jsx<br/>BrowserRouter · ThemeProvider · ToastProvider · AuthProvider · MotionRoot] --> App[App.jsx routes]
  App --> H["/ Home: visitor → Landing (lazy) · signed-in → redirect /dashboard"]
  App --> G[GuestRoute: /login /register<br/>AuthShell + lazy AuthPreview]
  App --> P[ProtectedRoute] --> TE[TaskEditorProvider<br/>one task form + refresh version] --> L[Layout: macOS window, sidebar, toolbar, page transition] --> Pages
  Pages[Dashboard · Tasks · Board · Calendar · Analytics lazy · Activity · Settings] --> HK[useAsync · useTaskActions · AnimatePresence lists]
  HK --> API[lib/api.js axios instance<br/>token, timeout, retry, 401 event]
  H --> PV[components/preview: real TaskRow, Logo, PriorityMark<br/>+ labelled sample data]
```

State is deliberately simple: **server state is fetched per page** with a small `useAsync` hook; **global client state** is limited to auth, theme, toasts, and the "task editor + refresh counter". There is no Redux/React Query; see trade-offs.

---

# 3. Folder structure, file by file

```
taskmate/
├─ client/   (React SPA)
├─ server/   (Express API)
├─ qa/       (optional browser/accessibility scripts)
├─ START-HERE.md · INTERVIEW-PREPARATION.md · README.md
└─ package.json (convenience scripts only)
```

## 3.1 `server/`

| File | Responsibility / why it exists | Imports | Imported by |
|---|---|---|---|
| `src/server.js` | Process entry point for long-running hosting: connect DB, `listen`, graceful shutdown on SIGINT/SIGTERM | `config/env`, `app`, `config/db` | `npm start` / `npm run dev` |
| `src/app.js` | Builds the Express app (security middleware, CORS, parsers, health route, `/api` router, 404 and error handlers). Exports the app without listening, so tests and serverless can use it | `express`, `mongoose`, `helmet`, `cors`, `morgan`, `config/env`, `middleware/dbReady`, `routes`, `middleware/errorHandler` | `server.js`, `api/index.js`, `tests/helpers.js` |
| `api/index.js` | Vercel serverless entry: exports the Express app as the request handler | `src/app` | Vercel runtime |
| `vercel.json` | Rewrites every path to the single function | — | Vercel |
| `src/config/env.js` | Reads environment variables once, applies defaults, **fails fast** if secrets are missing or `JWT_SECRET` is short in production | `dotenv` | almost everything |
| `src/config/db.js` | Cached Mongoose connection (pool size 10, 5 s server selection timeout) | `mongoose`, `env` | `server.js`, `dbReady`, tests, seed |
| `src/models/User.js` | User schema: hashed password (`select:false`), preferences, `tokenVersion`; bcrypt helpers | `mongoose`, `bcryptjs` | auth/user controllers, `auth` middleware |
| `src/models/Task.js` | Task schema, enums, `priorityRank`, six compound indexes, JSON shaping (`dueDate` → `YYYY-MM-DD`) | `mongoose`, `utils/dates` | `taskService`, `analyticsService` |
| `src/models/Activity.js` | Activity log schema with `{user, createdAt}` index | `mongoose` | `activityService` |
| `src/routes/index.js` | The whole URL map and the order of middleware per route; rate limiters | `express`, `express-rate-limit`, `config/env`, `middleware/auth`, `middleware/validate`, `validators/schemas`, controllers | `app.js` |
| `src/controllers/authController.js` | register / login / me | `bcryptjs`, `User`, `ApiError`, `asyncHandler`, `utils/token` | routes |
| `src/controllers/userController.js` | update profile/theme, change password | `User`, `ApiError`, `utils/token` | routes |
| `src/controllers/taskController.js` | Thin HTTP adapter over `taskService`; always passes `req.user._id` | `taskService` | routes |
| `src/controllers/analyticsController.js` | summary, trends, activity endpoints | `analyticsService`, `activityService` | routes |
| `src/services/taskService.js` | All task rules: filter building, sorting, ownership-scoped reads/writes, status transitions, activity logging | `Task`, `ApiError`, `activityService`, `utils/dates` | `taskController` |
| `src/services/analyticsService.js` | `$facet` summary and per-day trend aggregation | `Task`, `utils/dates` | `analyticsController` |
| `src/services/activityService.js` | Best-effort activity logging and "recent" query | `Activity` | `taskService`, `analyticsController` |
| `src/middleware/auth.js` | `protect`: verify JWT, load user, check `tokenVersion` | `User`, `ApiError`, `asyncHandler`, `utils/token` | routes |
| `src/middleware/validate.js` | `validate(schema, source)` with Zod; `validateIdParam` (404 for malformed ObjectIds) | `validators/schemas` | routes |
| `src/middleware/errorHandler.js` | `notFound` and the central `errorHandler` that maps every error type to a safe JSON response | `zod`, `mongoose`, `config/env` | `app.js` |
| `src/middleware/dbReady.js` | Ensures the cached DB connection exists before `/api` routes run | `config/db` | `app.js` |
| `src/validators/schemas.js` | Every input schema (Zod): register, login, task create/update/status, list query, profile, password, analytics | `zod`, `utils/dates` | `validate`, routes |
| `src/utils/ApiError.js` | Operational error class with status, code, details | — | middleware, controllers, services |
| `src/utils/asyncHandler.js` | Forwards rejected promises from async handlers to `next` | — | controllers, `auth` |
| `src/utils/token.js` | Sign/verify JWT (HS256 pinned) | `jsonwebtoken`, `env` | `auth`, controllers |
| `src/utils/dates.js` | Date-only parse/format, time-zone-aware "today" | — (uses `Intl`) | models, services, schemas |
| `scripts/seed.js` | Resets and fills the demo account (refuses in production unless overridden) | models, `env`, `db`, `dates` | `npm run seed` |
| `tests/*.test.js`, `tests/helpers.js`, `tests/env.js`, `vitest.config.js` | Test suites, shared helpers, test env, runner config | `supertest`, `vitest`, `app` | `npm test` |
| `.env.example` | Documented variables, no secrets | — | developers |

## 3.2 `client/`

| File | Responsibility | Notable imports | Imported by |
|---|---|---|---|
| `index.html` | Shell; inline script applies saved theme before first paint (no flash) | — | Vite |
| `vite.config.js` | React + Tailwind plugins, dev proxy to the API, chunk splitting (charts separate), test config | `vite`, plugins | Vite/Vitest |
| `vercel.json` | SPA rewrite to `index.html` | — | Vercel |
| `src/main.jsx` | Mounts providers: Router → Theme → Toast → Auth → Motion → App | contexts, `MotionRoot`, `App` | `index.html` |
| `src/App.jsx` | Route table; `/` is the landing page for visitors and redirects signed-in users to `/dashboard`; lazy-loads Landing and Analytics | pages, route guards | `main.jsx` |
| `src/index.css` | Design tokens as CSS variables (light/dark, elevation shadows), Tailwind theme mapping, keyframes (completion, shimmer, float), 3D helpers, theme cross-fade, reduced-motion rules | `tailwindcss`, font | `main.jsx` |
| `src/lib/api.js` | Axios instance + interceptors, API wrappers, `errorMessage`, `fieldErrors`, token store | `axios` | contexts, pages, hooks |
| `src/lib/format.js` | Status/priority metadata, local-date helpers, relative dates, greeting | — | pages, components |
| `src/lib/validation.js` | Client-side validators mirroring server rules | — | forms |
| `src/context/AuthContext.jsx` | User, session status (`loading/authed/anon/error`), login/register/logout, bootstrap `/auth/me` | `lib/api` | everywhere |
| `src/context/ThemeContext.jsx` | Light/dark/system preference → `<html data-theme>` | — | `Layout`, Settings |
| `src/context/ToastContext.jsx` | Toast notifications (`aria-live`) | `lucide-react` | everywhere |
| `src/context/TaskEditorContext.jsx` | One shared task modal + a `version` counter that triggers refetches | `TaskModal` | `App`, pages |
| `src/hooks/useAsync.js` | Fetch-on-deps with stale-response protection, `reload`, `setData`; `useDebounced` | React | pages |
| `src/hooks/useTaskActions.jsx` | Complete/reopen and delete-with-confirmation shared by list screens | `lib/api`, contexts | Dashboard, Tasks, Calendar |
| `src/components/ui.jsx` | Design-system primitives: Button, Field/Input/Select, Modal (focus trap), ConfirmDialog, Menu, Segmented, EmptyState, ErrorBlock, LoadingBlock, PriorityMark… | `lucide-react`, `lib/format` | all UI |
| `src/components/TaskRow.jsx`, `TaskCheck.jsx` | Task list row; animated completion checkbox | `ui` | pages |
| `src/components/TaskModal.jsx` | Create/edit form, tag input, validation, server error mapping | `ui`, `lib/api`, `lib/validation` | `TaskEditorContext` |
| `src/components/Layout.jsx` | Sidebar (desktop) / drawer (mobile), nav, account chip, theme sync | `react-router-dom`, contexts | `App` |
| `src/components/ProtectedRoute.jsx` | `ProtectedRoute` and `GuestRoute` guards | contexts | `App` |
| `src/components/AuthShell.jsx`, `PasswordInput.jsx`, `PageHeader.jsx` | Small shared layout pieces | `ui` | pages |
| `src/pages/*.jsx` | One file per screen: Landing, Login, Register, Dashboard, Tasks, Board, Calendar, Analytics, Activity, Settings | components, hooks, `lib` | `App` |
| `src/pages/Landing.jsx` | Public 3D landing page: hero stage with pointer tilt, scroll-lit statement, sticky scroll-driven product story, engineering notes; rich vs light tiers | `motion/react`, preview components, `useMedia` | `App` (lazy) |
| `src/pages/Activity.jsx` | Paginated activity history grouped by day (`groupByDay`, `dayLabel`) | `lib/api`, `Skeleton` | `App` |
| `src/components/preview/*` | The landing/sign-in product visuals built from the real `TaskRow`, `Logo`, `PriorityMark`; `data.js` holds clearly-labelled sample data; `FitBox` scales a fixed-size design to its container without layout shift | real components | Landing, `AuthShell` |
| `src/components/MotionRoot.jsx`, `src/lib/motion.js`, `src/lib/motionFeatures.js` | Lazy animation engine (`LazyMotion`), global reduced-motion config, shared springs/easings | `motion/react` | `main.jsx`, components |
| `src/components/AnimatedNumber.jsx`, `Skeleton.jsx` | Count-up numbers (instant when motion is reduced); shimmer placeholders that match real layouts | `motion/react` | Dashboard, Analytics, lists |
| `src/hooks/useMedia.js` | `useSyncExternalStore` wrapper for CSS media queries (chooses the rich or light landing tier) | React | Landing |
| `src/test/*` | Vitest + Testing Library suites and setup | — | `npm test` |



---

# 4. Frontend deep dive

**Stack:** React 19, Vite 8 (Rolldown bundler), Tailwind CSS 4, React Router 7, Axios, Recharts 3, **Motion** (`motion/react`, the MIT-licensed successor to Framer Motion) for animation, Lucide icons, Geist variable font (bundled via Fontsource: no third-party font request). No Three.js or WebGL: the 3D is plain CSS (section 4.13).

## 4.1 Component architecture

- **Pages** (`src/pages`) own a screen's data fetching and layout.
- **Components** (`src/components`) are reusable: `ui.jsx` is a small in-house design system (buttons, fields, modal, menu, empty/error/loading states). I wrote primitives rather than adding a component library so the visual identity is deliberate and the bundle small.
- **Hooks** (`src/hooks`) hold behaviour shared by pages (`useAsync`, `useDebounced`, `useTaskActions`).
- **Contexts** (`src/context`) hold the only global client state: auth, theme, toasts, task editor.

## 4.2 State management

There is no Redux or React Query. Reasons: the app has a handful of screens, server state is page-scoped, and the only cross-page need is "a task changed, refresh what's visible". That is solved with **one counter**: `TaskEditorContext` exposes `version`; every task-dependent page lists `version` in its `useAsync` dependencies; any successful create/edit/complete/delete calls `bump()`. Trade-off: after a change a page refetches rather than patching a cache; simple and always correct, at the cost of an extra request (and no cross-page cache). The Kanban board is the exception: it updates local state optimistically.

## 4.3 Hooks used (and why)

- `useState`, `useEffect`, `useRef`, `useCallback`, `useMemo` for local state, subscriptions, stable callbacks, derived data.
- `useContext` through small `useAuth()/useTheme()/useToast()/useTaskEditor()` wrappers.
- `useAsync(fn, deps)`: keeps `{data, error, loading}`; a **run counter ref** discards results of superseded requests, so a slow earlier response can never overwrite a newer one (the classic "stale search results" bug). It exposes `reload` (used by Retry buttons) and `setData` (used by optimistic updates).
- `useDebounced(value, ms)`: the search box updates instantly, but the URL and the API request update 300 ms after typing stops.
- `useSearchParams` (Router): **filters live in the URL**, so a filtered list is shareable and the dashboard can link to `/tasks?due=overdue`.
- `useId` (Modal) for `aria-labelledby`.

## 4.4 Routing and protected routes

`App.jsx` defines `/` as a `Home` gate (visitors see the lazy-loaded landing page; signed-in users are redirected to `/dashboard`), `/login` and `/register` under `GuestRoute`, and every app screen (`/dashboard`, `/tasks`, `/board`, `/calendar`, `/analytics`, `/activity`, `/settings`) under `ProtectedRoute` → `TaskEditorProvider` → `Layout`. `ProtectedRoute` renders by auth status: `loading` (checking a saved token) shows a spinner; `error` (server unreachable at startup) shows a **Retry** — it deliberately does **not** discard the token, since the problem may be the network; `anon` redirects to `/login` and remembers where you were (`state.from`); `GuestRoute` sends signed-in users back to that remembered page (a browser E2E test found this was initially broken: users always landed on `/`).

## 4.5 API integration

`lib/api.js` creates one Axios instance:

*`client/src/lib/api.js`*
```js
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
```

Key behaviours: base URL from `VITE_API_URL` (production) or `/api` (dev proxy); **15 s timeout**; token attached by an interceptor; **retry only idempotent GETs, only for transient failures** (no response / 502 / 503 / 504), at most 2 retries with exponential backoff (400 ms, 800 ms); a 401 with `TOKEN_EXPIRED`, `TOKEN_REVOKED` or `UNAUTHORIZED` clears the token and fires a `tm:unauthorized` window event that `AuthContext` listens to (decoupling the HTTP layer from React).

## 4.6 Forms, validation, errors, loading

- Controlled inputs; `noValidate` on forms so *our* messages show, not the browser's.
- **Two-layer validation:** `lib/validation.js` gives instant feedback and mirrors server rules; the server stays the authority, and its field errors (`details: [{field, message}]`) are mapped back to inputs via `fieldErrors(err)`.
- Errors are translated by `errorMessage(err)` into safe, human text (server message, "can't reach the server", "timed out").
- Loading: spinners, disabled buttons while submitting, `aria-busy` lists. `LoadingBlock` adds an honest note after **4 seconds** that the server may be starting up.
- Empty states differ for "no data yet" and "no results for these filters" (with a Clear filters action).

## 4.7 Drag-and-drop (Kanban)

Native HTML5 drag-and-drop (no library): cards are `draggable`; columns handle `dragover` (highlight) and `drop`. On drop, `move(task, status)` runs an **optimistic update with rollback**:

*`client/src/pages/Board.jsx`*
```jsx
/** Optimistic move: the card jumps immediately, and snaps back with an error if the server rejects it. */
async function move(task, status) {
  if (task.status === status) return;
  const previous = list.data;
  const patch = (t) => (t.id === task.id ? { ...t, status, completedAt: status === "completed" ? new Date().toISOString() : null } : t);
  list.setData((d) => ({ ...d, data: d.data.map(patch) }));
  setMovingId(task.id);
  try {
    const { data: saved } = await taskApi.setStatus(task.id, status);
    list.setData((d) => ({ ...d, data: d.data.map((t) => (t.id === saved.id ? saved : t)) }));
  } catch (err) {
    list.setData(previous);
    toast.error(`${errorMessage(err, "Couldn't move the task.")} It was returned to ${statusLabel(task.status)}.`);
  } finally { setMovingId(null); }
}
```

The server is the source of truth: the response replaces the optimistic copy (so `completedAt` is the server's). Because native DnD is poor on touch devices and invisible to keyboards, each card also has a **"Move to…" menu** that calls the same function. **Redesign note.** The draggable element stays a plain `<li>` using native events; Motion's own drag props use the same names (`onDragStart`…) with different meanings, so the card *face* is an inner motion element with a shared `layoutId`. When a card's status changes (optimistically, or on rollback) its `layoutId` makes it glide between columns. Limitations: there is no ordering *within* a column (cards sort by priority); the board loads at most 200 tasks and says so.

## 4.8 Calendar

Custom-built, no library. A month is rendered as whole weeks starting Monday (28–42 cells); week view is 7 cells. The visible range `[first, last]` date is sent as `dueFrom`/`dueTo` to `GET /tasks`, results are grouped by `dueDate` into a map, and the selected day's tasks appear beside the grid. Dates are handled as `YYYY-MM-DD` strings and parsed at local noon to avoid DST edge cases.

## 4.9 Charts and analytics

Recharts renders the productivity trend (created vs completed per day, with 7/14/30-day ranges). Status and priority distributions are plain CSS bars with text values — more accessible and lighter than a pie chart. The page is `React.lazy` loaded so the ~436 kB charts code isn't downloaded until someone opens Analytics. (A manual `charts` chunk rule in the original Vite config actually made the entry bundle import from that chunk, so browsers preloaded all of it on every page; the rule was removed and the chunk is now truly lazy. See 4.16.)

## 4.10 Theme management

Colours are **CSS variables** (`--bg`, `--surface`, `--ink`, `--accent`, …) defined for `:root` and `[data-theme="dark"]`, mapped into Tailwind's theme, so components use semantic classes (`bg-surface`, `text-ink-2`) and dark mode is a token swap. Switching adds a short-lived `theme-anim` class on `<html>` that cross-fades colours for ~0.3 s instead of snapping. `ThemeContext` stores the preference (light/dark/system) in `localStorage`, resolves `system` via `matchMedia`, and writes `data-theme` on `<html>`. An inline script in `index.html` applies it before first paint. On sign-in the account's saved theme wins (so it follows you across devices), and changing it in Settings saves to the account.

## 4.11 Responsive design and accessibility

Tailwind breakpoints: a fixed sidebar from `lg`, a top bar + slide-in drawer below. Calendar shows task dots instead of chips on small screens. Accessibility work: semantic landmarks, `role="checkbox"` on the completion toggle, a modal with focus trap + Escape + focus restore, `aria-live` toasts, visible focus rings, `prefers-reduced-motion` respected, and text colours tuned to pass WCAG AA contrast (an axe audit initially failed on muted text at 3.68:1 and on accessible-name mismatches; both were fixed and re-audited).


## 4.12 Design system (tokens, depth, type)

The redesign keeps one accent (verdigris, matching the logo) on a near-monochrome neutral scale and expresses hierarchy with **elevation** rather than decoration. Surfaces step up: *canvas* (`--bg`) → *window* (`--surface`, raised with `--shadow-2`) → *floating* things (`--shadow-3`: popovers, dialogs, the landing page's floating cards). Shadows are built like real ones: a 1 px hairline ring, a tight contact shadow and one soft ambient shadow, with larger blur and lower opacity for higher elevation; in dark mode surfaces also get a faint inset top edge so raised panels read as raised. Everything is a CSS variable mapped into Tailwind (`bg-surface`, `shadow-s2`, `text-ink-2`), so light/dark is a token swap. Typography is Geist with tight negative tracking at display sizes (`.display`), tabular figures for numbers, and a deliberately small set of sizes.

## 4.13 CSS 3D transforms and perspective (how the landing page works)

No WebGL is involved. The browser can already place elements in 3D space; you need three ideas:

1. **`perspective`** on a *parent* defines how far the viewer is from the scene (in px). Smaller = more dramatic foreshortening. Things nearer the viewer render larger; `perspective-origin` is the vanishing point.
2. **`transform-style: preserve-3d`** on an element makes its children live in the *same* 3D space instead of being flattened onto the element's plane. Without it, `translateZ` on children has no visible depth effect.
3. **Transform functions** place and orient each layer: `rotateX/rotateY` tilt it, `translateZ` moves it toward or away from the viewer. The depth difference between layers is what produces parallax when the whole scene rotates.

*`client/src/index.css`*
```css
/* 3D stage helpers (landing page). perspective lives on the parent; children opt in to preserve-3d. */
.stage-3d { perspective: 1900px; perspective-origin: 50% 35%; }
.preserve-3d { transform-style: preserve-3d; }
```

The hero composition is: a `.stage-3d` parent (perspective 1900 px) → an inner `preserve-3d` group that tilts with the pointer → four layers at different depths (the product window at z = 0, the floating Kanban cards at z = 90, the completion card at z = 130, the toast at z = 150). Because each layer is at a different depth, when the group rotates they separate and move at different apparent speeds, which is parallax. The tilt is driven by spring-smoothed pointer position:

*`client/src/pages/Landing.jsx`*
```jsx
const px = useMotionValue(0), py = useMotionValue(0);
const sx = useSpring(px, { stiffness: 90, damping: 18, mass: 0.6 });
const sy = useSpring(py, { stiffness: 90, damping: 18, mass: 0.6 });
const rotY = useTransform(sx, [-0.5, 0.5], [-9, 5]);
const rotX = useTransform(sy, [-0.5, 0.5], [17, 7]);
const aX = useTransform(sx, [-0.5, 0.5], [-16, 16]), aY = useTransform(sy, [-0.5, 0.5], [-10, 10]);
const bX = useTransform(sx, [-0.5, 0.5], [26, -26]), bY = useTransform(sy, [-0.5, 0.5], [16, -16]);
```

**Pitfalls worth knowing for interviews.** (a) Any ancestor with `overflow: hidden`, `opacity < 1`, `filter`, or `clip-path` *flattens* its children (forces `transform-style: flat`), silently killing the 3D; that's why the page uses `overflow-x: clip` (which doesn't create a scroll container, so `position: sticky` keeps working) and keeps `overflow: hidden` only on the leaf window frames. (b) 3D layers with huge blurred shadows are expensive to rasterize; section 4.16 shows how much. (c) `will-change: transform` promotes a layer to the compositor but costs memory, so it is applied to only two groups. (d) The decorative stage is `aria-hidden` **and** `inert`: `aria-hidden` alone leaves its fake task rows keyboard-focusable (an axe audit caught exactly this on the first pass).

`FitBox` solves a related problem: the product windows are authored at a fixed 820×540 design size and scaled with `transform: scale()` to the container width, with the scaled height reserved up front so nothing below shifts:

*`client/src/components/preview/FitBox.jsx`*
```jsx
export default function FitBox({ width, height, children, className = "" }) {
  const ref = useRef(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    const fit = () => setScale(Math.min(1, el.clientWidth / width));
    fit();
    if (typeof ResizeObserver === "undefined") return undefined; // very old browsers / jsdom: keep the first measurement
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div ref={ref} className={className} style={{ height: height * scale }}>
      <div style={{ width, height, transform: `scale(${scale})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}
```

## 4.14 Animation implementation

**Library.** Motion (`motion/react`) is used where CSS can't do the job: exit animations (React unmounts instantly), layout animations (a card moving between columns), springs, and scroll-linked values. `MotionRoot` wraps the app once:

*`client/src/components/MotionRoot.jsx`*
```jsx
const loadFeatures = () => import("../lib/motionFeatures").then((m) => m.default);

export default function MotionRoot({ children }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures}>{children}</LazyMotion>
    </MotionConfig>
  );
}
```

`LazyMotion` loads the heavier feature bundle (65 kB, ~21 kB gzip) *after* first paint, and `MotionConfig reducedMotion="user"` makes transform/layout animation honour the operating system's reduced-motion setting everywhere.

**Patterns used, and why:**

| Where | Technique |
|---|---|
| Task rows | `m.li` with `layout="position"` plus `initial`/`exit`; the parent list is wrapped in `AnimatePresence mode="popLayout"` so deleted rows slide out and neighbours glide into the gap |
| Dialogs, toasts | `AnimatePresence` at the owner (`TaskEditorContext`, `useTaskActions`, `ToastContext`) so the exit animation can play before unmount; spring on the way in, a quick tween out |
| Sidebar active pill, Segmented controls | One `m.span` with a shared `layoutId`; Motion animates it between positions (a shared-layout transition) |
| Kanban cards | Shared `layoutId` on the inner card face; native HTML5 DnD stays on the outer `<li>` |
| Dashboard/analytics numbers | `AnimatedNumber`: counts from the previous value; shows the final value instantly if motion is reduced |
| Page changes | A keyed `m.div` fades/slides content in (no exit animation, so navigation never feels delayed) |
| Buttons | Pure CSS (`active:scale-[0.97]`): zero JavaScript for press feedback |
| Theme switch | CSS colour transitions enabled for ~0.3 s via a temporary class |
| Loading | Shimmer skeletons shaped like the real rows/cards (no spinner-then-jump) |
| Completion tick | CSS: stroke-dashoffset draw plus a springy `check-pop` keyframe |

**Springs vs durations.** Anything the user directly manipulates uses a spring (`stiffness 420, damping 34`): springs keep velocity when interrupted, so they never feel canned. Fades use short eased tweens.

*`client/src/components/TaskRow.jsx`*
```jsx
<m.li ref={ref} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -18, transition: { duration: 0.16 } }} transition={spring}
  className="group -mx-2 flex items-start gap-3 rounded-lg border-b border-line/70 px-2 py-3 transition-colors last:border-b-0 hover:bg-sunken/55">
```

## 4.15 Landing page architecture

`Landing.jsx` chooses one of **two tiers once**, from media queries, so the expensive path never runs where it isn't wanted:

- **Rich** (viewport ≥ 1024 px and motion allowed): pointer tilt (only on fine-pointer devices), a sticky, scroll-driven product story, and the scroll-lit statement.
- **Light** (phones, tablets, `prefers-reduced-motion`): the same content as stacked sections with a simple fade-in, a static slight tilt, no scroll maths and no sticky stage.

The **product story** is a 360vh-tall section containing a `position: sticky; height: 100dvh` stage. `useScroll({target})` yields progress 0 to 1 through that section, and `useTransform` maps it to transforms: the window rotates up from a 24° tilt and scales from 0.84 to 1 during the first 16 % of the scroll, then holds flat while three chapters cross-fade (and, in the Board chapter, one card travels from To Do to Completed as a direct function of scroll progress):

*`client/src/pages/Landing.jsx`*
```jsx
const rotateX = useTransform(p, [0, 0.16], [24, 0]);
const rotateY = useTransform(p, [0, 0.16], [-10, 0]); // flat after the entry, so the rest of the story avoids 3D resampling
const scale = useTransform(p, [0, 0.16], [0.84, 1]);
const y = useTransform(p, [0, 0.16], [70, 0]);
const o = [useTransform(p, [0, 0.3, 0.36], [1, 1, 0]), useTransform(p, [0.3, 0.36, 0.62, 0.68], [0, 1, 1, 0]), useTransform(p, [0.62, 0.68, 1], [0, 1, 1])];
const ty = [useTransform(p, [0, 0.3, 0.36], [0, 0, -24]), useTransform(p, [0.3, 0.36, 0.62, 0.68], [24, 0, 0, -24]), useTransform(p, [0.62, 0.68, 1], [24, 0, 0])];
// A screen that is fully faded out is also set to visibility:hidden, so the browser skips painting it
// (previously all three 820x540 windows were repainted on every scroll frame).
const vis = o.map((v) => useTransform(v, (x) => (x < 0.01 ? "hidden" : "visible"))); // eslint-disable-line react-hooks/rules-of-hooks
const travel = useTransform(p, [0.36, 0.62], [0, 1], { clamp: true });
```

**Scroll-lit statement.** Each word is a dim copy with a lit copy fading in over it, so the sentence reads once to screen readers (the lit copy is `aria-hidden`) and the *resting* colour (`--muted`) already passes AA contrast; animating the text's own opacity down to a dim value would fail contrast audits at rest.

**The product visuals are the real components.** `components/preview/screens.jsx` composes the real `TaskRow`, `PriorityMark` and `Logo`, plus a window frame with the app's sidebar proportions, so the showcase *is* the interface. Because a visitor has no account, the tasks shown are sample data from `preview/data.js`, and the page says so ("Sample data shown"). The app itself never uses sample data.

## 4.16 Performance: what was done and what was measured

**Bundle (gzip, from the production build).**

| Chunk | Size | When it loads |
|---|---|---|
| `index` (app + router + shared UI) | 71.9 kB | always |
| `react` vendor | 82.0 kB | always |
| Motion core (`SwitchLayoutGroupContext`) | 12.4 kB | always |
| CSS | 9.8 kB | always |
| `motionFeatures` | 21.0 kB | right after first paint (async) |
| `Landing` + `screens` + resize helper | ~13.3 kB | only for visitors on `/` and the auth pages' backdrop |
| `Analytics` (includes Recharts) | 123.4 kB | only when `/analytics` is opened |

Before the redesign the app's `index` chunk was 44.1 kB gzip (130.8 kB raw); it is now 71.9 kB (208.4 kB raw), the cost of the new screens, route logic and Motion's hooks. In the redesigned build, `index.html` preloaded the 436 kB charts code because the manual `charts` chunk rule made the entry import helpers from it; removing that rule fixed it, so the critical path is now about 167 kB gzip of JavaScript. (The same rule existed in the original build; I inspected `index.html` only in the redesigned build.) Network: the landing page makes 10 requests, none to an external host.

**Rendering techniques:** lazy-loaded landing and charts; `LazyMotion`; layers promoted only where animated; `visibility: hidden` on fully faded-out story screens (so they aren't painted); idle "float" animations pause while scrolling (`html[data-scrolling]`); shadows reduced to two layers; no `backdrop-filter` on the scrolling landing nav; hero scroll-link reduced to a vertical parallax; the story window stays flat after its entry; skeletons and `FitBox` reserve space (a before/after position check showed no shift in the section anchors between 0.7 s and 4 s after load); transforms and opacity only (no layout-property animation); idle decorative animation off under reduced motion.

**Measured frame times (honest version).** I measured `requestAnimationFrame` intervals while scripting a continuous scroll in **headless Firefox on a CPU-only renderer**. A plain page scrolled at p95 = 17 ms there (the floor). Landing page, median / 95th percentile in ms:

| Region | Before optimisation | After |
|---|---|---|
| Hero + statement | 82.8 / 215.9 | 33.2 / 50.6 |
| Sticky product story | 66.9 / 116.4 | 17.0 / 67.5 (entry animation causes the p95) |
| Engineering + footer | 16.7 / 17.3 | 16.6 / 17.4 |

So in this environment the story holds 60 fps after its entry, while the 3D hero still runs near 30 fps median. A software renderer has no GPU compositing, so this is pessimistic for real laptops, but **I could not measure real integrated-GPU hardware, so I cannot claim 60 fps there**. If the hero proved heavy on a real low-end machine, the next steps would be dropping `preserve-3d` for pre-rendered layers or lowering layer count.

## 4.17 Reduced motion, mobile and accessibility of the new UI

With `prefers-reduced-motion` (verified with Firefox's `ui.prefersReducedMotion` preference): the landing page uses the light tier (no sticky stage, shorter page: 1,924 px section vs 2,930 px), headline transforms are `none`, Motion's transform/layout animation is disabled by `MotionConfig`, `AnimatedNumber` shows final values immediately, and CSS keyframes/transitions collapse to ~0 ms via a global media query. At ~500 px width (the narrowest headless Firefox allows) the landing page has no horizontal overflow and uses the light tier. Keyboard: all controls remain real buttons/links; decorative previews are `inert`; `N` opens the new-task form (ignored while typing or inside dialogs). The audit result is 0 axe violations on 11 views per theme.

---

# 5. Backend deep dive

## 5.1 Runtime, Express, middleware

**Node.js** is a single-threaded, event-driven runtime: I/O (database, network) doesn't block the thread, which suits an API that mostly waits on MongoDB. CPU-heavy work (bcrypt hashing) would block it, which is why password hashing uses the async `bcrypt.hash`. **Express 4** is a minimal HTTP framework whose core idea is a *middleware chain*: functions `(req, res, next)` that run in order.

Order of the global chain in `app.js`:

*`server/src/app.js`*
```js
app.set("trust proxy", 1); // behind Vercel/Render proxy: use the real client IP for rate limiting
app.disable("x-powered-by");

app.use(helmet());
app.use(
  cors({
    origin(origin, cb) {
      // No Origin header = non-browser client (curl, server-to-server): allowed. Browsers must be on the allow-list.
      if (!origin || config.clientOrigins.includes(origin)) return cb(null, true);
      cb(new Error("CORS_NOT_ALLOWED"));
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  })
);
if (!config.isTest) app.use(morgan(config.isProd ? "combined" : "dev"));
app.use(express.json({ limit: "50kb" }));

// /health must answer even when the database is down, so it is mounted before dbReady.
app.get("/api/health", (_req, res) =>
  res.json({ success: true, data: { status: "ok", db: mongoose.connection.readyState === 1 ? "connected" : "disconnected", uptime: Math.round(process.uptime()), time: new Date().toISOString() } })
);
app.use("/api", dbReady, routes);

app.use(notFound);
app.use(errorHandler);
```

1. `trust proxy` so rate limiting sees the real client IP behind Vercel.
2. `helmet()` sets security headers (nosniff, frameguard, HSTS, …).
3. `cors` with an **allow-list** from `CLIENT_ORIGINS`; no `Origin` header (curl, server-to-server) is allowed, browsers must be listed.
4. `morgan` request logging (not in tests; `combined` format in production).
5. `express.json({limit:"50kb"})` rejects oversized bodies with 413.
6. `/api/health` is mounted **before** `dbReady`, so it answers even when the database is down.
7. `/api` → `dbReady` → router. 8. `notFound`, 9. `errorHandler` (always last).

## 5.2 Routes, controllers, models, services

- **Routes** declare URL + method + the *order* of middleware, so security is visible in one file: `router.patch("/tasks/:id", validateIdParam, validate(s.updateTask), task.update)` after `router.use("/tasks", protect)`.
- **Controllers** are thin: read validated input, call a service with `req.user._id`, shape the response.
- **Services** hold rules and queries; they take a `userId` and never read `req`.
- **Models** define shape, validation, indexes and JSON serialization.

## 5.3 Error handling

Errors are **thrown anywhere** (`ApiError.notFound()`, Zod failure, Mongoose error) and handled in **one** middleware that picks a status, a stable machine-readable `code`, a safe message and optional per-field `details`. Unknown errors become `500 INTERNAL_ERROR` with a generic message; the stack is logged server-side only. A test asserts responses never contain stack traces. `asyncHandler` wraps async handlers so rejected promises reach this middleware (Express 4 doesn't do that automatically).

Response contract: success `{ "success": true, "data": …, "meta"?: … }`; failure `{ "success": false, "error": { "code", "message", "details"? } }`.

## 5.4 REST principles, methods, status codes

Resources are nouns (`/tasks`, `/tasks/:id`), methods carry the verb. `GET` safe/idempotent; `POST` creates (201); `PATCH` partially updates (not `PUT`, since clients send only changed fields); `DELETE` is idempotent in effect, returns 204 (a second delete returns 404). A sub-resource action `PATCH /tasks/:id/status` exists because status changes have side effects (`completedAt`, activity entries) and are the Kanban's hot path.

| Code | Used for |
|---|---|
| 200 / 201 / 204 | OK / created / deleted |
| 400 | validation failures, bad JSON, wrong current password |
| 401 | missing/invalid/expired/revoked token, bad credentials |
| 403 | CORS origin not allowed |
| 404 | unknown route; **task missing *or owned by someone else*** |
| 409 | duplicate email |
| 413 | body too large |
| 429 | rate limited |
| 500 / 503 | unexpected error / database unavailable |

## 5.5 Validation

**Zod** schemas (`validators/schemas.js`) run in `validate()` middleware. Notable choices: update schemas are `.strict()` so unknown keys (`user`, `_id`, `isAdmin`) are **rejected, not ignored** (prevents mass-assignment); inputs are trimmed/normalised (email lowercased, tags lowercased and de-duplicated); query strings are coerced and bounded (`limit` ≤ 200); object-shaped input like `?status[$ne]=x` fails enum validation (NoSQL-injection defence, covered by tests). Mongoose then validates again at the persistence layer.

## 5.6 Rate limiting, security headers, CORS

Two limiters (`express-rate-limit`): **30 requests / 15 min / IP** for register, login and change-password; **600 / 15 min / IP** for the whole API. Verified over real HTTP: the 31st rapid login returned 429. **Caveat:** counters are in process memory, so on serverless each warm instance counts separately — fine for blunting casual abuse, not a global guarantee (production answer: Redis or a platform firewall). `helmet` defaults; CORS allow-list with `maxAge` 86400 to cache preflights.

---

# 6. Authentication and security

## 6.1 What is JWT, and how does it work?

A **JSON Web Token** is three Base64URL parts joined by dots: `header.payload.signature`.

- **Header:** `{"alg":"HS256","typ":"JWT"}`
- **Payload (claims):** TaskMate's tokens carry `sub` (user id), `v` (the user's `tokenVersion`), `iat` (issued at), `exp` (expiry, 7 days by default).
- **Signature:** `HMAC-SHA256(base64url(header) + "." + base64url(payload), JWT_SECRET)`.

The server is **stateless** about the token: it doesn't store it; it recomputes the HMAC and compares. Anyone can *read* a JWT (it's encoded, not encrypted) so never put secrets in it; only the secret holder can *produce a valid signature*. Changing the payload invalidates the signature.

*`server/src/utils/token.js`*
```js
const signToken = (user) =>
  jwt.sign({ sub: String(user._id), v: user.tokenVersion || 0 }, config.jwtSecret, { expiresIn: config.jwtExpiresIn, algorithm: "HS256" });

// `algorithms` is pinned so a token cannot downgrade the verification algorithm.
const verifyToken = (token) => jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
```

`algorithms: ["HS256"]` is **pinned** on verification so an attacker can't pick the algorithm (the `alg: none` attack; a test sends exactly that and expects 401).

## 6.2 Access-token lifecycle in TaskMate

1. Register/login → server returns `{user, token}`. 2. The SPA stores the token in `localStorage["tm-token"]`. 3. Axios adds `Authorization: Bearer <token>` to every request. 4. On app load, `/auth/me` validates the saved token. 5. Expiry (7 d) → `401 TOKEN_EXPIRED` → token cleared → redirect to login. 6. Password change → `tokenVersion` bump → every older token gets `401 TOKEN_REVOKED`; the response includes a fresh token so the current device stays signed in. 7. Logout is client-side (delete the token). **Not implemented:** refresh tokens, a server-side logout list, "sign out all devices" button (password change does it).

## 6.3 Password hashing with bcrypt

Passwords are never stored or logged in plaintext. `User.hashPassword` calls `bcrypt.hash(plain, 10)`. bcrypt is a deliberately **slow, salted** adaptive hash: a random 128-bit salt is generated and embedded in the output (`$2b$10$…`), so identical passwords produce different hashes (defeating rainbow tables), and the cost factor (2¹⁰ rounds) makes brute force expensive; it can be raised as hardware improves. The library is **`bcryptjs`** (pure JavaScript, same algorithm and hash format) rather than native `bcrypt`, because native modules complicate serverless builds; the trade-off is somewhat slower hashing. bcrypt only reads the first **72 bytes**, so the API rejects longer passwords rather than silently truncating. `passwordHash` has `select: false`, so queries never return it unless explicitly requested with `+passwordHash`, and the `toJSON` transform strips it again.

## 6.4 Protected routes and user identity

*`server/src/middleware/auth.js`*
```js
const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) throw ApiError.unauthorized();

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    throw err.name === "TokenExpiredError"
      ? new ApiError(401, "Session expired. Please sign in again.", "TOKEN_EXPIRED")
      : ApiError.unauthorized("Invalid token");
  }

  const user = await User.findById(payload.sub);
  if (!user) throw ApiError.unauthorized("Account no longer exists");

  // A password change bumps tokenVersion, which invalidates every token issued before it.
  if ((payload.v || 0) !== user.tokenVersion) {
    throw new ApiError(401, "Password was changed. Please sign in again.", "TOKEN_REVOKED");
  }

  req.user = user;
  next();
});
```

Identity is derived **only** from the verified token → `User.findById(payload.sub)` → `req.user`. Every controller passes `req.user._id` to services; there is no endpoint that accepts a user id for authorization. Loading the user on each request costs one indexed lookup but gives immediate effect to deletions and password changes (a purely stateless check couldn't).

## 6.5 User data isolation (IDOR prevention)

An *Insecure Direct Object Reference* is when changing an id in a URL exposes someone else's data. Defence: **ownership is part of the query**, not a check after it.

*`server/src/services/taskService.js`*
```js
async function getOwned(userId, id) {
  // Ownership is part of the query: someone else's task is indistinguishable from a missing one (404, not 403).
  const task = await Task.findOne({ _id: id, user: userId });
  if (!task) throw ApiError.notFound("Task not found");
  return task;
}
```

`findOne({_id, user})` returns `null` for another person's task, which produces `404`, not `403`, so the API doesn't even confirm that the id exists. Updates use `getOwned` first; deletes use `findOneAndDelete({_id, user})`. The same scoping applies to lists, categories, analytics and activity. Eight dedicated tests (`isolation.test.js`) cover read, update, status change, delete, list/analytics leakage, client-supplied `user` fields, and NoSQL-operator injection.

## 6.6 How unauthorized access is prevented (summary)

Authentication (valid signed, unexpired, current-version token) → authorization (ownership in every query) → input validation (strict schemas) → rate limiting → CORS allow-list → safe errors. Secrets live in environment variables (`.env` is git-ignored; `.env.example` has placeholders; production refuses to boot with a short `JWT_SECRET`).

## 6.7 Common vulnerabilities and where TaskMate stands

| Threat | Mitigation in this project | Gap |
|---|---|---|
| Weak/leaked JWT secret | ≥ 32 chars enforced in production; env-only | No secret rotation scheme |
| `alg: none` / algorithm confusion | Algorithm pinned; tested | — |
| Stolen token | Expiry 7 d; revocation on password change | No refresh tokens/short-lived access tokens; no device list |
| Brute-force login | 30/15 min/IP limiter; slow bcrypt | Per-instance counters; no account lockout |
| User enumeration | Same 401 text for unknown email and wrong password; dummy bcrypt compare equalises timing | Registration reveals "email exists" (409) |
| NoSQL injection | Typed Zod parsing (objects rejected); regex input escaped; tested | — |
| Mass assignment | `.strict()` schemas | — |
| IDOR | Ownership in every query | — |
| ReDoS via search | `escapeRegex` on user input | Unindexed regex scan (fine per-user, see perf) |
| Info leakage | Central error handler; no stacks in responses | — |
| XSS | React escapes output; no `dangerouslySetInnerHTML` anywhere | **No Content-Security-Policy on the frontend host** (Helmet's headers apply to the API only) |
| CSRF | Not applicable to the Bearer-header scheme: browsers don't attach it automatically | Becomes relevant if you move to cookies |
| Email verification / password reset / 2FA | — | **Not implemented** |

## 6.8 Token storage trade-offs (be ready to discuss)

| | `localStorage` (used here) | httpOnly cookie |
|---|---|---|
| XSS | Any injected script can read the token | JavaScript cannot read it |
| CSRF | Immune (header isn't auto-sent) | Vulnerable unless `SameSite`/CSRF tokens |
| Cross-origin API (two Vercel domains) | Simple | Needs `SameSite=None; Secure`, credentials CORS, third-party cookie friction |
| Complexity | Low | Higher |

I chose `localStorage` + Bearer because frontend and API are on different origins and the project is a personal task app with no third-party scripts and React's escaping. The honest answer in an interview: **httpOnly cookies are safer against XSS token theft**; the better production design is a short-lived access token in memory plus a refresh token in an httpOnly cookie.

---

# 7. MongoDB and database design

## 7.1 Why MongoDB, and Mongoose

Tasks are naturally document-shaped (a task *contains* its tags array; there are no cross-task joins), the schema evolves easily during a project, Atlas has a free tier, and JavaScript/JSON flows end-to-end. Honestly, a relational database would also be a good fit (see the PostgreSQL migration question). **Mongoose** adds schemas, validation, defaults, hooks, indexes and a query API on top of the MongoDB driver.

## 7.2 Schemas and relationships

```mermaid
erDiagram
  USER ||--o{ TASK : owns
  USER ||--o{ ACTIVITY : performed
  TASK |o--o{ ACTIVITY : "referenced (nullable)"
  USER {
    ObjectId _id
    string name
    string email UK
    string passwordHash "select:false"
    string bio
    string theme "light|dark|system"
    number tokenVersion
    date createdAt
    date updatedAt
  }
  TASK {
    ObjectId _id
    ObjectId user FK
    string title
    string description
    string status "todo|in_progress|completed"
    string priority "low|medium|high|urgent"
    number priorityRank "0..3 (for sorting)"
    string category
    string[] tags
    date dueDate "UTC midnight of a calendar date"
    date completedAt
    date createdAt
    date updatedAt
  }
  ACTIVITY {
    ObjectId _id
    ObjectId user FK
    ObjectId task "nullable"
    string action
    string details
    date createdAt
  }
```

**References, not embedding:** tasks reference their user by `ObjectId` (users have many tasks that are queried independently, so embedding would create an unbounded array). `Activity.task` is nullable because a deleted task's history must survive; `details` stores a readable snapshot (`Completed "Fix bug"`).

*`server/src/models/Task.js`*
```js
const taskSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    status: { type: String, enum: STATUSES, default: "todo" },
    priority: { type: String, enum: PRIORITIES, default: "medium" },
    // Denormalised numeric copy of priority so we can sort by it in MongoDB.
    priorityRank: { type: Number, default: 1 },
    category: { type: String, trim: true, maxlength: 40, default: "General" },
    tags: { type: [{ type: String, trim: true, lowercase: true, maxlength: 24 }], default: [], validate: [(v) => v.length <= 10, "A task can have at most 10 tags"] },
    dueDate: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
```

**`priorityRank`:** priority strings sort alphabetically (`high < low < medium < urgent`), which is wrong. A denormalised numeric `priorityRank` (0–3) is set in a `pre("validate")` hook, so MongoDB can sort and index by it. That's why updates use `doc.save()` rather than `findOneAndUpdate` (which would skip the hook).

## 7.3 Indexes (and the query each serves)

*`server/src/models/Task.js`*
```js
// Every query is scoped by `user`, so `user` is always the index prefix.
taskSchema.index({ user: 1, status: 1, dueDate: 1 }); // board columns, overdue/upcoming
taskSchema.index({ user: 1, dueDate: 1 });            // calendar range queries, sort by due date
taskSchema.index({ user: 1, createdAt: -1 });         // default list order
taskSchema.index({ user: 1, priorityRank: -1, createdAt: -1 }); // sort by priority
taskSchema.index({ user: 1, category: 1 });           // category filter / distinct
taskSchema.index({ user: 1, completedAt: 1 });        // productivity trends
```

Every query begins with `user`, so `user` is the prefix of every index (equality first, then sort/range, the usual ESR guidance). `User.email` has a unique index, the true guard against two simultaneous sign-ups with the same email (the pre-check gives a friendly 409; the index is the safety net → `E11000` → 409). `Activity` has `{user, createdAt:-1}` for "recent activity". `autoIndex` is **enabled in every environment** (`config/db.js`): Mongoose ensures the indexes exist when the connection opens, which is a cheap no-op once they do. This matters in production because the unique `email` index is a correctness guarantee, not only an optimisation. (An earlier draft disabled `autoIndex` in production, which would have silently skipped creating that index; it was caught during documentation review and fixed.) On very large collections you would stop doing this at startup and create indexes through a controlled migration instead, because building an index on millions of documents is expensive. **Honest note:** I designed these indexes against the actual query shapes but did not capture `explain()` plans during this build.

## 7.4 Validation

Three layers: client (`lib/validation.js`, UX), HTTP boundary (Zod), and persistence (Mongoose `required`, `enum`, `minlength`, `maxlength`, custom tag-count validator). The layers have the same limits so they agree.

## 7.5 CRUD, query optimisation

Create: `new Task(...).save()`. Read: `findOne({_id, user})` / `find(filter).sort().skip().limit()` with `countDocuments(filter)` in parallel (`Promise.all`). Update: load owned doc → `set()` → `save()`. Delete: `findOneAndDelete({_id, user})`. Optimisations: compound indexes; counting via one `$facet` aggregation; "due soonest" sort uses an aggregation so undated tasks always sort last (a plain ascending sort puts `null` first); search is a case-insensitive, **escaped** regex which can't use an index (acceptable because the filter is already narrowed to one user's tasks; a text index or Atlas Search would be the upgrade).

## 7.6 Connection pooling and lifecycle

*`server/src/config/db.js`*
```js
let cached = global.__taskmateMongoose;
if (!cached) cached = global.__taskmateMongoose = { promise: null };

mongoose.set("strictQuery", true);

function connectDB() {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
  if (!cached.promise) {
    cached.promise = mongoose
      .connect(config.mongoUri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 5000, // fail fast instead of hanging for 30s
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
```

The Mongoose connection (with its driver pool, `maxPoolSize: 10`) is created once and cached on `global`, so (a) a long-lived server connects once and (b) a **warm serverless instance** reuses the pool instead of paying a new TCP + TLS + authentication handshake per request. A failed attempt clears the cached promise so the next request retries. `serverSelectionTimeoutMS: 5000` makes failures fast. `dbReady` awaits this on each `/api` request (a no-op when connected). On `SIGTERM` the server stops accepting connections, then disconnects.



---

# 8. Every API endpoint

**Conventions.** Base path `/api`. JSON in and out. Authenticated endpoints require `Authorization: Bearer <token>` and respond `401` without it. Every endpoint except `/health` is behind the global limiter (600 requests / 15 min / IP); register, login and change-password also have the strict limiter (30 / 15 min / IP) → `429`. Request header for bodies: `Content-Type: application/json`. All examples below are **real responses captured from the running server** (ids and timestamps are from that run).

Success: `{"success":true,"data":…,"meta"?}`. Failure: `{"success":false,"error":{"code","message","details"?}}`.

## 8.1 Health

**`GET /api/health`** · no auth · controller: inline handler in `app.js` · DB operation: none (reads `mongoose.connection.readyState`). Mounted before the database middleware so it works when the DB is down. Statuses: `200`.

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "db": "connected",
    "uptime": 3,
    "time": "2026-11-26T07:24:52.128Z"
  }
}
```

## 8.2 Authentication

### `POST /api/auth/register`
Auth: none. Body: `name` (2–60), `email` (valid, lowercased, ≤254), `password` (8–72 chars, ≥1 letter and ≥1 number). Controller: `authController.register`. DB: `User.exists({email})`, `bcrypt.hash`, `User.create`. Statuses: `201`, `400 VALIDATION_ERROR`, `409 CONFLICT` (duplicate email; the unique index also catches a race), `429`.

`HTTP 201`
```json
{
  "success": true,
  "data": {
    "user": {
      "name": "Ada Lovelace",
      "email": "ada@example.com",
      "bio": "",
      "preferences": {
        "theme": "system"
      },
      "createdAt": "2026-11-26T07:24:52.295Z",
      "updatedAt": "2026-11-26T07:24:52.295Z",
      "id": "6b07dec4adcf799f4195810c"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2YjA3ZGVjNGFkY2Y3OTlmNDE5NTgxMGMiLCJ2IjowLCJpYXQiOjE3OTU2Nzc4OTIsImV4cCI6MTc5NjI4MjY5Mn0.lhSOJd1n3tzI_CBKH9ZpPiUbKGnjEcma8dlwmMVo7J8"
  }
}
```

Duplicate email:
`HTTP 409`
```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "An account with this email already exists"
  }
}
```

Validation failure (note field-level `details`):
`HTTP 400`
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the highlighted fields",
    "details": [
      {
        "field": "name",
        "message": "Name must be at least 2 characters"
      },
      {
        "field": "email",
        "message": "Enter a valid email address"
      },
      {
        "field": "password",
        "message": "Password must be at least 8 characters"
      },
      {
        "field": "password",
        "message": "Password must contain a number"
      }
    ]
  }
}
```

### `POST /api/auth/login`
Auth: none. Body: `email`, `password`. Controller: `authController.login`. DB: `User.findOne({email}).select("+passwordHash")`. The password is compared with bcrypt even when the email is unknown (against a dummy hash) so response time doesn't reveal which emails exist. Statuses: `200`, `400`, `401 INVALID_CREDENTIALS`, `429`.

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "user": {
      "preferences": {
        "theme": "system"
      },
      "name": "Ada Lovelace",
      "email": "ada@example.com",
      "bio": "",
      "createdAt": "2026-11-26T07:24:52.295Z",
      "updatedAt": "2026-11-26T07:24:52.295Z",
      "id": "6b07dec4adcf799f4195810c"
    },
  ...(truncated)
```

Wrong password (identical message for unknown email):
`HTTP 401`
```json
{
  "success": false,
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Incorrect email or password"
  }
}
```

### `GET /api/auth/me`
Auth: required. Controller: `authController.me` (the user was already loaded by `protect`). DB: one `findById` in the middleware. Statuses: `200`, `401`.

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "user": {
      "preferences": {
        "theme": "system"
      },
      "name": "Ada Lovelace",
      "email": "ada@example.com",
      "bio": "",
      "createdAt": "2026-11-26T07:24:52.295Z",
      "updatedAt": "2026-11-26T07:24:52.295Z",
      "id": "6b07dec4adcf799f4195810c"
    }
  }
}
```

Without a token:
`HTTP 401`
```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Authentication required"
  }
}
```

## 8.3 Account

### `PATCH /api/users/me`
Auth: required. Body (at least one; unknown keys such as `email` → 400): `name` (2–60), `bio` (≤280), `theme` (`light|dark|system`). Controller: `userController.updateProfile`. DB: `user.save()`. Statuses: `200`, `400`, `401`.

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "user": {
      "preferences": {
        "theme": "dark"
      },
      "name": "Ada King",
      "email": "ada@example.com",
      "bio": "Analyst",
      "createdAt": "2026-11-26T07:24:52.295Z",
      "updatedAt": "2026-11-26T07:24:52.837Z",
      "id": "6b07dec4adcf799f4195810c"
    }
  }
}
```

### `PATCH /api/users/me/password`
Auth: required; strict rate limiter. Body: `currentPassword`, `newPassword` (same rules as registration). Controller: `userController.changePassword`. DB: load user with hash, `bcrypt.compare`, new hash, `tokenVersion += 1`, save. Returns a **new token**; all earlier tokens are revoked. Statuses: `200`, `400 WRONG_PASSWORD` / validation, `401`, `429`.

Wrong current password:
`HTTP 400`
```json
{
  "success": false,
  "error": {
    "code": "WRONG_PASSWORD",
    "message": "Current password is incorrect"
  }
}
```

Success returns a fresh token (shown truncated):
`HTTP 200`
```json
{
  "success": true,
  "data": {
    "user": {
      "preferences": {
        "theme": "dark"
      },
      "name": "Ada King",
      "email": "ada@example.com",
      "bio": "Analyst",
  ...(truncated)
```

The *old* token is now rejected:
`HTTP 401`
```json
{
  "success": false,
  "error": {
    "code": "TOKEN_REVOKED",
    "message": "Password was changed. Please sign in again."
  }
}
```

## 8.4 Tasks (all require auth; all scoped to the caller)

### `GET /api/tasks`
Query parameters (all optional, validated and bounded):

| Param | Values | Effect |
|---|---|---|
| `q` | ≤100 chars | case-insensitive title search; regex characters are escaped |
| `status` | `todo`, `in_progress`, `completed` | filter |
| `priority` | `low`…`urgent` | filter |
| `category` | ≤40 chars | exact match |
| `due` | `overdue`, `today`, `week`, `none` | deadline filter (`overdue` excludes completed; `week` = today + 7 days; `none` = no due date) |
| `dueFrom`, `dueTo` | `YYYY-MM-DD` | inclusive due-date range (the calendar uses this) |
| `sort` / `order` | `createdAt`, `dueDate`, `priority` / `asc`, `desc` (default `createdAt desc`) | sort; undated tasks always last for `dueDate` |
| `page`, `limit` | ≥1; 1–200 (default 20) | pagination |
| `tz` | IANA name, e.g. `Asia/Kolkata` | defines "today" for `due`; invalid → UTC |

Controller: `taskController.list` → `taskService.list`. DB: `find(filter).sort().skip().limit()` (or an aggregation for due-date sort) + `countDocuments(filter)` in parallel. Statuses: `200`, `400` (invalid values), `401`.

`HTTP 200`
```json
{
  "success": true,
  "data": [
    {
      "user": "6b07dec4adcf799f4195810c",
      "title": "Write the Analytical Engine notes",
      "description": "Translate and annotate",
      "status": "completed",
      "priority": "urgent",
      "category": "Work",
      "tags": [
        "math",
        "notes"
      ],
      "dueDate": null,
      "completedAt": "2026-11-26T07:24:53.102Z",
      "createdAt": "2026-11-26T07:24:52.882Z",
      "updatedAt": "2026-11-26T07:24:53.103Z",
      "id": "6b07dec4adcf799f4195810d"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "pages": 1
  }
}
```

### `GET /api/tasks/categories`
Distinct categories used by this user (powers the category filter and form suggestions). DB: `Task.distinct("category", {user})`. Statuses: `200`, `401`.

`HTTP 200`
```json
{
  "success": true,
  "data": [
    "Home",
    "Work"
  ]
}
```

### `POST /api/tasks`
Body: `title` (1–120, required), `description` (≤2000), `status` (default `todo`), `priority` (default `medium`), `category` (≤40, default `General`), `tags` (≤10, each ≤24; lowercased and de-duplicated), `dueDate` (`YYYY-MM-DD` or `null`). **Unknown keys are rejected** (so a client can't set `user`). Controller: `taskController.create` → `taskService.create`. DB: `Task.save()` + best-effort `Activity.create`. Statuses: `201`, `400`, `401`.

`HTTP 201`
```json
{
  "success": true,
  "data": {
    "user": "6b07dec4adcf799f4195810c",
    "title": "Write the Analytical Engine notes",
    "description": "Translate and annotate",
    "status": "todo",
    "priority": "high",
    "category": "Work",
    "tags": [
      "math",
      "notes"
    ],
    "dueDate": "2026-11-26",
    "completedAt": null,
    "createdAt": "2026-11-26T07:24:52.882Z",
    "updatedAt": "2026-11-26T07:24:52.882Z",
    "id": "6b07dec4adcf799f4195810d"
  }
}
```

Validation failure — including an attempt to set `user`:
`HTTP 400`
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the highlighted fields",
    "details": [
      {
        "field": "title",
        "message": "Title is required"
      },
      {
        "field": "priority",
        "message": "Invalid option: expected one of \"low\"|\"medium\"|\"high\"|\"urgent\""
      },
      {
        "field": "dueDate",
        "message": "Use a valid date in YYYY-MM-DD format"
      },
      {
        "field": "",
        "message": "Unrecognized key: \"user\""
      }
    ]
  }
}
```

### `GET /api/tasks/:id`
`:id` must be a 24-hex ObjectId (otherwise `404`). DB: `findOne({_id, user})`. Statuses: `200`, `401`, `404` (missing **or someone else's**).

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "user": "6b07dec4adcf799f4195810c",
    "title": "Write the Analytical Engine notes",
    "description": "Translate and annotate",
    "status": "todo",
    "priority": "high",
  ...(truncated)
```

Another user requesting this id gets the same response as a nonexistent task:
`HTTP 404`
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Task not found"
  }
}
```

### `PATCH /api/tasks/:id`
Body: any non-empty subset of the create fields (strict). Controller: `taskController.update` → `taskService.update`. Changing `status` here applies the same completion rules as the status endpoint. DB: `findOne({_id,user})` → `set` → `save()` → activity log. Statuses: `200`, `400`, `401`, `404`.

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "user": "6b07dec4adcf799f4195810c",
    "title": "Write the Analytical Engine notes",
    "description": "Translate and annotate",
    "status": "todo",
    "priority": "urgent",
    "category": "Work",
    "tags": [
  ...(truncated)
```

### `PATCH /api/tasks/:id/status`
Body: `{"status": "todo"|"in_progress"|"completed"}`. Used by the checkbox and the Kanban board. Sets `completedAt` when completing and clears it otherwise; logs `completed`, `reopened` or `moved`. Idempotent: same status returns the task unchanged without a log entry. Statuses: `200`, `400`, `401`, `404`.

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "user": "6b07dec4adcf799f4195810c",
    "title": "Write the Analytical Engine notes",
    "description": "Translate and annotate",
    "status": "completed",
    "priority": "urgent",
    "category": "Work",
    "tags": [
      "math",
      "notes"
    ],
    "dueDate": null,
  ...(truncated)
```

### `DELETE /api/tasks/:id`
DB: `findOneAndDelete({_id,user})` + activity log. Statuses: `204` (empty body), `401`, `404` (including a second delete).

## 8.5 Analytics and activity

### `GET /api/analytics/summary?tz=Europe/London`
Everything on the dashboard and the analytics page: totals (total, completed, pending = To Do, in progress, overdue, due today, completion %), counts by status and by priority, today's tasks, and tasks due in the next 7 days. DB: one `$facet` aggregation + two indexed `find`s. Statuses: `200`, `401`.

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "today": "2026-11-26",
    "totals": {
      "total": 2,
      "completed": 1,
      "pending": 1,
      "inProgress": 0,
      "overdue": 0,
      "dueToday": 0,
      "completionRate": 50
    },
    "byStatus": {
      "todo": 1,
      "in_progress": 0,
      "completed": 1
    },
    "byPriority": {
      "low": 1,
      "medium": 0,
      "high": 0,
      "urgent": 1
    },
    "todayTasks": [],
    "upcoming": []
  }
}
```

### `GET /api/analytics/trends?days=14&tz=Europe/London`
`days` 7–90 (default 14). One bucket per day (zero-filled) of tasks created and completed, grouped **in the caller's time zone** via `$dateToString`. DB: one aggregation. Statuses: `200`, `400`, `401`.

`HTTP 200`
```json
{
  "success": true,
  "data": {
    "days": 7,
    "series": [
      {
        "date": "2026-11-20",
        "created": 0,
        "completed": 0
      },
      {
        "date": "2026-11-21",
        "created": 0,
        "completed": 0
      },
      {
        "date": "2026-11-22",
        "created": 0,
        "completed": 0
      },
      {
        "date": "2026-11-23",
        "created": 0,
        "completed": 0
  ...(truncated)
```

### `GET /api/activity?page=1&limit=15`
The caller's activity history, newest first, paginated. Query: `page` (≥ 1, default 1) and `limit` (1–100, default 15; invalid values → `400`). The response keeps the original `data` array and adds a `meta` block `{page, limit, total, pages}`, so existing clients that only read `data` are unaffected. DB: `Activity.find({user}).sort({createdAt:-1,_id:-1}).skip().limit()` plus `countDocuments({user})` in parallel, served by the `{user, createdAt:-1}` index. The dashboard uses the default first page; the Activity screen requests 30 at a time and appends "older" pages. Statuses: `200`, `400`, `401`. (This is the one backend change in the redesign; it is additive and covered by two new tests.)

`HTTP 200`
```json
{
  "success": true,
  "data": [
    {
      "user": "6b0ac90c16755b3e76c629fe",
      "task": "6b0ac90c16755b3e76c62a03",
      "action": "created",
      "details": "Created \"Reply to Charles\"",
      "createdAt": "2026-11-28T12:29:00.282Z",
      "id": "6b0ac90c16755b3e76c62a04"
    },
    {
      "user": "6b0ac90c16755b3e76c629fe",
      "task": "6b0ac90c16755b3e76c62a01",
      "action": "created",
      "details": "Created \"Plan the weekend\"",
      "createdAt": "2026-11-28T12:29:00.264Z",
      "id": "6b0ac90c16755b3e76c62a02"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 2,
    "total": 3,
    "pages": 2
  }
}
```

Unknown routes:
`HTTP 404`
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route GET /api/nope not found"
  }
}
```

---

# 9. Important code explanations

All code below is extracted from the project at build time.

## 9.1 Authentication middleware
See section 6.4 (`protect`). Walk-through for interviews: (1) parse `Bearer` header; (2) `verifyToken` (signature + expiry, pinned algorithm) — expiry gets its own code so the client can react; (3) load the user (deleted accounts fail); (4) compare `payload.v` with `user.tokenVersion`; (5) attach `req.user`. Everything after this middleware may trust `req.user`.

## 9.2 Task creation

*`server/src/services/taskService.js`*
```js
async function create(userId, input) {
  const { dueDate, ...rest } = input;
  const task = new Task({ ...rest, user: userId, dueDate: dueDate ? parseDateOnly(dueDate) : null });
  if (task.status === "completed") task.completedAt = new Date();
  await task.save();
  await activity.log(userId, task._id, "created", `Created "${task.title}"`);
  return task;
}
```

The due date arrives as a string and is parsed to a UTC-midnight `Date`; completing-on-create sets `completedAt`; the Mongoose `pre("validate")` hook sets `priorityRank`; the `user` field is set **by the service from the token**, never from the body (the schema also rejects a `user` key).

## 9.3 Task updates and status transitions

*`server/src/services/taskService.js`*
```js
function applyStatus(task, status) {
  task.status = status;
  task.completedAt = status === "completed" ? task.completedAt || new Date() : null;
}
```
*`server/src/services/taskService.js`*
```js
async function update(userId, id, input) {
  const task = await getOwned(userId, id);
  const before = task.status;
  const { dueDate, status, ...rest } = input;
  task.set(rest);
  if (dueDate !== undefined) task.dueDate = dueDate ? parseDateOnly(dueDate) : null;
  if (status !== undefined && status !== before) applyStatus(task, status);
  await task.save(); // save() (not findOneAndUpdate) so validators and the priorityRank hook run

  if (status !== undefined && status !== before) await logStatusChange(userId, task, before);
  else await activity.log(userId, task._id, "updated", `Edited "${task.title}"`);
  return task;
}
```

`applyStatus` is the single place that decides `completedAt`. `update` loads the *owned* task, applies changes, saves (so validators and the priority hook run), then logs the *kind* of change. Known limitation: concurrent edits are last-write-wins; there is no optimistic-concurrency version check.

## 9.4 Deletion and ownership

*`server/src/services/taskService.js`*
```js
async function remove(userId, id) {
  const task = await Task.findOneAndDelete({ _id: id, user: userId });
  if (!task) throw ApiError.notFound("Task not found");
  await activity.log(userId, null, "deleted", `Deleted "${task.title}"`);
}
```

The ownership clause is in the delete query itself, so there is no window between "check" and "delete".

## 9.5 Kanban updates
Client side: section 4.7. Server side: `setStatus`:

*`server/src/services/taskService.js`*
```js
async function setStatus(userId, id, status) {
  const task = await getOwned(userId, id);
  const before = task.status;
  if (before === status) return task;
  applyStatus(task, status);
  await task.save();
  await logStatusChange(userId, task, before);
  return task;
}
```

## 9.6 Filtering

*`server/src/services/taskService.js`*
```js
function buildFilter(userId, q) {
  const filter = { user: userId };
  if (q.status) filter.status = q.status;
  if (q.priority) filter.priority = q.priority;
  if (q.category) filter.category = q.category;
  if (q.q) filter.title = { $regex: escapeRegex(q.q), $options: "i" }; // escaped: user input is never a regex

  const today = parseDateOnly(todayIn(q.tz));
  const due = {};
  if (q.due === "overdue") { due.$lt = today; filter.status = filter.status || { $ne: "completed" }; }
  else if (q.due === "today") { due.$gte = today; due.$lt = addDays(today, 1); }
  else if (q.due === "week") { due.$gte = today; due.$lt = addDays(today, 8); }
  else if (q.due === "none") filter.dueDate = null;

  if (q.dueFrom) due.$gte = parseDateOnly(q.dueFrom);
  if (q.dueTo) due.$lte = parseDateOnly(q.dueTo);
  if (Object.keys(due).length) filter.dueDate = due;
  return filter;
}
```

`user` is the first clause. Search input is escaped so `.*` is treated literally. "Today" comes from the caller's time zone.

## 9.7 Analytics aggregation

*`server/src/services/analyticsService.js`*
```js
const [facets] = await Task.aggregate([
  { $match: { user: userId } },
  {
    $facet: {
      byStatus: [{ $group: { _id: "$status", n: { $sum: 1 } } }],
      byPriority: [{ $group: { _id: "$priority", n: { $sum: 1 } } }],
      overdue: [{ $match: { status: open, dueDate: { $lt: today } } }, { $count: "n" }],
      dueToday: [{ $match: { dueDate: { $gte: today, $lt: addDays(today, 1) } } }, { $count: "n" }],
    },
  },
]);
```

`$facet` computes four groupings in a single pass over the user's documents, instead of four round-trips. The `$match` on `user` is first, so it can use an index.

*`server/src/services/analyticsService.js`*
```js
// The leading $match (outside $facet) is the only one that can use the {user, createdAt} / {user, completedAt} indexes.
const [facets] = await Task.aggregate([
  { $match: { user: userId, $or: [{ createdAt: { $gte: since } }, { completedAt: { $gte: since } }] } },
  { $facet: { created: bucket("createdAt"), completed: bucket("completedAt") } },
]);
```

In `trends`, the **leading `$match` sits outside `$facet`** on purpose: a `$match` inside a `$facet` branch cannot use indexes (an earlier draft had that mistake; it was found and fixed during review).

## 9.8 Error handling

*`server/src/middleware/errorHandler.js`*
```js
const errorHandler = (err, req, res, _next) => {
  let status = err.status || 500;
  let code = err.code || "INTERNAL_ERROR";
  let message = err.message;
  let details;

  if (err instanceof ZodError) {
    status = 400; code = "VALIDATION_ERROR"; message = "Please check the highlighted fields";
    details = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400; code = "VALIDATION_ERROR"; message = "Validation failed";
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400; code = "BAD_REQUEST"; message = "Invalid value";
  } else if (err.code === 11000) {
    status = 409; code = "CONFLICT"; message = "That value is already in use";
  } else if (err.type === "entity.parse.failed") {
    status = 400; code = "BAD_JSON"; message = "Request body is not valid JSON";
  } else if (err.type === "entity.too.large") {
    status = 413; code = "PAYLOAD_TOO_LARGE"; message = "Request body is too large";
  } else if (err.name === "MongooseServerSelectionError" || err.name === "MongoNetworkError") {
    status = 503; code = "DB_UNAVAILABLE"; message = "The database is temporarily unavailable. Please try again.";
  } else if (err.message === "CORS_NOT_ALLOWED") {
    status = 403; code = "CORS"; message = "Origin not allowed";
  } else if (!err.isOperational) {
    status = 500; code = "INTERNAL_ERROR"; message = "Something went wrong on our side";
  }

  if (status >= 500 && !config.isTest) console.error(`[error] ${req.method} ${req.originalUrl}`, err);

  res.status(status).json({ success: false, error: { code, message, ...(details ? { details } : {}) } });
```

## 9.9 MongoDB connection
See section 7.6.

## 9.10 Frontend API requests and shared hook

*`client/src/hooks/useAsync.js`*
```js
export function useAsync(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const run = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const execute = useCallback(async (silent = false) => {
    const id = ++run.current;
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fnRef.current();
      if (id === run.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (id === run.current) setState((s) => ({ ...s, error, loading: false }));
    }
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { execute(); return () => { run.current++; }; }, deps);

  return { ...state, reload: execute, setData: (updater) => setState((s) => ({ ...s, data: typeof updater === "function" ? updater(s.data) : updater })) };
}
```

`useAsync` is how pages fetch. The `run` counter makes stale responses harmless.

---

# 10. Performance and scalability

**Implemented**

| Area | What exists |
|---|---|
| Indexing | Six compound `Task` indexes, all prefixed by `user`; `Activity {user, createdAt}`; unique `User.email` |
| Pagination | `skip/limit` with a hard cap of 200 per page; default 20; `countDocuments` in parallel |
| Efficient queries | One `$facet` for all dashboard counts; zero-filled trends in one aggregation; calendar fetches only the visible range |
| Connection reuse | Cached Mongoose connection and pool (size 10); `dbReady` is a no-op once connected |
| Fail-fast | 5 s DB server-selection timeout; 15 s client request timeout; 50 kB body limit |
| Stateless backend | No in-process session state (JWT), so instances are interchangeable (the only per-instance state is rate-limit counters) |
| Frontend | Route-level code splitting for the 440 kB charts chunk; vendor chunk split; debounced search; no unnecessary refetches on typing; optimistic Kanban moves |
| Resilience | Retry with backoff for idempotent GETs only; honest "starting up" message after 4 s; `ErrorBlock` with Retry; app stays usable if one panel fails (e.g. activity) |

**Measured here:** warm `GET /api/tasks?limit=20` took about 13–25 ms against a local MongoDB on the same machine (5 sequential requests). That excludes network latency and is **not** a production number.

**Cold starts.** On serverless the first request after idle has to start a function instance and open a database connection; subsequent requests on a warm instance reuse both. Providers' typical reported figures are hundreds of milliseconds to a couple of seconds, but **I did not measure this on Vercel**. The alternative I rejected, a free always-on-style server (Render free tier), sleeps after 15 minutes idle and takes about a minute to wake, which is far worse for a live demo. See section 12.

**Redesign additions:** lazy landing page and charts, `LazyMotion` (animation features load after first paint), compositor-friendly animation only (transform/opacity), paint-skipping for hidden layers, paused idle animations while scrolling, skeleton and `FitBox` placeholders to prevent layout shift, and a lightweight landing tier for phones and reduced-motion users. Measured results and their limits are in section 4.16.

**Future / not implemented:** caching (e.g. Redis or HTTP caching of analytics), text index or Atlas Search for title search, cursor-based pagination, read replicas, a shared rate-limit store, response compression middleware, measured `explain()` plans, load testing, React Query for client caching, list virtualisation, an ordering field for in-column Kanban order.

**React rendering notes.** Pages re-render when their state changes; lists are small (page size 20, board ≤ 200), so memoisation wasn't needed. Context values are memoised (`useMemo`) to avoid re-rendering all consumers needlessly. `React.StrictMode` is on in development.

**Horizontal scaling.** Because the API holds no session state, you can run N instances behind a load balancer (serverless does this automatically). Constraints: rate-limit counters are per instance; MongoDB connection count = instances × pool size (Atlas M0 has a connection cap), so large serverless fan-out needs a lower `maxPoolSize` or a proxy.

---

# 11. Testing

**Framework:** [Vitest](https://vitest.dev) for both packages (Jest-compatible API). Backend integration tests use **Supertest** against the real Express app and a **real MongoDB**, not mocks. Frontend tests use **Testing Library** with jsdom.

> Why Vitest on the backend and not Jest? Jest's sandbox broke the MongoDB driver's connection handshake in this environment (`Missing required sub-document 'driver'`), while plain Node and Vitest worked, so I standardised on Vitest. Having one test runner for the whole repo is also simpler.

**Backend: 69 tests, 5 files (all passing)**

| File | Covers |
|---|---|
| `auth.test.js` (21) | registration (hash stored, normalisation, duplicates, 6 validation cases), login (success, same-message failure), protected routes (missing/garbage/forged/`alg:none`/expired tokens, deleted account), profile update, password change with token revocation |
| `tasks.test.js` (29) | CRUD, defaults, tag normalisation, complete/reopen, activity trail, 9 validation cases, malformed id/JSON, search (case, regex escaping), filters, deadline filters, sorting incl. undated-last, pagination, categories, paginated activity history (meta, no duplicates across pages, bounds) |
| `isolation.test.js` (8) | Another user's task can't be read/updated/moved/deleted; lists/analytics/activity don't leak; client-supplied `user` rejected; NoSQL operator injection in query and login rejected |
| `analytics.test.js` (5) | Correct counts from real data, empty account, today/upcoming bucketing, trends buckets, invalid time zone fallback |
| `platform.test.js` (6) | Health, JSON 404, security headers, CORS allow/deny, 413 body limit, no stack traces |

**Frontend: 77 tests, 9 files (all passing; the 69 pre-redesign tests pass unchanged)**: validators, date/format helpers, API error mapping and the **request pipeline** (token header, GET retry then success, no retry on 4xx, never retry writes, 401 clears the token and signals), Login/Register forms (validation, success, server errors, 409 mapping, loading state, password toggle), TaskModal (validation, create payload, prefill, edit, server field errors, Escape/Cancel, tag removal), TaskRow (overdue marker, toggle, edit, menu, Escape), route guards (redirect, valid session, expired session, unreachable server with retry, return-to page); and, new with the redesign, `AnimatedNumber` (counts up, re-animates), `useMedia` (reflects and updates with a media query), activity day-grouping, and the landing page (headline, sign-up/sign-in links, 'sample data' disclosure, decorative previews hidden from assistive tech, text equivalents for each product chapter).

**Beyond unit tests (run during the build, scripts in `qa/`):** 38 end-to-end checks in headless Firefox against the production build (visitor landing page and its 'Get started' link, sign-in, deep-link return, the Activity history, CRUD persisted to the database, search/filter, drag-and-drop persistence using a real `DataTransfer`, the "Move to" menu, calendar month/week, analytics chart render, theme saved to account, password validation, no horizontal overflow at ~500 px and 820 px widths, mobile drawer, logout, registration); **axe-core** WCAG 2.0/2.1 A/AA audits of 11 views in each theme (landing at top and bottom, sign-in, seven app screens, task dialog): 0 violations at the end. The first run on the original UI found contrast and naming problems; the first run on the redesign found a focusable control inside an `aria-hidden` preview (fixed with `inert`). `npm audit` on production dependencies: 0 vulnerabilities.

**Bugs the testing actually found (good interview material):** (1) password-change revocation based on timestamps with a 1-second fudge let fresh tokens survive → replaced with `tokenVersion`; (2) "Due soonest" sorted undated tasks first → aggregation with a "no due date" flag; (3) post-login redirect lost deep links → `GuestRoute` honours `from`; (4) a `$match` inside `$facet` couldn't use indexes → moved outside; (5) muted-text contrast 3.68:1 and accessible-name mismatches; (6) mobile dashboard figures misaligned; (7) production would have skipped building indexes (`autoIndex`) → fixed. **Found during the redesign:** (8) the auth pages' lazy preview crashed in jsdom because `ResizeObserver` doesn't exist there → `FitBox` degrades gracefully instead of the existing tests being edited; (9) the entry bundle preloaded the whole charts chunk (manual chunk rule) → rule removed; (10) a focusable element inside an `aria-hidden` decorative stage → `inert`; (11) the landing hero and story dropped frames on a CPU-only renderer → section 4.16.

**Edge cases covered:** malformed ids, empty bodies, oversized bodies, regex metacharacters in search, impossible dates (`2030-02-31`), invalid time zone, expired/forged/unsigned tokens, deleted users, duplicate sign-ups, rapid status toggles (idempotent), unreachable server on app start.

**What isn't tested:** concurrency/race conditions beyond duplicate email, load testing, frame rate on GPU-accelerated devices (frame timing was measured only on a CPU-only renderer), real-device mobile, screen readers, drag-and-drop with a physical pointer/touch (it was simulated with synthetic events), Safari/Chrome (Firefox only), and the Vercel/Atlas deployment.

**Commands**

```bash
# frontend (no database)
cd client && npm test

# backend (needs MongoDB; the database named in the URI is dropped afterwards, so use a throwaway name)
cd server
TEST_MONGODB_URI="mongodb://127.0.0.1:27017/taskmate_test" npm test
```

---

# 12. Deployment and DevOps

- **Local development:** `npm run dev` in `server/` (Node watch mode) and `client/` (Vite with an `/api` proxy, so no CORS locally).
- **Environment variables:** server: `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_ORIGINS`, `PORT`, `NODE_ENV`; client: `VITE_API_URL` (build-time). `.env.example` files contain placeholders only; `.env` is git-ignored; the server refuses to start without its secrets and (in production) with a short `JWT_SECRET`.
- **Production build:** `npm run build` (Vite) → `dist/` static assets with content-hashed filenames (cacheable).
- **Frontend deployment:** Vercel static hosting, root `client`, output `dist`, SPA rewrite in `client/vercel.json`.
- **Backend deployment:** Vercel serverless function, root `server`, entry `api/index.js` exporting the Express app, rewrite in `server/vercel.json`.
- **MongoDB Atlas:** M0 free tier. Vercel has no fixed outbound IPs, so Atlas must allow `0.0.0.0/0` (an acknowledged security trade-off; mitigated by a strong user password, least-privilege DB user, and not committing the URI).
- **CORS configuration:** exact allow-list in `CLIENT_ORIGINS` (scheme + host, no trailing slash); preview URLs are blocked unless added.
- **Logging:** `morgan` in `combined` format in production; unexpected errors are logged with their stack on the server only. Activity logging failures are logged and swallowed.
- **Health checks:** `GET /api/health` reports process uptime and DB connection state without touching the database.
- **Hosting limitations and cold starts:** Render free web services spin down after 15 minutes idle and take roughly a minute to restart (so rejected); Vercel Hobby functions have no always-on instance, so the first request after idle incurs a cold start (typically around a second or so, **unmeasured here**); Hobby is for non-commercial use with monthly usage caps; Atlas free clusters can pause when inactive (check current policy). No keep-alive pings were added: they are a workaround for provider policy rather than a guarantee.
- **Debugging production:** read function logs in the Vercel dashboard; check `/api/health`; `DB_UNAVAILABLE` → Atlas network/URI/paused cluster; CORS errors → `CLIENT_ORIGINS` mismatch or missing redeploy; mass 401s → rotated `JWT_SECRET`.
- **Not verified:** the Vercel deployment steps themselves (no account access in the build environment). If the Express-on-Vercel entry needs adjusting for a newer platform default, the `api/index.js` + `vercel.json` rewrite pattern is the thing to check first.

---

# 13. Technical trade-offs

| Decision | Why | Cost / what I'd reconsider |
|---|---|---|
| **React** | Component model, huge ecosystem, matches the brief and most job postings | More boilerplate than a meta-framework; client-rendered SPA has worse first-load SEO (irrelevant behind a login) |
| **Node.js** | One language across the stack; non-blocking I/O fits an API that mostly awaits the DB | Not ideal for CPU-heavy work |
| **Express** | Minimal, ubiquitous, easy to explain; every concept (middleware, routing) is visible | You assemble structure yourself; Fastify/NestJS give more structure or speed |
| **MongoDB** | Document-shaped tasks, flexible schema, free Atlas tier | No joins/constraints; for strongly relational data or reporting, Postgres is stronger |
| **JWT (Bearer)** | Stateless API, trivial across two origins | Revocation needs extra design (`tokenVersion`); `localStorage` is XSS-exposed |
| **bcrypt (via bcryptjs)** | Proven slow salted hashing, minimal config | Pure-JS version is slower than native; Argon2id is the modern recommendation |
| **MVC-inspired layers** | Controllers stay thin, services are testable, errors handled once | Slightly more files for a small app |
| **Separate frontend/backend** | Independent deploys, clear API contract, each can scale/replace separately | CORS, two deployments, two sets of env vars |
| **Zod** (not Joi/express-validator) | Schemas double as documentation; strict mode and coercion fit the needs | One more dependency |
| **Vitest everywhere** | One runner; also worked where Jest's sandbox didn't | Smaller ecosystem than Jest |
| **No UI library** | Distinct look, small bundle, I understand every component | More work, more a11y responsibility (mitigated with axe) |
| **Native drag-and-drop** | No dependency | Poor touch support (mitigated by the "Move to" menu); no in-column ordering |

**What would change at 10,000 users:** Atlas M10+ with proper indexes verified by `explain()`; shared rate limiting (Redis); lower `maxPoolSize` per serverless instance or a connection proxy; refresh tokens + httpOnly cookies; structured logging and error tracking; monitoring and alerts; pagination cursors; caching analytics for a few seconds; email verification and password reset.

**At 100,000 users:** sharding/replica reads decisions; background jobs for analytics roll-ups (precomputed daily counters) instead of live aggregation; a CDN/edge cache for static + some GETs; a message queue for activity/notifications; observability (tracing); blue/green deploys; possibly a relational store if reporting/sharing features grow; load testing and capacity planning; WebSocket infrastructure if real-time collaboration is added.

**What could have been done differently:** TypeScript end-to-end, React Query for server state, an OpenAPI spec generated from the Zod schemas, cookie-based refresh tokens, and a tiny shared validation package so client and server rules cannot drift.


---

# 14. Interview questions and answers

Answers describe **this implementation**. Where the honest answer is "I didn't build that", it says so and explains what I would do. Difficulty markers: ★ basic, ★★ intermediate, ★★★ hard/challenging.

## 14.1 Project introduction

**Q1 ★. Walk me through TaskMate in one minute.**
A full-stack task manager: React/Vite/Tailwind front end, Express REST API, MongoDB via Mongoose, JWT auth. Users manage tasks as a list, a Kanban board and a calendar, with a dashboard and analytics computed from their own data. The parts I'm proudest of are the authorization model (every query is scoped by the user id from the verified token), real session revocation on password change, time-zone-correct dates, and the testing: 69 backend tests against a real MongoDB, 77 frontend tests, and browser and accessibility checks.

**Q2 ★. Why did you build this instead of a to-do list tutorial?**
To practise the parts tutorials skip: authorization boundaries, validation at the HTTP edge, error contracts, date/time-zone correctness, indexing, serverless connection reuse, and verifying behaviour with tests rather than assuming it.

**Q3 ★★. What was the hardest problem?**
Two tied: (1) *session revocation with stateless JWTs*. My first version compared token `iat` to a `passwordChangedAt` timestamp with a 1-second fudge; a test showed a token issued less than a second earlier survived a password change. I replaced it with a `tokenVersion` integer stored on the user and embedded in the token as `v`; it's deterministic. (2) *Dates*: a due date is a calendar date, so I store it as UTC midnight of `YYYY-MM-DD`, and compute "today" in the user's IANA time zone so a task due "today" doesn't flip at midnight UTC.

**Q4 ★★. What would you do differently if you started over?**
TypeScript across the stack; React Query for server state; a shared package for validation rules so client and server can't drift; refresh tokens in httpOnly cookies; an OpenAPI spec generated from the Zod schemas.

**Q5 ★★. What does "production-quality" mean here, and is it really?**
It means validated input, safe errors, tests against real infrastructure, secrets handled via environment, and honest documentation of limits. It isn't production-*scale*: there's no email verification, password reset, refresh tokens, shared rate limiting, monitoring, or load testing, and I haven't run it on real hosting yet. I list those explicitly in section 17.

**Q6 ★★. How do you know it works?**
I ran: backend integration tests (real MongoDB), frontend tests, a 38-check browser run against the production build including drag-and-drop persistence, axe accessibility audits in both themes, an HTTP smoke test, and `npm audit`. I can also say what I did *not* verify: deployment, real cold-start timings, load, Safari/Chrome, real touch devices, screen readers.

**Q7 ★★★. Convince me the analytics numbers aren't fake.**
They come from aggregation queries on the user's documents (`$facet` for counts, `$group` with `$dateToString` for trends). A test creates specific tasks and asserts exact counts and the completion rate (25% for 1 of 4); another asserts an empty account returns zeros; the browser test compares the dashboard total with the API value.

## 14.2 Architecture

**Q8 ★. Describe the architecture.**
SPA → REST API → MongoDB. The API is layered: routes (URL map and middleware order) → controllers (HTTP in/out) → services (rules and queries) → models (schemas/indexes). Cross-cutting concerns (auth, validation, errors, rate limiting) are middleware.

**Q9 ★★. Why services as well as controllers?**
So business rules (ownership scoping, status transitions, activity logging, aggregation) aren't tied to Express: they take a `userId` and plain input, so they're easy to reason about and reuse. Controllers become 3-line adapters.

**Q10 ★★. Why is `app.js` separate from `server.js`?**
`app.js` builds and exports the Express app without listening. `server.js` connects and listens for long-running hosts; tests import the app directly with Supertest; and Vercel's serverless entry (`api/index.js`) exports the same app as a request handler. One app, three entry points.

**Q11 ★★. How does the frontend talk to the backend locally vs in production?**
Locally the Vite dev server proxies `/api` to `localhost:5000`, so the browser sees one origin. In production the SPA and API are on different origins, so the build reads `VITE_API_URL` and the API's CORS allow-list must include the frontend origin.

**Q12 ★★. Why did you choose a monolith API instead of microservices?**
One small bounded domain, one team of one. Microservices would add network boundaries, deployment complexity and data consistency problems with no benefit. The service layer keeps seams where a split could happen later (analytics being the likeliest).

**Q13 ★★★. Where is state kept, and what makes the backend horizontally scalable?**
No session state lives in the server: identity is in the signed token, data is in MongoDB. Instances are interchangeable. The only per-instance state is the rate-limit counters and the cached DB connection; the former limits accuracy of limiting across instances, the latter is a performance optimisation.

**Q14 ★★★. How do client and server agree on validation rules, and what's the risk?**
Currently by duplicating them: `client/src/lib/validation.js` mirrors `server/src/validators/schemas.js`, and the server is authoritative (its field errors are displayed too). The risk is drift. A shared validation package, or generating client types from an OpenAPI spec, removes it.

**Q15 ★★★. If I asked you to add an `archived` flag to tasks, which files change?**
`models/Task.js` (field, maybe index), `validators/schemas.js` (create/update/list query), `taskService.buildFilter` (exclude archived by default), analytics queries (decide whether archived counts), the task form/list UI, and tests. The layering means no controller changes beyond passing through new validated input.

## 14.3 JavaScript

**Q16 ★. How does `async/await` work, and where do you use `Promise.all`?**
`async` functions return promises; `await` suspends the function until the promise settles without blocking the thread. In `taskService.list` the page of tasks and the total count are independent queries, so `Promise.all` runs them concurrently, which is faster than awaiting them one after another.

**Q17 ★★. Explain the event loop and why bcrypt is called asynchronously.**
JavaScript runs one call stack; I/O completes via callbacks/promises queued after the stack empties. A synchronous CPU-heavy call blocks every other request. `bcrypt.hash` (async) lets other requests proceed. I do use `hashSync` once at module load to create the dummy hash for timing equalisation, which is a one-time cost at startup, not per request.

**Q18 ★★. What is a closure, and where does one matter in this codebase?**
A function that remembers variables from its defining scope. `useAsync` keeps the latest `fn` in a ref and uses a `run` counter captured by each `execute` call, so when a response arrives it compares its own id with the latest id and ignores itself if it's stale. `validate(schema, source)` also returns a closure over its arguments.

**Q19 ★★. Why `PATCH` bodies with `undefined` vs `null` for `dueDate`?**
`undefined` means "not provided" (leave unchanged); `null` means "clear the date". The Zod schema marks `dueDate` as nullable and optional; the service checks `dueDate !== undefined` before setting it. JSON can't carry `undefined`, so omitted keys are the "unchanged" signal.

**Q20 ★★. What are the pitfalls of JavaScript dates, and how did you avoid them?**
`new Date("2030-05-17")` parses as UTC but `new Date(2030, 4, 17)` is local, and `toISOString()` converts to UTC, so a local-midnight date can print as the previous day. I treat due dates as strings (`YYYY-MM-DD`), store UTC midnight, serialise by slicing `toISOString()`, and on the client parse strings as *local noon* to stay clear of DST edges. "Today" uses `Intl.DateTimeFormat("en-CA", {timeZone})`.

**Q21 ★★. CommonJS vs ES modules: why does the server use one and the client the other?**
The server uses CommonJS (`require`) because it is the default in Node without extra configuration, and all libraries work with it. The client uses ES modules because Vite and the browser use them natively (and tree-shaking depends on them). Mixing is fine across packages; it's just a convention per runtime.

**Q22 ★★★. Why does `Object.fromEntries(details.filter(...).map(...))` appear in `fieldErrors`?**
The API returns `details` as an array of `{field, message}`; forms need `errors[field]`. It builds that lookup object. If two issues share a field, the later wins, acceptable because the UI shows one message per field.

## 14.4 React

**Q23 ★. Controlled vs uncontrolled inputs, which did you use?**
Controlled: input values live in state and `onChange` updates them. That makes validation, resetting and conditional disabling straightforward.

**Q24 ★★. How does `useEffect` dependency handling affect your data fetching?**
`useAsync(fn, deps)` re-runs when `deps` change (filters, page, a refresh `version`). Because the fetch function is stored in a ref, it always sees fresh closures without being a dependency itself, so I control exactly when it re-fetches. The ESLint exhaustive-deps rule is deliberately silenced there with a comment explaining why.

**Q25 ★★. How do you avoid showing stale search results?**
Two mechanisms: the search input is debounced 300 ms, and `useAsync` discards any response whose run id isn't the latest. Without the second, a slow response to "ab" could overwrite the result for "abc".

**Q26 ★★. Why are filters stored in the URL?**
So filtered views are linkable, refresh-safe and back-button friendly, and so the dashboard can link to `/tasks?due=overdue`. `useSearchParams` is the single source of truth; the text box has local state so typing stays instant.

**Q27 ★★. What's the purpose of `TaskEditorContext` and the `version` counter?**
There's one task form for the whole app, opened from the sidebar, the board columns, the calendar day panel and rows. After a successful save/delete/complete, `bump()` increments `version`; pages that show tasks have `version` in their fetch deps, so they refetch. It's a minimal cache-invalidation mechanism without a data-fetching library.

**Q28 ★★★. Walk me through the optimistic update on the board and its failure path.**
On drop I snapshot current data, immediately set the card's new status in local state, then call the status endpoint. Success: replace the card with the server's response (authoritative `completedAt`). Failure: restore the snapshot and show a toast saying it was returned to its previous column. This is "safe" because the operation is simple, idempotent and cheap to roll back; I don't use optimistic updates for create/edit.

**Q29 ★★. How is the modal accessible?**
`role="dialog"`, `aria-modal`, labelled by its title, rendered in a portal; focus moves into it on open, Tab is trapped, Escape closes, body scroll is locked, and focus returns to the opener on close.

**Q30 ★★★. Why did the post-login redirect break initially, and how did you find it?**
After `login()`, auth status becomes `authed`, which re-renders `GuestRoute`, which immediately redirected to `/`; the login page's own `navigate(from)` ran too late. The browser E2E test (log in after being redirected from `/tasks`) failed. Fix: `GuestRoute` reads `location.state.from` itself. A unit test now covers it.

## 14.5 Node.js

**Q31 ★. What is Node.js, and why suit it to this API?**
A JavaScript runtime on V8 with an event-driven, non-blocking I/O model (libuv). The API is I/O-bound (waiting on MongoDB), so one thread can serve many concurrent requests.

**Q32 ★★. How does the server shut down gracefully?**
On `SIGINT`/`SIGTERM`, `server.close()` stops accepting new connections and lets in-flight requests finish, then the DB connection is closed and the process exits; a 10 s `unref`'d timer force-exits if something hangs.

**Q33 ★★. How are environment variables handled?**
`dotenv` loads `.env` in development; hosts inject real variables in production. `config/env.js` is the only place that reads `process.env`, applies defaults, and throws on missing required values, so misconfiguration is a clear startup error instead of a confusing runtime failure.

**Q34 ★★★. Why cache the Mongoose connection on `global`?**
Node caches modules, but serverless runtimes and dev reloaders can re-evaluate modules while the process lives. A `global` slot guarantees one pool per process. On a warm serverless instance the next request reuses the open connection instead of paying TCP + TLS + auth again.

**Q35 ★★. What is `process.uptime()` doing in `/health`?**
It shows how long this instance has been running, which makes cold starts visible (a tiny uptime means a fresh instance), useful when debugging latency.

**Q36 ★★★. What blocks the event loop in this app, if anything?**
bcrypt hashing is async (offloaded to the thread pool in native bcrypt; `bcryptjs` yields between rounds, so it is slower but non-blocking in practice). Aggregations run in MongoDB, not Node. JSON parsing is capped at 50 kB. I haven't profiled the loop under load.

**Q37 ★★. How would you add structured logging?**
Replace `morgan` + `console.error` with a logger such as pino emitting JSON with request ids; attach a request-id middleware; ship logs to the platform's log drain. Currently logs are plain text.

## 14.6 Express

**Q38 ★. What is middleware?**
A function `(req, res, next)` that can read/modify the request or response, end the response, or call `next()` to continue the chain. Order matters.

**Q39 ★★. What's special about error-handling middleware?**
It takes four arguments `(err, req, res, next)` and must be registered last. Calling `next(err)` (or throwing in sync code) skips normal middleware and jumps to it. `asyncHandler` forwards rejected promises, because Express 4 doesn't catch them itself.

**Q40 ★★. Why is `/health` registered before `dbReady`?**
So a load balancer or a human can see the process is alive even when the database is down; it reports `db: disconnected` instead of failing. I verified: with an unreachable DB, `/health` answered 200 in about 70 ms while data routes returned 503.

**Q41 ★★. What does `app.set("trust proxy", 1)` do and why is it there?**
Behind a platform proxy, `req.ip` would otherwise be the proxy's address, so all users would share one rate-limit bucket. Trusting one proxy hop makes Express use `X-Forwarded-For`. Setting it too high would let clients spoof their IP.

**Q42 ★★. Route ordering gotcha in your router?**
`GET /tasks/categories` is declared before `GET /tasks/:id`; otherwise "categories" would be matched as an id. (And `:id` is also validated as an ObjectId first.)

**Q43 ★★★. Why `validateIdParam` returns 404 rather than 400 for a malformed id?**
For the client, "no resource at this address" is true for both a nonexistent id and a malformed one, and it avoids Mongoose `CastError`s and avoids distinguishing the two cases (which could leak information). The error handler still maps `CastError` to 400 as a fallback.

**Q44 ★★★. How would you version this API?**
It isn't versioned. I'd mount the router at `/api/v1`, keep response shapes backward compatible, and introduce `/v2` only for breaking changes, with the frontend's base URL controlled by `VITE_API_URL`.

## 14.7 REST APIs

**Q45 ★. PUT vs PATCH?**
PUT replaces the whole resource; PATCH changes part of it. Task edits and status changes send only changed fields, so PATCH is correct.

**Q46 ★★. Why a separate `PATCH /tasks/:id/status`?**
Status change has side effects (`completedAt`, activity entry) and is the hot path for checkbox and Kanban. A narrow endpoint keeps the payload tiny and the intent explicit. (The general PATCH applies the same rules if status is included.)

**Q47 ★★. Idempotency in this API?**
GET, PATCH to the same values, DELETE (effect-wise) and status set to the current value are idempotent (the last does nothing and logs nothing). POST create is not. That's why the client retries only GETs: replaying a POST could create duplicates.

**Q48 ★★. 401 vs 403 vs 404 for someone else's task?**
Returns **404**: the caller isn't denied "access to something that exists", it simply isn't theirs, and 403 would confirm the id exists. 401 is reserved for authentication failures. 403 is only used for the CORS origin rejection.

**Q49 ★★. How does pagination work, and what are its limits?**
`page`/`limit` → `skip((page-1)*limit).limit(limit)`, with a `meta` block `{page, limit, total, pages}`. `limit` is capped at 200. Offset pagination gets slower on deep pages and can skip/duplicate items if data changes between requests; cursor pagination fixes that, and isn't needed at this scale.

**Q50 ★★★. How would you evolve the error format?**
It's already stable: `{success:false, error:{code, message, details?}}` with machine-readable codes (`VALIDATION_ERROR`, `TOKEN_EXPIRED`, `DB_UNAVAILABLE`). I'd move to RFC 9457 `application/problem+json` if external consumers appeared.

**Q51 ★★★. Your list endpoint is a GET with many query params. When would you switch?**
Never to POST for reads; I'd add saved filters or an advanced query DSL if needed. GET keeps results cacheable and URLs shareable. Query strings are validated and bounded, and operator-style input (`status[$ne]=…`) is rejected.


## 14.8 MongoDB

**Q52 ★. Why MongoDB for this project?**
Tasks are self-contained documents (tags are an array, no joins), schema flexibility helps iteration, Atlas offers a free tier, and JSON flows end to end. I'd say plainly that Postgres would also be a good choice, and would be better for reporting-heavy or strongly relational features.

**Q53 ★★. Reference or embed?**
Reference. A user has an unbounded number of tasks that are queried, filtered and paginated independently of the user, so embedding them in the user document would grow without limit and make every task update rewrite a big document. Tags *are* embedded (an array inside the task) because they only make sense with the task.

**Q54 ★★. Explain your indexes.**
All Task indexes start with `user`, since every query filters by owner: `{user,status,dueDate}` for status filters/overdue/upcoming, `{user,dueDate}` for calendar ranges and due-date sort, `{user,createdAt:-1}` for the default list, `{user,priorityRank:-1,createdAt:-1}` for priority sort, `{user,category}` for category filter/distinct, `{user,completedAt}` for trends. Plus unique `User.email` and `{user,createdAt:-1}` on Activity. I designed them from the query shapes; I didn't capture `explain()` output in this build, which I'd do next.

**Q55 ★★★. Why is the title search unindexed, and what would you do at scale?**
It's a case-insensitive regex (`$regex` with `i`), which can't use a normal B-tree index efficiently; but the `user` equality filter narrows to one person's tasks first, so it scans a small set. At scale: a text index, or Atlas Search with relevance and prefix matching.

**Q56 ★★. Why `priorityRank`?**
Strings sort alphabetically (`high < low < medium < urgent`), not by importance. A numeric rank set in a `pre("validate")` hook lets MongoDB sort and index by priority. It's denormalised data kept consistent by the hook, which is why updates use `save()` rather than `findOneAndUpdate()`.

**Q57 ★★★. What does `$facet` give you, and what's the catch?**
Several independent aggregations over the same input in one pass/round-trip (counts by status, by priority, overdue, due today). The catch: stages inside a facet branch can't use indexes, and the whole input must pass through; so a leading `$match` on `user` sits *before* the `$facet`. In `trends` I originally put a `$match` inside each branch; I moved it out to a leading `$or` match so the `{user,createdAt}`/`{user,completedAt}` indexes can be used.

**Q58 ★★★. Two people register with the same email at the same instant. What happens?**
The `exists()` pre-check passes for both; both `create()` calls reach MongoDB; the unique index lets one succeed and rejects the other with `E11000`, which the error handler maps to `409`. The index (not the check) is the real guarantee. This is why `autoIndex` must not be off in production (I initially had it off in production and fixed that).

**Q59 ★★★. Do you use transactions? Should you?**
No. Task writes touch one document. The activity entry is a separate, best-effort write by design (failing to log shouldn't fail the user's action), so atomicity between task and activity isn't required. If an operation had to update multiple documents atomically (e.g. moving tasks between users) I'd use a multi-document transaction, which needs a replica set (Atlas provides one).

**Q60 ★★. What is ObjectId?**
A 12-byte identifier (timestamp, random value, counter) generated client-side by drivers, roughly time-ordered and unique without coordination. I validate ids against `^[a-f\d]{24}$` before querying.

**Q61 ★★. What is the connection pool and how is it sized?**
The driver keeps up to `maxPoolSize: 10` sockets per process and multiplexes operations over them. In serverless, total connections = warm instances × 10, which can exceed Atlas M0's connection cap under heavy fan-out; I'd lower the pool or add a proxy for large scale.

## 14.9 Authentication

**Q62 ★. Sessions vs JWT: why JWT?**
The API is stateless and the SPA and API are on different origins, so a Bearer token is simple. Sessions would need a store and cookie configuration across origins. The cost: revocation and logout need extra design.

**Q63 ★★. What's in your token?**
`sub` (user id), `v` (tokenVersion), `iat`, `exp` (7 days), signed HS256 with `JWT_SECRET`. No roles or personal data. The payload is readable by anyone, only unforgeable.

**Q64 ★★★. How do you revoke a stateless token?**
Embed a per-user counter. On password change I increment `user.tokenVersion` and issue a new token. `protect` loads the user and rejects tokens whose `v` differs (`401 TOKEN_REVOKED`). It costs one user lookup per request but gives immediate revocation of all sessions without a blacklist. It's all-or-nothing per user (can't revoke one device).

**Q65 ★★. What happens when the JWT expires?**
`jwt.verify` throws `TokenExpiredError` → `401 TOKEN_EXPIRED`. The Axios interceptor clears the stored token and dispatches `tm:unauthorized`; `AuthContext` sets status `anon`; `ProtectedRoute` redirects to `/login`. There's no silent refresh; the user signs in again. A refresh-token flow would fix that.

**Q66 ★★. How do you prevent a user from modifying someone else's task by changing the id?**
The id in the URL only selects *which of my tasks*: every query includes `user: req.user._id` from the verified token. `findOne({_id, user})` returns null for another user's id → 404. For updates I load the owned document first, for deletes the ownership clause is inside `findOneAndDelete`. Tests cover read/update/status/delete attacks.

**Q67 ★★. What happens when two users try to access the same task id?**
The owner gets it; the other gets 404, identical to a nonexistent task. There's no sharing feature, so a task has exactly one possible accessor.

**Q68 ★★★. Why compare bcrypt against a dummy hash when the email is unknown?**
Otherwise an unknown email returns immediately while a known one takes roughly 80 ms of hashing (measured about 77 ms per hash for `bcryptjs` at cost 10 on the build machine), a timing side channel that reveals which emails are registered. The dummy compare equalises it. (Registration still reveals duplicates via 409, a common trade-off for usability.)

**Q69 ★★★. Why is bcrypt cost 10, and what limits passwords to 72 characters?**
10 rounds (about 77 ms per hash with the pure-JS implementation, measured on the build machine) balances login latency and brute-force cost; it's a parameter to raise as hardware improves, and the stored hash embeds the cost so old hashes still verify. bcrypt ignores bytes after 72, so I reject longer passwords rather than silently truncating (which could make two different passwords equivalent). Argon2id is the modern preference.

## 14.10 Security

**Q70 ★. What is CORS and what does your configuration do?**
A browser rule: a page may only read responses from another origin if that origin's server allows it via headers. The API reflects only origins in `CLIENT_ORIGINS`; requests with no `Origin` (curl) are allowed; others get 403. CORS protects *browsers*, not the API itself, so it isn't an authentication mechanism.

**Q71 ★★. XSS: where's the risk, and what do you do?**
React escapes interpolated text, and I never use `dangerouslySetInnerHTML`, so user-supplied titles/descriptions render as text. Remaining risk: the JWT is in `localStorage`, readable by any script that does run; and the frontend host sends no Content-Security-Policy (Helmet covers only the API). Next steps: a CSP header on the SPA and an httpOnly-cookie refresh token.

**Q72 ★★. CSRF?**
CSRF abuses cookies that browsers attach automatically. TaskMate sends the token in an `Authorization` header from JavaScript, which cross-site forms can't do, so classic CSRF doesn't apply. If I moved to cookies I'd need `SameSite` and/or CSRF tokens.

**Q73 ★★. NoSQL injection?**
Sending `{"email":{"$gt":""}}` or `?status[$ne]=x` could change query meaning if passed to Mongo unchecked. Zod parses fields as strings/enums, so objects fail validation (400); search input is regex-escaped. Tests send both attacks.

**Q74 ★★. What is mass assignment and how do you prevent it?**
Letting a client set fields it shouldn't (`user`, `isAdmin`). Update and create schemas are `.strict()`, so unknown keys are a 400, and the service sets `user` itself. A test posts `user` and expects 400.

**Q75 ★★★. Is `Allow 0.0.0.0/0` on Atlas acceptable?**
It's a real trade-off, forced by serverless platforms lacking stable egress IPs. It makes the database reachable from anywhere, so security rests on a strong user password, least-privilege user (one database), TLS, and never leaking the URI. Better: private networking/VPC peering (paid tiers) or a platform with static egress IPs.

**Q76 ★★★. Rate limiting design and its flaw on serverless?**
`express-rate-limit` with in-memory counters: 30 attempts/15 min/IP on auth routes, 600/15 min overall; I confirmed 429 on the 31st rapid login. On serverless each warm instance has its own counters, so the effective limit is higher and resets on cold start. Redis/Upstash or a platform firewall rule gives a global limit.

## 14.11 Performance

**Q77 ★. How would you reduce API latency?**
Measure first. Candidates: place the function in the same region as the database; keep connections warm/reused (done); verify indexes with `explain()`; trim payloads (projection/`lean()`); avoid sequential awaits (`Promise.all`, done); cache stable aggregates briefly; reduce cold-start work (smaller bundle).

**Q78 ★★. What happens when the backend deployment "sleeps"?**
On Vercel there is no sleeping server: instances are created on demand, so the first request after idle pays a cold start (instance start + DB connection), typically around a second or two, which I haven't measured on real hosting. On a Render free instance it would sleep after 15 minutes and take about a minute to wake: the reason I rejected it. In the UI, GETs retry twice with backoff and a notice appears after 4 seconds.

**Q79 ★★★. How would you handle 10,000 simultaneous users?**
First define "simultaneous" (concurrent requests vs logged-in users). The stateless API scales horizontally on serverless. The bottlenecks would be MongoDB connections (instances × pool size; lower `maxPoolSize`), the database tier (M0 → dedicated, verify index use), the in-memory rate limiter (move to Redis), and the aggregation endpoints (cache for seconds or pre-compute). I'd load-test with k6/Artillery and watch p95 latency, connection count and Mongo CPU before changing anything.

**Q80 ★★. N+1 queries?**
None: each endpoint issues a bounded, fixed number of queries (list = find + count in parallel; summary = one aggregation + two finds). Tasks don't need joins, since they hold the owner id and users are loaded once per request.

**Q81 ★★★. Why do analytics run live instead of precomputed?**
At personal scale the aggregation scans at most a user's few hundred/thousand tasks via an index prefix, so it's cheap and always correct. At large scale I'd maintain daily counter documents updated on writes, or compute in a background job.

**Q82 ★★. Frontend performance choices?**
Charts lazy-loaded (separate ~440 kB chunk); vendor chunk; debounced search; requests only on dependency change; memoised context values; no heavy dependencies. A route-level skeleton/Suspense fallback prevents layout jumps.

**Q83 ★★★. What caching would you add and where?**
HTTP cache headers for static assets (already content-hashed by Vite); short-lived caching (5–30 s) of `analytics/summary` per user; React Query on the client for dedup and stale-while-revalidate; Redis if multiple instances need shared counters/caches. Never cache across users without the user id in the key.

## 14.12 Deployment

**Q84 ★★. Why Vercel for the API instead of Render?**
Render's free web service spins down after 15 minutes idle and takes about a minute to resume; that delay in a recruiter demo is exactly what the brief wanted to avoid. Vercel functions start on demand with a much shorter cold start. Cloudflare Workers have near-zero cold starts but aren't Node, so Express/Mongoose would need a rewrite.

**Q85 ★★. Can you promise zero cold starts on a free plan?**
No. I can promise no multi-minute sleep and fast warm responses; the first request after a long idle still starts an instance and connects to the database. A guaranteed always-on backend costs money. I didn't add fake keep-alive pings.

**Q86 ★★. How do the frontend and backend connect in production?**
The frontend build gets `VITE_API_URL` (API base including `/api`); the API gets `CLIENT_ORIGINS` listing the frontend origin for CORS. Both are baked at build/deploy time, so changing them requires a redeploy.

**Q87 ★★. Why does `client/vercel.json` rewrite everything to `index.html`?**
It's a single-page app with client-side routing: opening `/board` directly asks the host for a file that doesn't exist; the rewrite serves `index.html` and React Router renders the right page.

**Q88 ★★. What would you check if registration fails only in production?**
Browser console: CORS error → `CLIENT_ORIGINS` wrong or not redeployed. Network tab: request going to the wrong URL → `VITE_API_URL` not set at build time. Function logs: `DB_UNAVAILABLE` → Atlas IP allow-list, URI, paused cluster. `/api/health`: `db`.

**Q89 ★★★. How do you manage secrets?**
Environment variables in the platform dashboard; `.env` git-ignored; `.env.example` placeholders; production refuses a short `JWT_SECRET`; different secrets per environment. Rotating `JWT_SECRET` signs everyone out, which is acceptable. A vault/secret manager and rotation policy are future work.

**Q90 ★★★. What does your CI/CD look like?**
There isn't any beyond the platform's deploy-on-push. I'd add GitHub Actions: install, run frontend and backend tests (MongoDB service container), build, audit; and gate merges on it.

## 14.13 Testing

**Q91 ★. What did you test and with what?**
Vitest everywhere; Supertest + real MongoDB for the API; Testing Library + jsdom for components; plus a Selenium/Firefox E2E script and axe-core audits.

**Q92 ★★. Why use a real database instead of mocks?**
Most of the risk is in queries, indexes, validation, unique constraints and aggregation: mocks would test my assumptions, not MongoDB. The unique-email conflict, `$facet` results and sort behaviour (undated last) are things only a real server proves. Cost: tests need a MongoDB, and suites share a database so files run serially.

**Q93 ★★. How do you test authorization and isolation?**
Two users; Alice creates a task; Bob attempts GET/PATCH/status/DELETE by id and gets 404, then the test confirms the document is unchanged/still exists; lists, categories, analytics and activity for Bob contain only Bob's data; sending `user` in a body is rejected; NoSQL operators are rejected.

**Q94 ★★. How do you test token expiry and forgery?**
Sign tokens in the test: expired (`expiresIn: -10`) → `TOKEN_EXPIRED`; signed with another secret → 401; an unsigned `alg:none` token → 401; valid token for a deleted user → 401; old token after password change → 401.

**Q95 ★★. What did the tests find that you didn't expect?**
The revocation timing bug (token issued within the last second survived a password change) and the "undated tasks sorted first" behaviour; the browser test found the post-login redirect issue; axe found contrast and accessible-name problems.

**Q96 ★★★. A test passes but the feature is broken in the browser. How?**
Unit tests mock boundaries. That's why the E2E run exists: it caught a routing race no unit test did. I also verified DnD persistence by reading the database via API after the drop. And I'm explicit about gaps: synthetic drag events, Firefox only.

**Q97 ★★★. How would you test concurrency/race conditions?**
Fire parallel requests (`Promise.all`) at the same endpoint: duplicate registration (expect exactly one 201), simultaneous status changes (last write wins; with a version field I'd expect a 409 on stale writes). Only the duplicate-email behaviour is guaranteed today.

## 14.14 Problem-solving

**Q98 ★★. A user says "my task due today shows as overdue/tomorrow". Diagnose.**
Likely a time-zone bug. Cause options: due dates stored as instants shifted by offset, or "today" computed in UTC. TaskMate stores `YYYY-MM-DD` as UTC midnight and compares against "today" computed with the user's IANA zone (`tz` query param). I'd reproduce with the user's time zone and check `analytics/summary?tz=…`.

**Q99 ★★. The dashboard is slow for one heavy user. Steps?**
Check which query is slow (log duration/`explain`), confirm `{user,…}` index use, check document count, then cache or precompute; compare against payload size and network.

**Q100 ★★★. Users report being logged out randomly. Possible causes?**
Token expiry (7 d, no refresh), `JWT_SECRET` changed between deploys/instances (different values per environment), password change on another device (`tokenVersion`), `localStorage` cleared, or clock skew (unlikely with HS256 server-side `exp`). Check the error code in the 401 response: `TOKEN_EXPIRED` vs `TOKEN_REVOKED` vs `UNAUTHORIZED`.

**Q101 ★★★. A search for "(draft" returns an error. Why can't that happen?**
User input is escaped before use in `$regex`, so regex metacharacters are literal. A test searches `(draft)` and `.*`. Without escaping you'd get invalid-regex errors or catastrophic-backtracking risks.

**Q102 ★★. The calendar misses tasks on the last day of the visible range. Cause?**
Inclusive vs exclusive bounds: `dueTo` is inclusive (`$lte`) in the filter, and the calendar sends the last visible date, so the last cell is included.

**Q103 ★★★. How would you debug "drag-and-drop works but resets on refresh"?**
Check the Network tab for the `PATCH /tasks/:id/status` call: not sent (drop handler not firing), failing (rollback toast), or succeeding but data fetch ignoring it. My E2E test checks persistence by reading the API after the drop, which would catch it.

## 14.15 System design

**Q104 ★★★. How would you implement real-time collaboration?**
Shared task lists need a sharing model first (workspaces/members, authorization by membership instead of single owner). For real-time: WebSockets (Socket.IO or native) with rooms per list; publish change events after successful writes; clients apply patches. Scaling WebSockets across instances needs a pub/sub backbone (Redis). Conflicts: start with last-write-wins plus version numbers (reject stale edits); CRDT/OT only for collaborative text editing. Serverless platforms aren't a good fit for long-lived sockets, so use a managed realtime service or a separate Node service.

**Q105 ★★★. How would you introduce Redis?**
(1) Shared rate limiting (`rate-limit-redis`) so limits are global; (2) short-TTL cache for `analytics/summary` keyed by user id and invalidated on task writes; (3) pub/sub for real-time; (4) optionally a token denylist for single-session logout. Keep MongoDB as the source of truth; treat Redis as disposable.

**Q106 ★★★. How would you migrate to PostgreSQL?**
Tables `users`, `tasks`, `activities` (FKs and `ON DELETE` rules); tags → `task_tags` join table or `text[]`; `priority`/`status` as enums/checks; `due_date` as `date` (a natural fit for calendar dates). Move queries inside the **service layer** (the seam I designed): replace Mongoose calls with SQL/ORM calls behind the same function signatures; controllers and routes don't change. Replace `$facet` with `GROUP BY`/`FILTER`; the unique email becomes a unique constraint. Migrate data with an ETL script, run dual writes or a short freeze, verify with the existing integration tests (they test HTTP behaviour, so they'd transfer).

**Q107 ★★★. Design reminders/notifications for due tasks.**
A scheduler (cron/queue) finds tasks due soon per user (index on `{dueDate, status}` helps) and enqueues notifications; workers send email/push; store user notification preferences and a sent-log to avoid duplicates (idempotency key per task+date). Time zones matter: store each user's time zone and send relative to it.

**Q108 ★★★. Support recurring tasks?**
Store a recurrence rule (RRULE) on a template; generate the next instance when one completes, or materialise a rolling window of instances via a job. Avoid generating infinite instances; keep instances as normal tasks linked to the series for edit-this/edit-all semantics.

**Q109 ★★★. Offline support?**
Service worker + IndexedDB queue of mutations, replayed when online; client-generated ids and a version/timestamp per task to detect conflicts; show sync state in the UI. Optimistic updates (already used on the board) become the default pattern.

**Q110 ★★★. Design this for 100,000 users.**
Atlas dedicated cluster with replicas; cursor pagination; verified indexes; precomputed daily stats via background jobs; Redis for rate limits/caching; CDN for the SPA; observability (structured logs, metrics, tracing, alerting); refresh-token auth; email verification/reset; rate limiting at the edge; CI/CD with staging; load/chaos testing; backups and restore drills.

**Q111 ★★★. Add teams and permissions.**
Introduce `Workspace` and `Membership {user, workspace, role}`; tasks belong to a workspace with `createdBy`; authorization middleware resolves membership and role for the workspace in the URL; queries scope by `workspace` instead of `user`; indexes become `{workspace, …}`. The principle in this codebase (scope every query by the authorising entity) stays the same.

**Q112 ★★★. Challenge: "your 404-instead-of-403 hides bugs." Defend or concede.**
Defend with nuance: for resources that are strictly private, 404 avoids confirming existence (prevents enumeration of other users' ids) and it's what many APIs (e.g. GitHub for private repos) do. The cost is debugging clarity, mitigated by logs on the server side. If resources could be shared, 403 for "exists but forbidden" becomes meaningful.

**Q113 ★★★. Challenge: "localStorage tokens are insecure; why not cookies?"**
I agree they're more exposed to XSS. I chose Bearer tokens because the SPA and API are on different origins on free hosting, which makes cross-site cookies (`SameSite=None`, credentialed CORS, third-party cookie blocking) fragile; the app has no third-party scripts, and React escapes output. For a production product handling sensitive data I'd use a short-lived access token in memory plus a refresh token in an httpOnly, Secure, SameSite cookie, and add a CSP.

**Q114 ★★★. Challenge: "Why not use an ORM-agnostic repository layer?"**
It would improve portability, but with one datastore and a small codebase, services + Mongoose models are the pragmatic boundary; adding another abstraction now would be speculative. If a second store appeared, I'd extract repository functions from `taskService` (they're already isolated).

**Q115 ★★★. Challenge: "Your tests use one shared DB and run serially. Isn't that a smell?"**
It's a deliberate trade-off for simplicity: tests create unique users/emails, so they don't collide, and the DB is dropped at the end. Serial runs cost speed (a few seconds for 69 tests here). To parallelise I'd give each test file its own database name.


## 14.16 Frontend redesign: CSS 3D, motion and performance

**Q116 ★. Why CSS 3D instead of Three.js / WebGL for the landing page?**
The thing being showcased is the real interface, which is DOM: text, buttons, shadows. CSS 3D transforms put those actual elements in 3D with crisp, selectable text, no texture-baking step, no extra dependency (Three.js is several hundred kB) and no WebGL context to manage on weak devices. The trade-offs: no lighting or real shadows (they're approximated with box-shadows), and heavy 3D trees are expensive on CPU-only renderers. I'd reach for WebGL only for something DOM can't do, like rendering thousands of objects.

**Q117 ★★. Explain `perspective`, `preserve-3d` and `translateZ`.**
`perspective` on a parent sets the viewing distance, so nearer things look larger. `transform-style: preserve-3d` makes an element's children share one 3D space instead of being flattened onto its plane. `translateZ` moves a child toward or away from the viewer. The hero is a perspective parent (1900 px), a preserve-3d group that tilts, and layers at z = 0, 90, 130 and 150. When the group rotates, layers at different depths move by different amounts: parallax.

**Q118 ★★★. Your 3D suddenly looks flat. What do you check?**
Any ancestor that forces flattening: `overflow` other than `visible`, `opacity < 1`, `filter`, `clip-path`, `mask`, `mix-blend-mode`. Those make the browser composite the subtree as one flat surface, so children lose their depth. I use `overflow-x: clip` on the page root (it doesn't create a scroll container, so `position: sticky` still works) and keep `overflow: hidden` only on leaf elements like the window frames.

**Q119 ★★. How does the pointer tilt work?**
A passive `pointermove` listener normalises the pointer to -0.5…0.5 and writes it into Motion values; `useSpring` smooths them (so the scene eases rather than snaps), and `useTransform` maps them to `rotateX/rotateY` for the group and to opposing x/y offsets for the floating layers (different amounts per layer, for parallax). It is only enabled on fine-pointer devices at desktop width; elsewhere the stage is statically tilted. Motion values update the DOM directly, bypassing React re-renders, which matters at pointer-event frequency.

**Q120 ★★. How does the scroll-driven product story work?**
A section 360vh tall contains a `position: sticky; height: 100dvh` stage. `useScroll({ target, offset: ["start start", "end end"] })` gives progress 0 to 1 through the section; `useTransform` maps ranges of it to values: the window rotates from 24° and scales from 0.84 to 1 in the first 16 %, then it stays flat while three chapters cross-fade, and in the Board chapter one card's x-offset is a direct function of progress. It's declarative: scroll position in, transforms out, no scroll listeners in my code.

**Q121 ★★. Why Motion instead of CSS only, GSAP or react-spring?**
CSS can't animate unmounting (React removes the node at once), can't do shared-layout transitions, and has no scroll-linked values with springs. Motion's API is React-native (`AnimatePresence`, `layoutId`, `useScroll`) and MIT-licensed. GSAP has licensing terms to check for commercial use, and react-spring lacks built-in layout/presence animation. I kept CSS for what CSS does well: button press, the completion tick, shimmer, floating, and the theme cross-fade.

**Q122 ★★. What is `LazyMotion` and why use it?**
`LazyMotion` lets you ship the animation *components* (`m.div`) with no feature code and load the features asynchronously. I load `domMax` (animations, gestures, layout animation; 65 kB / 21 kB gzip) after first paint, keeping it off the critical path. If it were slow to load, the UI would simply render without animation: nothing depends on it for function.

**Q123 ★★★. How do exit animations work, and what's the `ref` catch?**
React unmounts a removed child immediately. `AnimatePresence` keeps the removed child in the tree until its `exit` animation finishes. With `mode="popLayout"` the exiting item is taken out of the layout flow so siblings glide into place; to measure it, Motion needs the child's DOM ref. In React 19 `ref` is an ordinary prop, so `TaskRow` accepts `ref` and passes it to its `m.li`. The animated owner has to be the component that conditionally renders (I put `AnimatePresence` in `TaskEditorProvider`, `useTaskActions` and the toast provider).

**Q124 ★★★. Why isn't the Kanban's draggable element a motion component?**
Motion treats `onDragStart`/`onDrag`/`onDragEnd` as its *own* pan-gesture callbacks (with different arguments), not native `DragEvent`s, so putting native HTML5 DnD on a motion element breaks it. The outer `<li draggable>` is plain and handles native events; the inner card face is `m.div` with `layoutId`, which animates between columns when the status changes. The DnD logic, optimistic update and rollback are unchanged, and the browser E2E still verifies persistence after a drop.

**Q125 ★★. What is a layout animation (FLIP)?**
First, Last, Invert, Play: measure an element's box before and after a layout change, apply a transform that visually inverts the difference, then animate the transform to identity. It animates `transform` (cheap) instead of `top/left/width/height` (which force layout every frame). `layout`/`layoutId` in Motion automate it, including across different parents, which is how a card glides from one column to another.

**Q126 ★★. Springs vs fixed-duration tweens?**
A spring is defined by stiffness and damping, not duration, and preserves velocity if interrupted: a card dragged away mid-animation continues naturally. That makes direct-manipulation motion feel physical. I use springs for movement the user triggers and short eased tweens for fades. They're also easier to keep consistent: the app has two spring presets.

**Q127 ★★. How do you respect reduced-motion preferences?**
`MotionConfig reducedMotion="user"` disables transform/layout animation app-wide; a global CSS media query collapses CSS animation/transition durations; `AnimatedNumber` shows the final value; the landing page picks the light tier (no sticky stage, no scroll maths, no tilt); and `scroll-behavior` returns to `auto`. I verified the landing behaviour by launching Firefox with the reduced-motion preference and checking that the sticky stage disappears and headline transforms are `none`.

**Q128 ★★. Why choose the landing tier with media queries and `useSyncExternalStore`?**
The choice must be made before rendering expensive work and must follow the environment changing (rotate a tablet, toggle the OS setting). `useMedia` subscribes to `matchMedia` via `useSyncExternalStore`, the React-recommended way to read an external mutable source without tearing, and re-renders only when the boolean flips.

**Q129 ★★★. How did you prevent layout shift, and how did you verify it?**
Placeholders reserve space: `FitBox` reserves the scaled height before measuring; skeletons mimic real rows, figures and board columns; images aren't used (so no unsized images); fonts are bundled. To verify, I compared the vertical positions of the page's section anchors 0.7 s and 4 s after load: identical. I couldn't use the Layout Instability API (Firefox doesn't implement it), so that's a proxy, not a CLS score, and fonts using `font-display: swap` can still cause small text reflow.

**Q130 ★★★. Which CSS properties are cheap to animate, and what does `will-change` do?**
Animating `transform` and `opacity` can usually be handled by the compositor without re-layout or re-paint. Animating `width`, `top`, `box-shadow` etc. triggers layout or paint each frame. `will-change: transform` tells the browser to promote the element to its own layer ahead of time, speeding scrolling but using memory; hence I apply it to just two animated groups, not broadly.

**Q131 ★★★. Walk me through a performance investigation you did.**
Symptom: scripted scrolling on the landing page showed a 95th-percentile frame time of 130+ ms. I first calibrated: a plain page scrolled at 17 ms in that environment. Then I profiled per section (hero, story, footer) and found the hero and the story were the costly regions. I isolated causes by disabling things: idle float animations cost ~15 ms; hiding the 3D stage returned the hero to 16.7 ms. Fixes: lighter shadows, no backdrop blur on the nav, layer promotion on two groups, `visibility: hidden` for faded-out story screens, pausing idle animations while scrolling, a cheaper hero scroll link, a flat story after entry. Story median went 66.9 → 17.0 ms, hero 82.8 → 33.2 ms.

**Q132 ★★★. So does it run at 60 fps?**
I can only say what I measured: on a CPU-only software renderer, the story and the rest of the page hold ~60 fps (median) after the optimisations while the 3D hero sits near 30 fps. I didn't have a real integrated GPU, a Chrome performance trace, or Lighthouse available, so I can't claim 60 fps on target hardware. A GPU compositor typically handles these transform/opacity layers far better, but "typically" isn't measured. The plan: test on a real low-end laptop, record a Performance trace, and if the hero is heavy, reduce layers or drop `preserve-3d`.

**Q133 ★★. How did you split the bundle, and what went wrong with charts?**
Route-level `React.lazy` for the landing page and Analytics; `LazyMotion` for animation features. A manual Vite chunk rule that grouped Recharts and its dependencies into `charts` backfired: the entry bundle imported two helpers from that chunk, so `index.html` carried a `modulepreload` for all 436 kB. Removing the rule let the bundler keep charts behind the dynamic import; the critical path fell to about 167 kB gzip. Lesson: verify the *built* `index.html`, not just chunk sizes.

**Q134 ★★. The landing page shows tasks that don't exist. Isn't that misleading?**
It's a marketing visual for visitors who have no data, built from the real components so it matches the product, and it's labelled "Sample data shown. Your own tasks appear when you sign in." Inside the app, all data comes from the API; nothing is hard-coded or mocked, which the E2E run checks (e.g., dashboard totals equal the API's).

**Q135 ★★. How did you keep a heavily animated page accessible?**
Decorative previews are `aria-hidden` *and* `inert` (an axe audit showed `aria-hidden` alone leaves focusable controls inside); the product story has real text in headings and paragraphs; the scroll-lit sentence has a normally-coloured base copy with an `aria-hidden` overlay, so contrast holds at rest; reduced motion gets a static layout; links and buttons are real elements with visible focus; and I ran axe on the page at top and bottom in both themes: 0 violations. Automated checks don't replace screen-reader testing, which I haven't done.

**Q136 ★★★. A recruiter opens it on a slow laptop. What happens?**
Wide screens get the rich tier regardless of GPU, because media queries can't detect GPU power. On a weak machine the hero may stutter. Mitigations I'd add if measurements demanded: a lighter tier via `navigator.hardwareConcurrency`/`deviceMemory` heuristics, or an idle-time frame-rate probe that downgrades the tier, plus fewer 3D layers. Everything functional works regardless; only the showpiece degrades.

**Q137 ★★. How does the theme cross-fade work, and what's the catch?**
Switching adds a `theme-anim` class to `<html>` for ~0.3 s; a CSS rule applies colour/background/border/shadow transitions to all elements, then the class is removed. The catch is it uses `!important` and overrides other transitions during that window; keeping it brief avoids visible side effects. It's disabled by the reduced-motion rule.

**Q138 ★★★. Why did the dashboard move from `/` to `/dashboard`?**
`/` became the public landing page. A `Home` gate renders the lazy landing page for visitors and redirects signed-in users to `/dashboard`, so existing habits and bookmarks to `/` still land people on the dashboard. `GuestRoute`'s default redirect and the nav changed accordingly; the original 69 frontend tests still pass unchanged.

**Q139 ★★. What did the redesign change in the backend?**
One additive thing: `GET /api/activity` gained `page`/`limit` and a `meta` block so the new Activity screen can show full history. The default (first 15, `data` array) is unchanged, so old clients and tests still work. It has two new tests. Schemas, auth, security middleware and every other endpoint are untouched.

**Q140 ★★★. What happens if the Motion feature bundle fails to load?**
`m` components render as ordinary elements; `initial` styles apply but nothing animates; exit animations don't run and elements unmount immediately. The app stays fully functional. That's the benefit of treating animation as progressive enhancement and keeping behaviour (drag-and-drop persistence, optimistic updates) in application code.

**Q141 ★★. How is the global `N` shortcut implemented safely?**
A `keydown` listener on `document` ignores the event if a modifier is held, or if the target is an input/textarea/select/contenteditable or inside a dialog, so typing "n" in a field never opens the form. It calls `preventDefault()` only when it acts. The shortcut is announced in the sidebar button's tooltip.

**Q142 ★★★. How do you test animation and visual design?**
Unit tests assert behaviour, not pixels: `AnimatedNumber` reaches its final value, `useMedia` reacts to changes, the landing page renders its links and text equivalents (with jsdom lacking observers, I stub them). The browser run checks that interactions still persist data and that layout doesn't overflow at several widths; axe checks accessibility. What's *not* covered: automated visual-regression screenshots and cross-browser rendering. I'd add Playwright screenshot diffs for key screens in both themes.

**Q143 ★★★. Challenge: "A 3D landing page for a to-do app is style over substance."**
Fair challenge. The landing page exists to communicate quality quickly to someone who has ten seconds, and every 3D element is the actual product UI, not decoration. Substance is protected by restraint: inside the app, motion is limited to small, functional cues (enter/exit, drag settle, numbers), nothing blocks interaction, reduced motion is honoured, and heavy visuals are lazy-loaded so they cost signed-in users nothing. The cost I accepted is complexity (a rich and a light tier) and performance risk on weak hardware, which I measured where I could and disclosed where I couldn't.

**Q144 ★★★. Challenge: "Why did you add a dependency for animation when CSS could do most of it?"**
CSS does cover a lot, and I used it for press feedback, the tick, shimmer, floating and theme fade. But exit animations on unmount, shared-layout transitions (sidebar pill, board cards), and scroll-linked springs would need hand-rolled FLIP code and fragile timing hacks in React. One well-maintained, MIT-licensed library whose engine is lazy-loaded (≈21 kB gzip after first paint, plus 12 kB core on the critical path) is a defensible trade for that, and the app still works if it fails to load.



---

# 15. Explaining the project in interviews

These are written to be spoken, not recited. Make them yours: change the wording, drop what doesn't fit the question, and only claim what you can explain.

## 15.1 The 30-second version

"TaskMate is a task manager I built end to end: React on the front, an Express API, MongoDB, and JWT auth. You can manage tasks as a list, a Kanban board or a calendar, and the dashboard and analytics are calculated from the real data. What I focused on was the backend being correct, so every query is scoped to the logged-in user, input is validated, and I tested it against a real database."

## 15.2 The 60-second version

"TaskMate is a personal task manager. The front end is React with Vite and Tailwind. The back end is an Express REST API with MongoDB through Mongoose. Users sign up, log in with JWTs, and each person can only ever see their own tasks, because every query includes the user id from the verified token. There's a Kanban board where drag-and-drop saves straight to the database, a calendar, search and filters, and an analytics page built from aggregation queries. I wrote about 145 automated tests, including ones that try to access another user's task, and I ran the app in a real browser to catch things unit tests miss. I found real bugs that way, like a session-revocation hole after a password change, which I fixed with a token version."

## 15.3 The 2-minute technical explanation

"The problem was a simple one, a personal to-do app, but I wanted to build it the way I'd build something real. The front end is a React SPA with React Router. Server data is fetched per page with a small hook that ignores stale responses, and filters live in the URL so they're shareable.

The API is layered: routes, thin controllers, services for the logic, and Mongoose models. Authentication is a JWT signed with HS256; the middleware verifies it, loads the user, and checks a token version so changing your password invalidates old sessions. Authorization is by construction: services always query with the user id from the token, so someone else's task is just a 404.

Input goes through strict Zod schemas, which also blocks mass assignment and NoSQL operators. Errors flow through one handler that gives clients a stable code and message and never leaks stack traces.

On the data side, due dates are calendar dates stored as UTC midnight, and 'today' is computed in the user's time zone, so deadlines don't shift. The dashboard numbers come from a single \$facet aggregation. For hosting I deliberately avoided a free server that sleeps for a minute, and deployed the API as serverless functions with a cached database connection. I'd be upfront that cold starts aren't zero.

I tested it with Vitest and Supertest against a real MongoDB, plus a browser run and an accessibility audit."

## 15.4 The 5-minute architecture walkthrough

Use the diagrams in section 2 as a mental map and speak in this order:

1. **Shape (30 s).** Browser SPA, Express API, MongoDB. Two deployables, one JSON contract.
2. **Request path (60 s).** Take one request, e.g. completing a task: axios adds the Bearer token → Express runs helmet, CORS, JSON parsing → rate limiter → `protect` (signature, expiry, load user, token version) → validation (strict Zod) → controller → service does `findOne({_id, user})`, updates status and `completedAt`, saves, logs activity → response; any failure goes to the central error handler.
3. **Data model (45 s).** Users, Tasks, Activity; tasks reference users; compound indexes all start with `user`; `priorityRank` so priority sorts correctly; unique email index as the real duplicate guard.
4. **Security (60 s).** Identity only from the token; ownership in the query; 404 not 403; bcrypt with a dummy compare against timing leaks; algorithm pinned; token version for revocation; strict schemas; rate limits (honest caveat: per instance on serverless); the localStorage-token trade-off and what I'd do for production.
5. **Frontend (45 s).** Page-level fetching with `useAsync`, a `version` counter for refresh, URL-based filters, optimistic board updates with rollback, lazy-loaded charts, tokens-based theming with dark mode.
6. **Deployment and limits (30 s).** Static frontend on a CDN, API as Vercel functions, Atlas M0; why not Render's free tier; cold starts reduced but not eliminated; what I haven't measured.
7. **Testing and quality (30 s).** Real-database integration tests, E2E in a browser, axe audit, and the bugs they found.

## 15.5 Resume-based explanation ("Tell me about the project on your resume")

"It's a full-stack task manager. I picked the stack on purpose, React and Node/Express with MongoDB, so I could own the whole path from the UI to the database. Three things I'd point out: first, authorization, where every data access is scoped by the authenticated user and I wrote tests that attack it; second, correctness details like time zones and revoking sessions on a password change; and third, verification, where I ran the production build in a real browser and found bugs that unit tests didn't. Happy to go deeper on whichever one you're curious about."

## 15.6 Technical deep-dive prompts and how to steer them

- *"How does auth work?"* → section 6; mention `v`, `sub`, HS256 pinned, expiry, revocation, and the storage trade-off.
- *"How do you prevent one user seeing another's data?"* → `getOwned`, 404 not 403, isolation tests.
- *"Scaling?"* → stateless, indexes, the connection-count caveat, Redis for shared limits, measure first.
- *"A bug you hit?"* → pick one: tokenVersion, undated sort, redirect race, `$match` inside `$facet`, or `autoIndex` in production.
- *"What would you improve?"* → refresh tokens + httpOnly cookie, CSP, shared rate limiting, TypeScript, React Query, OpenAPI, CI.
- *If you don't know:* say "I didn't build/measure that; here's how I'd find out." That is a strong answer, and it is true.

---

# 16. Honest resume description

Each bullet below is backed by something implemented **and** verified in this build. Adjust numbers only if you re-run the tests.

- Built **TaskMate**, a full-stack task manager (React 19, Vite, Tailwind, Express, MongoDB/Mongoose) with JWT authentication, bcrypt password hashing, Kanban board with drag-and-drop persisted to the database, calendar views, search/filter/sort with pagination, and analytics computed from live data.
- Designed a **secure REST API**: validated input with strict Zod schemas, per-user data isolation enforced in every query, a central error handler with a stable error contract, rate limiting, Helmet, CORS allow-list, and **session revocation via a token-version claim** after password changes.
- Modelled MongoDB schemas with compound indexes matching query shapes, a `$facet` aggregation for dashboard metrics, and **time-zone-correct date handling** (calendar dates stored as UTC midnight; "today" computed per user).
- Wrote **146 automated tests** (69 backend integration tests against a real MongoDB with Supertest; 77 frontend tests with Vitest/Testing Library) and verified the production build with a 38-check headless-browser run and axe-core accessibility audits (0 WCAG A/AA violations across 11 views in each of light and dark themes); fixed several defects found through that process.
- Redesigned the UI as a native-macOS-style application with a CSS-3D landing page (perspective layers, pointer tilt, a scroll-driven product story built with `useScroll`/`useTransform`), spring-based motion (`AnimatePresence`, shared-layout transitions, animated numbers), skeleton loading, and a lightweight tier for phones and reduced-motion users; profiled scroll frame times section by section and cut the worst-case 95th percentile from 216 ms to 51 ms on a CPU-only renderer, with the lazy-loaded landing page and charts keeping the critical path near 167 kB gzip.
- Built an accessible, responsive UI with an in-house design system (light/dark themes via design tokens, focus-trapped modals, optimistic updates with rollback, retry-with-backoff for idempotent requests) and prepared a serverless deployment (Vercel + MongoDB Atlas) with documented cold-start trade-offs.

**Do not claim:** deployed users, uptime, 60 fps on real devices (frame times were measured only on a CPU-only renderer), scalability figures, CI/CD, "production" usage, or real-time features. None of those exist. If you deploy it, you can then add the live URL.

---

# 17. Future improvements

## Already implemented

JWT auth with revocation on password change; bcrypt hashing; strict validation; per-user isolation with tests; centralized errors; rate limiting (per instance); Helmet and CORS allow-list; CSS-3D landing page, motion system, Activity history page, collapsible sidebar, skeleton loading; cached DB connection and pool; compound indexes; pagination; `$facet` analytics; optimistic Kanban with rollback; retry for idempotent GETs; health endpoint; code-split charts; light/dark themes; accessible modal/menu patterns; 146 automated tests; browser E2E and axe audits; seed script; documentation.

## Possible future enhancements

**Security**
- Refresh tokens in httpOnly cookies and short-lived access tokens; Content-Security-Policy on the frontend host
- Email verification, password reset, optional 2FA; account lockout and shared (Redis) rate limiting
- Security headers audit on the SPA; dependency scanning in CI; secret rotation

**Product**
- Subtasks, recurring tasks, reminders/notifications, attachments
- In-column ordering on the Kanban board; keyboard shortcuts; bulk actions
- Sharing/teams with roles; comments; real-time collaboration (WebSockets + shared store)
- Export/import (CSV/JSON); account deletion

**Engineering**
- TypeScript throughout; shared validation package; OpenAPI generated from Zod
- React Query (or similar) for caching and background refresh
- GitHub Actions CI (tests with a MongoDB service, build, audit)
- Structured logging with request ids; error tracking; metrics and alerts
- `explain()`-verified indexes; text/Atlas Search; cursor pagination; precomputed analytics
- Load tests and real cold-start measurements on the chosen host
- Concurrency control (version field → 409 on stale updates)
- Cross-browser and real-device testing; screen-reader pass
