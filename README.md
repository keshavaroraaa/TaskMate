# TaskMate

A full-stack personal task manager: React + Vite + Tailwind on the front, Express + Mongoose + MongoDB on the back, JWT authentication, Kanban board, calendar, filtering, and analytics computed from real data.

**Start with [`START-HERE.md`](./START-HERE.md)** for setup and free deployment.
**Read [`INTERVIEW-PREPARATION.md`](./INTERVIEW-PREPARATION.md)** to understand and defend every technical decision (144 interview questions, including CSS 3D, motion and performance).
**See [`DESIGN-CHANGELOG.md`](./DESIGN-CHANGELOG.md)** for what the visual redesign changed, what it cost, and what was and wasn't verified.

```
taskmate/
├─ client/   React SPA (Vite, Tailwind, React Router, Recharts)
├─ server/   REST API (Express, Mongoose, JWT, Zod) + tests + seed script
├─ qa/       optional browser / accessibility audit scripts
├─ START-HERE.md
├─ INTERVIEW-PREPARATION.md
└─ DESIGN-CHANGELOG.md
```

## Quick start

```bash
npm run install:all            # installs server and client dependencies
cp server/.env.example server/.env   # then fill in MONGODB_URI and JWT_SECRET
npm run seed                   # optional demo data: demo@taskmate.dev / Demo1234
npm run dev:server             # terminal 1: API on http://localhost:5000
npm run dev:client             # terminal 2: app on http://localhost:5173 (landing page at /, app at /dashboard)
```

## Tests

```bash
# backend tests need a real MongoDB; point them at a throwaway database
TEST_MONGODB_URI="mongodb://127.0.0.1:27017/taskmate_test" npm --prefix server test
npm --prefix client test       # frontend tests (no database needed)
```

## Demo account

After `npm run seed`: **demo@taskmate.dev** / **Demo1234** (the seed script resets this account each time it runs).
