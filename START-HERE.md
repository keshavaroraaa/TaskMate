# TaskMate — Local Setup and Free Deployment Guide

This guide assumes you are a beginner. Every command says **where** to run it. Commands are shown for macOS/Linux, with the Windows (PowerShell) version where it differs.

**What you will end up with:** TaskMate running on your computer, and then (optionally) live on the internet using free plans.

> **Honesty note.** Everything below about running locally was tested while building this project. The *deployment* steps (Vercel, MongoDB Atlas) follow each provider's documented flow, but I could not create accounts or deploy from the build environment, so **deployment itself was not executed here**. Where a provider's current policy matters, this guide tells you what to double-check. Free-tier policies change; always trust the provider's pricing page over this document.

> **What changed in this version.** The interface was redesigned (see `DESIGN-CHANGELOG.md`): a public 3D landing page at `/`, a macOS-style app window, motion throughout, and an Activity history page. The app now lives under `/dashboard` instead of `/`. Setup and deployment steps are otherwise unchanged; `npm install` in `client/` adds one new dependency (`motion`).

---

## PART A — Prerequisites

You need five things.

| Tool | Why | How to get it |
|---|---|---|
| **Node.js 18 or newer** (20 or 22 recommended) | Runs the backend and builds the frontend | https://nodejs.org → download the **LTS** installer and run it |
| **npm** | Installs libraries | Comes with Node.js |
| **Git** | Needed for deployment (to push code to GitHub) | https://git-scm.com/downloads |
| **A MongoDB Atlas account** | Free cloud database | https://www.mongodb.com/cloud/atlas/register |
| **A code editor** | To open and edit files | https://code.visualstudio.com |

Check the installs. Open a terminal (macOS: *Terminal*; Windows: *PowerShell*) and run:

```bash
node -v    # should print v18.x or higher, e.g. v22.11.0
npm -v     # should print a number, e.g. 10.9.0
git --version
```

If a command says "not found", close and reopen the terminal, or reinstall that tool.

You will also need a **GitHub account** (https://github.com) and a **Vercel account** (https://vercel.com, choose "Continue with GitHub") for Part C.

---

## PART B — Running locally

### Step 1. Extract the ZIP

Unzip `TaskMate-Full-Stack.zip`. You get a folder called `taskmate` containing `client/`, `server/`, `qa/`, and the two guide files.

### Step 2. Open the project

Open VS Code → **File → Open Folder…** → choose the `taskmate` folder. Open the built-in terminal with **Terminal → New Terminal**. All commands below start from this folder (the "project root") unless stated otherwise.

### Step 3. Install backend dependencies

```bash
cd server
npm install
cd ..
```

### Step 4. Install frontend dependencies

```bash
cd client
npm install
cd ..
```

(Shortcut from the project root: `npm run install:all` does both.)

### Step 5. Create the MongoDB Atlas database

1. Sign in at https://cloud.mongodb.com.
2. Create a project (any name), then click **Create** (or **Build a Database**) and choose the **free "M0"** tier. Pick the region closest to you. Click **Create**.
3. A "Security Quickstart" appears. If not, use the left menu in the next step.

### Step 6. Configure database access

You must do **two** things or the server cannot connect.

**a) Create a database user** — *Security → Database Access → Add New Database User*
- Authentication method: **Password**
- Username: e.g. `taskmate`
- Password: click **Autogenerate Secure Password** and **copy it somewhere**.
  Prefer letters and numbers. If the password contains symbols like `@ : / ?`, you must URL-encode them in the connection string (see Troubleshooting).
- Built-in role: **Read and write to any database** → *Add User*.

**b) Allow your IP address** — *Security → Network Access → Add IP Address*
- For local development choose **Add Current IP Address**.
- (For deployment you will later need *Allow access from anywhere* — see Part C.)

**c) Get the connection string** — *Database → Connect → Drivers*
Copy the string. It looks like:

```
mongodb+srv://taskmate:<password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority
```

Replace `<password>` with your real password, and **add a database name** right after `.net/`, like `taskmate`:

```
mongodb+srv://taskmate:YourPassword@cluster0.abcde.mongodb.net/taskmate?retryWrites=true&w=majority
```

### Step 7. Create the environment file

