# TaskMate — Design Changelog (visual and interaction redesign)

This release redesigns the frontend. Authentication, JWT handling, MongoDB schemas, security middleware, deployment configuration and every REST endpoint behave as before; the single backend change is an **additive** one (paginated activity history, below). All pre-existing automated tests pass **unchanged**.

## 1. What changed visually

**Identity and depth.** One restrained accent (verdigris, matching the logo) on a near-monochrome neutral scale. Hierarchy comes from elevation, not decoration: canvas → raised window → floating layers, each with physically-built shadows (hairline ring + contact shadow + soft ambient shadow; in dark mode also a faint top-edge light). Light and dark are token swaps. Typography is Geist with tight display tracking and tabular figures.

**Public landing page (new, `/`).** A cinematic, scroll-driven showcase of the *actual* interface:
- Hero: headline reveal, then a perspective stage of the real dashboard with floating Kanban cards, a completion card and a "task completed" toast at different depths; subtle pointer-driven tilt and parallax (desktop, fine pointers only).
- A scroll-lit statement (each word lights as you scroll).
- A sticky product story: the window rotates up from a tilted pose as you scroll; three chapters (Today / Board / Calendar) cross-fade; in the Board chapter a card travels from To Do to Completed as a function of scroll progress.
- "Small app. Built like it matters." engineering notes (real decisions, all covered by tests), closing call to action, footer.
- Built with CSS 3D (`perspective`, `preserve-3d`, `translateZ`), no WebGL. The previews use the real `TaskRow`, `PriorityMark` and `Logo` with clearly-labelled sample data.
- A lighter tier (stacked sections, fade-in only) for viewports under 1024 px and for `prefers-reduced-motion`.

**Seamless entry.** The sign-in and registration pages share the product backdrop (a tilted board preview, lazy-loaded) and enter with the same motion language.

**Authenticated app, redesigned as a native-style window.**
- App shell: canvas + raised content window, sticky toolbar (sidebar toggle, current section, theme toggle), **collapsible sidebar** (state remembered), animated active-item indicator, page transitions, `N` shortcut for a new task.
- Dashboard: animated figures, spring-filled completion bar, staggered sections.
- Tasks: animated rows (slide in on create, out on delete, neighbours glide), skeleton loading, refined filter fields.
- Board: cards glide between columns (shared-layout transition), also back on rollback; stronger drop-zone highlight; board skeleton.
- Calendar: month/week transitions; polished grid surface.
- Analytics: animated numbers and bars; skeletons.
- **Activity (new screen):** full history grouped by day with action icons and "Load older activity".
- Settings: unchanged structure, new surfaces and controls (sliding Segmented indicator).
- Modals and menus: spring entrance, quick exit; toasts animate in and out.
- Empty, loading and error states restyled; skeletons replace spinners for lists, figures and the board.
- Seamless theme switching (colours cross-fade for ~0.3 s).

## 2. Motion design
Springs for direct manipulation, short eased tweens for fades, one shared vocabulary (`lib/motion.js`). CSS handles button press, the completion tick and its pop, shimmer, floating, and the theme fade. Motion (`motion/react`) handles exit animations, shared-layout transitions, scroll-linked values and animated numbers. Reduced motion is honoured everywhere (see §5).

## 3. Dependencies

| Dependency | Why | Cost |
|---|---|---|
| `motion` (MIT; the successor to Framer Motion) | Exit animations, shared-layout transitions, `useScroll`/`useTransform`, springs. CSS alone can't animate unmounting or layout moves. | 12.4 kB gz on the critical path; 21.0 kB gz feature bundle loaded after first paint |

No other new dependency. Three.js / React Three Fiber were **not** needed (the 3D is CSS), there are no paid assets or services, and no extra network requests (the landing page makes 10 requests, none to external hosts).

## 4. Files

**Added (client):** `pages/Landing.jsx`, `pages/Activity.jsx`, `components/preview/{AuthPreview,FitBox,screens}.jsx`, `components/preview/data.js`, `components/MotionRoot.jsx`, `components/AnimatedNumber.jsx`, `components/Skeleton.jsx`, `hooks/useMedia.js`, `lib/motion.js`, `lib/motionFeatures.js`, `test/Landing.test.jsx`, `test/motion.test.jsx`.

