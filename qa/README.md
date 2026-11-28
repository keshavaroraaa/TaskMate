# QA scripts (optional)

These two scripts were used to verify the finished app in a real browser. They are **not** needed to run TaskMate.

- `browser_e2e.py` drives the built app in headless Firefox through ~38 checks (sign-in, CRUD, search, drag-and-drop persistence, theme, responsive overflow, logout, registration).
- `accessibility_audit.py` runs axe-core (WCAG 2.0/2.1 A and AA rules) on the landing page, sign-in and every app screen in light and dark themes.

Requirements: Python 3, `pip install selenium`, Firefox + geckodriver, `npm i axe-core`, the API running with the demo seed, and `npm run build && npx vite preview --port 4173` in `client/`. The scripts contain paths from the environment they were written in (`/tmp/...`); edit the constants at the top before using them. Automated accessibility checks catch only a subset of problems; they do not replace testing with a keyboard and a screen reader.