Environment variables keep secrets out of the code. The server reads them from `server/.env`, which is never committed to Git.

macOS/Linux, from the project root:
```bash
cp server/.env.example server/.env
```
Windows PowerShell:
```powershell
copy server\.env.example server\.env
```

### Step 8. Generate a secure JWT secret

The JWT secret signs login tokens. Anyone who knows it can forge logins, so it must be long and random. Run (any folder):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the long output.

Now open `server/.env` and fill it in:

```
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb+srv://taskmate:YourPassword@cluster0.abcde.mongodb.net/taskmate?retryWrites=true&w=majority
JWT_SECRET=<paste the long random string here>
JWT_EXPIRES_IN=7d
CLIENT_ORIGINS=http://localhost:5173
```

### Step 9. Frontend API URL (usually nothing to do)

Locally you do **not** need a frontend `.env`. The Vite dev server forwards every `/api/...` request to `http://localhost:5000`, so there is no CORS setup either. (`VITE_API_URL` is only used in production — Part C.)

If you changed `PORT` in step 8, tell the frontend where the API is:
macOS/Linux: `VITE_PROXY_TARGET=http://localhost:5001 npm run dev` (from `client/`).

### Step 10. (Optional) Load demo data

From the project root:
```bash
npm run seed
```
This creates **demo@taskmate.dev / Demo1234** with 22 realistic tasks whose dates are relative to today. Running it again resets that account. Skip it if you prefer a blank start.

### Step 11. Start the backend

Open a terminal **in `server/`**:
```bash
cd server
npm run dev
```
You should see:
```
[db] connected
[api] listening on :5000 (development)
```
Check it: open http://localhost:5000/api/health in a browser. You should see `"status":"ok"` and `"db":"connected"`. Leave this terminal running.

### Step 12. Start the frontend

Open a **second** terminal **in `client/`**:
```bash
cd client
npm run dev
```
It prints `Local: http://localhost:5173/`.

### Step 13. Open the app

Go to **http://localhost:5173**. Visitors see the **landing page** (a 3D product showcase that scrolls through the app's features). Click **Get started** to register or **Sign in** to log in. Signed-in users go straight to the dashboard at `/dashboard`.

### Step 14. Create an account and test everything

Click **Create an account** (or sign in with the demo account if you seeded). Then try this checklist:

- [ ] **Landing page** (signed out, at `/`): move the mouse over the hero (it tilts), scroll the page (the product window rotates into place and a board card travels across the columns), toggle the sun/moon icon, then click **Get started**.
- [ ] **Register**: wrong inputs show messages (short password, bad email); a valid form signs you in.
- [ ] **Dashboard**: greeting, counts, today's tasks, upcoming, recent activity. Empty accounts show an empty state.
- [ ] **New task** (sidebar button): create a task with a title, description, priority, due date, category, tags.
- [ ] **Tasks page**: search by title, filter by status / priority / category / deadline, change sorting, page through results.
- [ ] **Complete / reopen**: click the circle on a task.
- [ ] **Edit / delete**: click a task title to edit; use the `…` menu → Delete (confirmation appears).
- [ ] **Board**: drag a card to another column; refresh the page and confirm it stayed. Also try the arrows button on a card ("Move to…") — that is the keyboard- and touch-friendly way.
- [ ] **Calendar**: month and week views, previous/next/Today, click a day to see its tasks, "Add task" pre-fills that date.
- [ ] **Analytics**: trend chart (7/14/30 days), status and priority breakdowns.
- [ ] **Activity**: a day-grouped history of everything you did; **Load older activity** appears once there are more than 30 events.
- [ ] **Shortcuts and chrome**: press **N** (outside a text field) to open *New task*; collapse and expand the sidebar with the panel icon in the toolbar; flip the theme with the sun/moon icon in the toolbar.
- [ ] **Settings**: change your name/bio, switch Light/Dark/System, change your password (other devices are signed out), sign out.
- [ ] **Responsive**: shrink the browser window; the sidebar becomes a menu, and the landing page switches to a lighter layout with no scroll-driven 3D.
- [ ] **Reduced motion**: turn on your operating system's *Reduce motion* setting and reload; animations and the 3D scroll story are replaced by a static layout.