**Modified (client):** `index.css` (tokens, elevation, keyframes, 3D helpers), `App.jsx` (routes), `main.jsx` (MotionRoot), `vite.config.js` (chunking), `components/{ui,Layout,TaskRow,PageHeader,AuthShell,ProtectedRoute}.jsx`, `context/{ThemeContext,ToastContext,TaskEditorContext}.jsx`, `hooks/useTaskActions.jsx`, `lib/api.js` (activity paging params), `pages/{Dashboard,Tasks,Board,Calendar,Analytics}.jsx`, `package.json` / lockfile.

**Modified (server, additive):** `validators/schemas.js`, `services/activityService.js`, `controllers/analyticsController.js`, `routes/index.js`, `tests/tasks.test.js`. `GET /api/activity` now accepts `page`/`limit` and returns a `meta` block; with no parameters it returns the same first 15 entries as before.

**Unchanged:** models, auth middleware and controllers, every other route, `Login/Register/Settings` pages (they pick up the new components), deployment files (`vercel.json`, `.env.example`).

## 5. Performance and accessibility considerations
- Lazy-loaded landing page, charts and animation features; critical path ≈ 167 kB gzip JS.
- A latent bundling flaw was fixed: a manual `charts` chunk rule caused the entry bundle to preload ~436 kB of chart code on every page.
- Animation uses `transform` and `opacity`; `will-change` on only two groups; hidden story screens skip painting; idle floating animations pause while scrolling; shadows simplified; `FitBox`, skeletons reserve space.
- Reduced motion: Motion's `reducedMotion="user"`, a global CSS rule, instant numbers, and the light landing tier.
- Accessibility: decorative previews are `aria-hidden` + `inert`; text equivalents for each product chapter; muted text meets AA contrast; focus-trapped dialogs; real buttons/links.

## 6. Testing results (all actually executed)

| Check | Result |
|---|---|
| Backend integration tests (real MongoDB) | **69 / 69** (67 original + 2 new for activity pagination) |
| Frontend tests | **77 / 77** (the 69 original tests pass **unchanged**; 8 new) |
| Production build | succeeds |
| Headless-Firefox end-to-end run on the production build | **38 / 38** (35 original, adapted only for the `/` → `/dashboard` route move, + 3 new: landing page, Get-started link, Activity) |
| axe-core (WCAG 2.0/2.1 A and AA) | **0 violations** across 22 audits: landing (top and bottom), sign-in, 7 app screens, task dialog, in light and dark |
| `npm audit` (production dependencies) | 0 vulnerabilities |
| Reduced-motion behaviour | verified with Firefox's reduced-motion preference: light layout, no sticky stage, no headline transform |
| Mobile layout | ~500 px wide: no horizontal overflow, light tier |
| Network | landing page: 10 requests, 0 external hosts; Analytics code not downloaded |
| Layout stability (proxy) | section anchors unchanged between 0.7 s and 4 s after load |

Defects found and fixed while testing: a missing `ResizeObserver` crashing the lazy auth backdrop under jsdom; a charts preload from a manual chunk rule; a focusable control inside an `aria-hidden` stage; a clipped floating card on narrow screens; hero/story frame drops on a CPU-only renderer.

**Scroll frame times** (continuous scripted scroll, headless Firefox, CPU-only renderer; median / 95th percentile, ms):

| Region | Before optimisation | After |
|---|---|---|
| Hero + statement | 82.8 / 215.9 | 33.2 / 50.6 |
| Sticky product story | 66.9 / 116.4 | 17.0 / 67.5 |
| Engineering + footer | 16.7 / 17.3 | 16.6 / 17.4 |

## 7. Limitations (not verified or not done)
- **Frame rate on real GPU-accelerated laptops was not measured.** The numbers above come from a software renderer; the 3D hero still runs near 30 fps median there. I can't claim 60 fps on integrated graphics. No Lighthouse or Chrome performance trace was available.
- Browser coverage: Firefox only (headless). Chrome and Safari rendering, real touch devices, and screen readers were not tested. The narrowest layout tested was ~500 px.
- Drag-and-drop was driven with synthetic events carrying a real `DataTransfer`, not a physical pointer.
- Layout shift was checked with a position-comparison proxy, not the Layout Instability API (not available in Firefox).
- The front-end bundle grew (app chunk 44 → 72 kB gzip, plus the lazy animation features and landing page) in exchange for the redesign.
- Deployment to Vercel/Atlas was not executed; deployment files are unchanged from the previous version.
- Visual-regression screenshot testing is not set up.