### Running the tests (optional)

```bash
# Frontend (no database needed) — from the project root
npm --prefix client test

# Backend — needs a MongoDB. Use a throwaway database name; it is DROPPED at the end of the run.
# macOS/Linux:
TEST_MONGODB_URI="mongodb+srv://taskmate:YourPassword@cluster0.abcde.mongodb.net/taskmate_test?retryWrites=true&w=majority" npm --prefix server test
# Windows PowerShell:
$env:TEST_MONGODB_URI="mongodb+srv://..."; npm --prefix server test
```
**Never** point `TEST_MONGODB_URI` at a database that holds data you care about.

### Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `Missing required environment variables: MONGODB_URI, JWT_SECRET` | `server/.env` doesn't exist or is empty. Redo step 7–8. The file must be named exactly `.env` (not `.env.txt`). |
| `[api] failed to start: ... ENOTFOUND` or `querySrv ECONNREFUSED` | Typo in the connection string, or no internet/DNS. Re-copy it from Atlas. |
| `Server selection timed out` / `ReplicaSetNoPrimary` | Your IP isn't allowed. Atlas → *Network Access* → add your current IP (home IPs change). |
| `bad auth : Authentication failed` | Wrong username/password in the string. If the password has special characters, URL-encode them (`@`→`%40`, `:`→`%3A`, `/`→`%2F`, `?`→`%3F`, `#`→`%23`) or create a new user with a simple password. |
| `EADDRINUSE: address already in use :::5000` | Something else uses port 5000. Stop it, or set `PORT=5001` in `server/.env` and use `VITE_PROXY_TARGET` (step 9). On macOS, AirPlay Receiver uses 5000 — turning it off or changing the port fixes it. |
| Browser shows "Can't reach the server" | The backend isn't running, or crashed. Check the first terminal. |
| Browser console: `Origin not allowed` / 403 | The page's address isn't in `CLIENT_ORIGINS`. Locally it must include `http://localhost:5173`. Restart the server after editing `.env`. |
| You are suddenly signed out | You changed `JWT_SECRET`, or changed your password on another device. Sign in again. |
| `npm install` fails with `EACCES` | Don't use `sudo`. Fix npm's permissions (https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally) or reinstall Node via the official installer. |
| Landing page animations feel choppy | The 3D showcase is the heaviest thing in the app. Close other heavy tabs, make sure hardware acceleration is enabled in your browser settings, or enable your OS *Reduce motion* setting to get the lightweight layout. Frame rate on integrated GPUs was not measured during development. |
| Landing page shows no motion at all | Either *Reduce motion* is on in your OS, or the window is narrower than 1024 px; both intentionally use the static layout. |
| `Cannot find module 'motion/react'` | Dependencies are out of date. Run `npm install` inside `client/` (the redesign added one new dependency, `motion`). |
| Blank white page | Open the browser console (F12). Usually the backend is down or `client` dependencies weren't installed. |
| `npm run dev` says "Unsupported engine" | Update Node.js to the current LTS. |

---

## PART C — Free deployment

### The architecture, and why

```
Browser ──► Vercel (static React app, global CDN)
   │
   └──────► Vercel Serverless Function (Express API, /api/*) ──► MongoDB Atlas (M0, free)
```

- **Frontend:** Vercel static hosting. Static files are served from a CDN and **do not sleep**.
- **Backend:** the same Express app, run as a **Vercel serverless function** (no code change: `server/api/index.js` exports the app).
- **Database:** MongoDB Atlas free tier.

### The cold-start truth (please read)

Your goal was an API that responds instantly even after long idle periods. Here is what I found when researching current free tiers:

| Option | Behaviour on the free plan | Verdict |
|---|---|---|
| **Render free web service** | Spins down after **15 minutes** without traffic; the next request takes roughly **30–60 seconds** while it restarts (several independent 2026 sources and Render's own docs agree). Paid instances remove spin-down. | **Rejected.** This is exactly the delay you want to avoid in front of a recruiter. |
| **Vercel serverless functions (Hobby)** | **No instance is kept running** and nothing "sleeps for minutes". Functions start on demand. A cold start (first request after idle) adds **roughly a second or so** in typical reports — often ~0.5–2.5 s for a Node function that connects to a database — then warm instances are reused. Reported figures vary by bundle size and region, so treat these as ballpark, not a guarantee. | **Chosen.** Delay is seconds, not a minute. |
| **Cloudflare Workers** | Genuinely near-zero cold start (isolates), but they are not Node.js: Express and the Mongoose driver are not a drop-in fit, so it would mean rewriting the backend and using a different database access approach. | Not chosen (a rewrite, and it would no longer match the stack you asked for). |

**What I can and can't promise:**

- ✅ **No multi-minute wake-up.** There is no sleeping server to wake.
- ❌ **Not literally zero cold start.** After a long idle period, the *first* API request still boots a function instance and opens a MongoDB connection. Expect it to be noticeably slower than later requests (budget a second or two; occasionally more). I **did not measure this on Vercel** — I could only measure locally (warm requests answered in about 13–25 ms against a local database).
- ✅ **Warm requests are fast** because the MongoDB connection is cached and reused while an instance is warm (`server/src/config/db.js`).
- The app is honest about it: if a request takes more than 4 seconds, the loading state tells the user the server may be starting up.
- I did **not** add keep-alive pings. A free uptime monitor hitting a health endpoint can reduce cold starts, but it's a workaround for a provider's policy, it isn't guaranteed, and it can count against free usage limits. If you want it anyway, that's your call, not a built-in feature.
- **The closest thing to "always on" for free is not "no cold starts", it's "cold starts in the ~1 s range".** A truly always-on API costs money (e.g. a paid Render instance).
- Practical tip before a live demo: open the app and click around a minute beforehand. That is ordinary use, not a hack, and it warms an instance.

**Limits to know (checked in 2026 sources; confirm on https://vercel.com/pricing):**

- Vercel **Hobby is for personal, non-commercial use**. A portfolio/demo project fits; a business doesn't.
- Hobby has monthly caps (reported as 1M function invocations and 4 hours of active CPU). A demo will not come close, but hitting caps can pause the project until the period resets.
- **Rate limiting caveat:** the API's rate limiter keeps counters in each instance's memory. On serverless that means limits apply per warm instance, not globally. It still blunts casual abuse; for strict limits you'd add a shared store (e.g. Redis).

**MongoDB Atlas free tier (M0):** free, with limited storage and shared resources. Atlas has historically paused free clusters after a period of inactivity (a paused cluster takes a short while to resume, and the first request would fail until it does). **Check Atlas's current policy** at https://www.mongodb.com/pricing and open the Atlas dashboard before a demo to make sure the cluster is running.

### C1. Put the code on GitHub

From the project root:

```bash
git init
git add .
git commit -m "TaskMate"
```
On https://github.com/new create an empty repository (e.g. `taskmate`, no README). Then run the two lines GitHub shows:

```bash
git remote add origin https://github.com/<your-username>/taskmate.git
git branch -M main
git push -u origin main
```
`.gitignore` already excludes `node_modules` and every `.env`, so no secrets are uploaded. Double-check on GitHub that there is **no** `.env` file in `server/`.

### C2. Database for production

Use the same Atlas cluster, or create a separate one. Atlas → **Network Access** → **Add IP Address** → **Allow Access from Anywhere** (`0.0.0.0/0`).
*Why:* Vercel functions don't have fixed IP addresses, so you can't allow a specific one. This is a real trade-off: the database is then protected only by its user and password. Use a strong password, give the database user access to just the `taskmate` database (Database Access → edit user → *Specific Privileges*), and never commit the connection string.

### C3. Deploy the backend (API)

1. Go to https://vercel.com/new and sign in with GitHub.
2. **Import** your `taskmate` repository.
3. Configure the project:
   - **Project Name:** e.g. `taskmate-api`
   - **Root Directory:** click *Edit* and select **`server`**
   - **Framework Preset:** **Other**
   - **Build Command / Output Directory:** leave empty
4. Open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `MONGODB_URI` | your Atlas connection string (with `/taskmate` in it) |
   | `JWT_SECRET` | a **new** long random string (generate with the command from step 8; don't reuse your local one) |
   | `JWT_EXPIRES_IN` | `7d` |
   | `CLIENT_ORIGINS` | leave a placeholder for now, e.g. `https://example.com` (you'll fix it in C5) |

   (`NODE_ENV` is set to `production` by Vercel on production deployments. In production the server refuses to start if `JWT_SECRET` is shorter than 32 characters.)
5. Click **Deploy**. When it finishes, copy the URL, e.g. `https://taskmate-api.vercel.app`.
6. Verify: open `https://taskmate-api.vercel.app/api/health`. You should see `"status":"ok"` and `"db":"connected"`.
   - `db: "disconnected"` on the very first hit just means the connection hasn't been made yet (`/health` deliberately doesn't wait for the database). Hit `/api/tasks` (it will answer 401) or reload — then the next `/health` shows connected. If any real request returns `DB_UNAVAILABLE`, check Atlas network access and the connection string.

### C4. Deploy the frontend

1. Vercel → **Add New… → Project** → import the **same** repository again.
2. Configure:
   - **Project Name:** e.g. `taskmate`
   - **Root Directory:** **`client`**
   - **Framework Preset:** **Vite**
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. **Environment Variable:**

   | Name | Value |
   |---|---|
   | `VITE_API_URL` | `https://taskmate-api.vercel.app/api` ← your API URL **plus `/api`** |

   (Vite bakes this value into the build, so changing it later requires a redeploy.)
4. **Deploy.** `client/vercel.json` rewrites every path to `index.html`, so refreshing on `/board` works.
5. Copy the frontend URL, e.g. `https://taskmate.vercel.app`.

### C5. Connect them: CORS

Browsers only let a site call an API that explicitly allows its address. In the **API** project: *Settings → Environment Variables* → set

```
CLIENT_ORIGINS = https://taskmate.vercel.app
```
(exact address, `https://`, **no trailing slash**; comma-separate multiple, e.g. add your custom domain later). Then **Deployments → ⋯ → Redeploy** the API, because environment variables are only read at deploy time.

> Vercel "preview" deployments get different URLs (`taskmate-git-xyz.vercel.app`). They will be blocked by CORS unless you add them to `CLIENT_ORIGINS`. That's intentional.

### C6. Optional: put the API next to the database

Latency between the function and Atlas matters most. In Atlas note your cluster's region. In the Vercel API project, *Settings → Functions → Function Region* lets you pick a region near it (on Hobby you can pick one). I haven't verified the exact options for your account, so check the setting in the dashboard.

### C7. Final deployment verification checklist

Open your frontend URL and tick each item:

- [ ] `https://<api>/api/health` returns `status: ok`.
- [ ] The frontend loads the landing page at `/` (no blank page) and **Get started** goes to the registration form.
- [ ] **Register** a new account works (a CORS error in the browser console means step C5 is wrong).
- [ ] Refresh the page: you are still signed in.
- [ ] Create a task, edit it, complete it, delete it.
- [ ] Drag a task on the Board, refresh, and it stays put.
- [ ] Calendar shows the task on its due date.
- [ ] Analytics shows numbers (not an empty state) once you have tasks.
- [ ] Settings → switch to Dark, refresh: dark persists. Sign out works.
- [ ] Open `/board` (and `/dashboard`) directly in a new tab: it loads, or sends you to sign-in if you are signed out (SPA rewrite works).
- [ ] In DevTools → Network, the landing page loads no files from other websites and does **not** download the large `Analytics-*.js` file until you open the Analytics page.
- [ ] After ~30 minutes idle, load the app again and note how long the first API call takes. That is your real cold-start number; the 4-second "starting up" hint should only appear if it is slow.
- [ ] Browser DevTools → Network: API requests go to your API URL over `https`.
- [ ] Your repository on GitHub contains no `.env` files and no secrets.

### Debugging a broken deployment

- **Vercel dashboard → your API project → Logs** shows server errors (`[error] ...` lines).
- `DB_UNAVAILABLE` → Atlas network access / connection string / paused cluster.
- CORS error in the browser console → `CLIENT_ORIGINS` doesn't exactly match the frontend address, or you didn't redeploy after changing it.
- Everything returns `401` after redeploying → you rotated `JWT_SECRET`; sign in again.
- Frontend calls `/api/...` on its own domain and gets 404 → `VITE_API_URL` wasn't set at build time; set it and redeploy the frontend.
