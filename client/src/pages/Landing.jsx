import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Moon, Sun } from "lucide-react";
import { m, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { Logo, IconButton, PriorityMark, buttonClass, cx } from "../components/ui";
import FitBox from "../components/preview/FitBox";
import { BoardScreen, CalendarScreen, DashboardScreen, MiniCard, PreviewWindow } from "../components/preview/screens";
import { sampleData } from "../components/preview/data";
import { useMedia } from "../hooks/useMedia";
import { useTheme } from "../context/ThemeContext";
import { ease, fadeUp } from "../lib/motion";

/*
 * Landing page. Two tiers, chosen once with media queries:
 *  - "rich"  (desktop width, motion allowed): scroll-linked 3D, sticky product story, pointer tilt on fine pointers
 *  - "light" (phones, tablets, reduced motion): the same content as simple stacked sections with a fade-in; no scroll maths
 * The 3D here is plain CSS: `perspective` on a parent, `transform-style: preserve-3d` on the layers, `translateZ` for depth.
 */

const CHAPTERS = [
  { n: "01", title: "Start with what's due.", body: "The dashboard lists today's tasks, what's coming this week, and anything overdue. Every number is counted from your own tasks, never made up.", screen: "Dashboard" },
  { n: "02", title: "Move work with your hands.", body: "Drag a card to the next column and it's saved the moment you drop it. If the server says no, the card slides back and tells you why.", screen: "Board" },
  { n: "03", title: "See the week at a glance.", body: "Every task with a due date lands on the calendar. Open a day to see what's on it, or add a task straight onto that date.", screen: "Calendar" },
];

const NOTES = [
  ["Your tasks stay yours", "Every request is checked against your signed-in identity. Ask for someone else's task and you get exactly what you'd get for one that doesn't exist: nothing."],
  ["Sessions you can end", "Change your password and every other signed-in device is signed out. Sessions are signed tokens with a per-account version number."],
  ["Dates that don't drift", "A due date is a calendar date, not a moment in time, and \"today\" follows your own time zone. A task due today stays due today."],
  ["Numbers you can check", "The dashboard and analytics are counted from your tasks in the database with aggregation queries. Nothing on those screens is hard-coded."],
  ["Tested against the real thing", "Backend tests run against a real MongoDB, the interface is exercised in a real browser, and every screen is audited for accessibility in light and dark."],
];

/* ------------------------------------------------------------------ nav */
function Nav() {
  const { setTheme } = useTheme();
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  return (
    <header className={cx("fixed inset-x-0 top-0 z-40 transition-[background-color,box-shadow] duration-300", solid ? "bg-bg/95 shadow-[0_1px_0_var(--line)]" : "bg-transparent")}>
      <div className="px-5 sm:px-8"><div className="mx-auto flex h-16 max-w-6xl items-center justify-between">
        <Link to="/" aria-label="TaskMate home" className="rounded-md"><Logo size={26} /></Link>
        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
          <a href="#product" className="hidden rounded-lg px-3 py-2 text-sm text-ink-2 transition-colors hover:text-ink sm:block">Product</a>
          <a href="#engineering" className="hidden rounded-lg px-3 py-2 text-sm text-ink-2 transition-colors hover:text-ink sm:block">Engineering</a>
          <IconButton label={dark ? "Switch to light theme" : "Switch to dark theme"} onClick={() => setTheme(dark ? "light" : "dark")}>{dark ? <Sun size={17} /> : <Moon size={17} />}</IconButton>
          <Link to="/login" className={buttonClass("ghost", "sm")}>Sign in</Link>
          <Link to="/register" className={buttonClass("primary", "sm")}>Get started</Link>
        </nav>
      </div></div>
    </header>
  );
}

/* ----------------------------------------------------------------- hero */
function Headline({ rich }) {
  const lines = [["Today,", "in", "order."]];
  let i = 0;
  return (
    <h1 className="display text-[clamp(3rem,8vw,6.25rem)] font-semibold">
      {lines.map((line, li) => (
        <span key={li} className="block">
          {line.map((w) => (
            <span key={w + i} className="inline-block overflow-hidden pb-[0.08em] align-top">
              <m.span className="inline-block" initial={rich ? { y: "105%" } : false} animate={{ y: 0 }} transition={{ duration: 0.9, ease, delay: 0.1 + 0.09 * i++ }}>{w}&nbsp;</m.span>
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}

function FloatingToast({ title }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface py-3 pl-3.5 pr-5 shadow-s3">
      <span className="grid size-6 place-items-center rounded-full bg-accent text-accent-ink"><Check size={14} strokeWidth={3} /></span>
      <div><div className="text-[13px] font-medium">Task completed</div><div className="text-[12px] text-muted">{title}</div></div>
    </div>
  );
}

function HeroStage({ tilt, rich, scrollY }) {
  const { travelling, today, columns } = sampleData();
  const px = useMotionValue(0), py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 90, damping: 18, mass: 0.6 });
  const sy = useSpring(py, { stiffness: 90, damping: 18, mass: 0.6 });
  const rotY = useTransform(sx, [-0.5, 0.5], [-9, 5]);
  const rotX = useTransform(sy, [-0.5, 0.5], [17, 7]);
  const aX = useTransform(sx, [-0.5, 0.5], [-16, 16]), aY = useTransform(sy, [-0.5, 0.5], [-10, 10]);
  const bX = useTransform(sx, [-0.5, 0.5], [26, -26]), bY = useTransform(sy, [-0.5, 0.5], [16, -16]);

  useEffect(() => {
    if (!tilt) return undefined;
    const move = (e) => { px.set(e.clientX / window.innerWidth - 0.5); py.set(e.clientY / window.innerHeight - 0.5); };
    const leave = () => { px.set(0); py.set(0); };
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => { window.removeEventListener("pointermove", move); document.removeEventListener("pointerleave", leave); };
  }, [tilt, px, py]);

  // Hero scroll-link is deliberately cheap (vertical parallax only). The rotate + scale scroll transformation
  // lives in the product story below; doing both on the hero's 3D tree cost ~15 ms/frame on CPU-only renderers.
  const sY = useTransform(scrollY, [0, 1], [0, 120]);
  const inner = tilt ? { rotateX: rotX, rotateY: rotY } : { rotateX: 12, rotateY: -6 };
  const layerA = tilt ? { x: aX, y: aY } : {};
  const layerB = tilt ? { x: bX, y: bY } : {};

  return (
    <m.div initial={{ opacity: 0, y: 48 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.1, ease, delay: 0.35 }}>
      <FitBox width={1000} height={620}>
        <div className="stage-3d relative h-[620px] w-[1000px]" aria-hidden inert>
          <m.div className="preserve-3d layer absolute inset-0" style={rich ? { y: sY } : undefined}>
            <m.div className="preserve-3d absolute inset-0" style={inner}>
              <div className="absolute left-5 top-10 h-[540px] w-[820px]"><PreviewWindow active="Dashboard"><DashboardScreen /></PreviewWindow></div>

              <m.div className="absolute left-[705px] top-[120px] w-[262px]" style={{ z: rich ? 90 : 36, ...layerA }}>
                <div className="float-slow grid gap-2.5">
                  {[columns.todo[0], travelling, columns.in_progress[1]].map((t, i) => (
                    <div key={t.id} style={{ transform: `translateX(${i === 1 ? -22 : 0}px)` }}><MiniCard task={t} today={today} lifted /></div>
                  ))}
                </div>
              </m.div>

              <m.div className="absolute left-0 top-[452px] w-[214px]" style={{ z: rich ? 130 : 44, ...layerB }}>
                <div className="float-slower rounded-xl bg-surface p-4 shadow-s3">
                  <div className="text-[12px] text-muted">Completion</div>
                  <div className="num mt-1 text-[30px] font-semibold leading-none tracking-[-0.035em]">45%</div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full w-[45%] rounded-full bg-accent" /></div>
                  <div className="mt-2.5 flex items-center justify-between text-[12px] text-ink-2"><PriorityMark priority="urgent" /><span className="num">3 overdue</span></div>
                </div>
              </m.div>

              <m.div className="absolute left-[520px] top-0" style={{ z: rich ? 150 : 52, ...layerB }} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.6, duration: 0.6, ease }}>
                <div className="float-slow"><FloatingToast title="Review pull request #142" /></div>
              </m.div>
            </m.div>
          </m.div>
        </div>
      </FitBox>
    </m.div>
  );
}

function Hero({ rich, tilt }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  return (
    <section ref={ref} className="relative px-5 pb-10 pt-28 sm:px-8 sm:pt-32">
      <div className="mx-auto max-w-6xl">
        <Headline rich={rich} />
        <m.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.55 }} className="mt-5 max-w-xl text-[clamp(1.05rem,2vw,1.3rem)] leading-snug tracking-[-0.015em] text-ink-2">
          TaskMate is a quiet task manager for one person: a list, a board and a calendar over the same tasks, with real numbers about what you finish.
        </m.p>
        <m.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.7 }} className="mt-7 flex flex-wrap items-center gap-3">
          <Link to="/register" className={buttonClass("primary", "lg")}>Get started<ArrowRight size={17} /></Link>
          <Link to="/login" className={buttonClass("secondary", "lg")}>Sign in</Link>
        </m.div>
        <div className="mt-8 sm:mt-10"><HeroStage tilt={tilt} rich={rich} scrollY={scrollYProgress} /></div>
        <p className="mt-4 text-center text-xs text-muted">Sample data shown. Your own tasks appear when you sign in.</p>
      </div>
    </section>
  );
}

/* ------------------------------------------------- scroll-lit statement */
function LitWord({ children, progress, range }) {
  const opacity = useTransform(progress, range, [0, 1]);
  return (
    <span className="relative mr-[0.26em] inline-block">
      <span className="text-muted">{children}</span>
      {/* the "lit" copy fades in over the dim copy as you scroll; it is aria-hidden so screen readers read the sentence once */}
      <m.span aria-hidden style={{ opacity }} className="absolute inset-0 text-ink">{children}</m.span>
    </span>
  );
}
function Statement({ rich }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.5"] });
  const words = "One list for what's due. One board for what's moving. One calendar for what's coming. The same tasks, three ways to look at them.".split(" ");
  return (
    <section className="px-5 py-24 sm:px-8 sm:py-36">
      <p ref={ref} className="display mx-auto max-w-6xl text-[clamp(1.9rem,5vw,4rem)] font-semibold">
        {words.map((w, i) => rich
          ? <LitWord key={i} progress={scrollYProgress} range={[i / words.length, Math.min(1, (i + 2) / words.length)]}>{w}</LitWord>
          : <span key={i} className="mr-[0.26em] inline-block text-ink">{w}</span>)}
      </p>
    </section>
  );
}

/* ----------------------------------------------- the sticky product story */
function ChapterText({ c, opacity, y }) {
  const visibility = useTransform(opacity, (x) => (x < 0.01 ? "hidden" : "visible"));
  return (
    <m.div style={{ opacity, y, visibility }} className="absolute inset-x-0 top-0">
      <div className="num text-sm font-medium text-accent">{c.n}</div>
      <h2 className="display mt-3 text-[clamp(2rem,3.4vw,3.2rem)] font-semibold">{c.title}</h2>
      <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-2">{c.body}</p>
    </m.div>
  );
}

function ScrollStory() {
  const ref = useRef(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end end"] });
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
  const bar = useTransform(p, [0, 1], ["0%", "100%"]);
  return (
    <section ref={ref} id="product" className="relative h-[360vh]" aria-label="Product tour">
      <div className="sticky top-0 mx-auto grid h-dvh max-w-6xl grid-cols-[minmax(280px,360px)_1fr] items-center gap-14">
        <div className="relative h-[17rem] w-full">
          {CHAPTERS.map((c, i) => <ChapterText key={c.n} c={c} opacity={o[i]} y={ty[i]} />)}
          <div className="absolute inset-x-0 -bottom-16 h-px bg-line"><m.div className="h-px bg-accent" style={{ width: bar }} /></div>
        </div>
        <div className="stage-3d w-[calc(100%+7rem)]" aria-hidden inert>
          <FitBox width={820} height={540}>
            <m.div className="layer relative h-full w-full" style={{ rotateX, rotateY, scale, y, transformPerspective: 1700, transformOrigin: "50% 60%" }}>
              <m.div className="absolute inset-0" style={{ opacity: o[0], visibility: vis[0] }}><PreviewWindow active="Dashboard"><DashboardScreen /></PreviewWindow></m.div>
              <m.div className="absolute inset-0" style={{ opacity: o[1], visibility: vis[1] }}><PreviewWindow active="Board"><BoardScreen progress={travel} /></PreviewWindow></m.div>
              <m.div className="absolute inset-0" style={{ opacity: o[2], visibility: vis[2] }}><PreviewWindow active="Calendar"><CalendarScreen /></PreviewWindow></m.div>
            </m.div>
          </FitBox>
        </div>
      </div>
    </section>
  );
}

/** Phones, tablets and reduced-motion: the same story as plain stacked sections. */
function StaticStory() {
  const screens = { Dashboard: <DashboardScreen />, Board: <BoardScreen />, Calendar: <CalendarScreen /> };
  return (
    <section id="product" className="px-5 sm:px-8" aria-label="Product tour">
      <div className="mx-auto grid max-w-6xl gap-20 py-10 sm:gap-28">
        {CHAPTERS.map((c) => (
          <m.div key={c.n} variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} className="grid items-center gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
            <div>
              <div className="num text-sm font-medium text-accent">{c.n}</div>
              <h2 className="display mt-3 text-[clamp(1.9rem,6vw,2.6rem)] font-semibold">{c.title}</h2>
              <p className="mt-4 max-w-md text-[16px] leading-relaxed text-ink-2">{c.body}</p>
            </div>
            <div aria-hidden inert className="stage-3d"><FitBox width={820} height={540}><div className="h-full w-full" style={{ transform: "rotateX(6deg) rotateY(-5deg)", transformOrigin: "50% 60%" }}><PreviewWindow active={c.screen}>{screens[c.screen]}</PreviewWindow></div></FitBox></div>
          </m.div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------ engineering + closing */
function Engineering() {
  return (
    <section id="engineering" className="px-5 py-28 sm:px-8 sm:py-40">
      <div className="mx-auto max-w-6xl">
        <h2 className="display max-w-3xl text-[clamp(2rem,5vw,3.6rem)] font-semibold">Small app. Built like it matters.</h2>
        <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-ink-2">TaskMate is a React and Express app on MongoDB. These are the decisions underneath it, each one covered by tests.</p>
        <dl className="mt-14 grid gap-x-16 gap-y-10 border-t border-line pt-10 md:grid-cols-2">
          {NOTES.map(([t, d], i) => (
            <m.div key={t} variants={fadeUp} custom={i % 2} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-60px" }}>
              <dt className="text-[17px] font-semibold tracking-[-0.015em]">{t}</dt>
              <dd className="mt-2 max-w-md text-[15px] leading-relaxed text-ink-2">{d}</dd>
            </m.div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section className="px-5 pb-28 pt-8 sm:px-8 sm:pb-40">
      <m.div variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true }} className="mx-auto max-w-6xl border-t border-line pt-20 text-center sm:pt-28">
        <h2 className="display text-[clamp(2.4rem,7vw,5.2rem)] font-semibold">Start with an empty list.</h2>
        <p className="mx-auto mt-5 max-w-md text-[17px] text-ink-2">Create an account in a few seconds. No card, no setup.</p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <Link to="/register" className={buttonClass("primary", "lg")}>Create an account<ArrowRight size={17} /></Link>
          <Link to="/login" className={buttonClass("secondary", "lg")}>Sign in</Link>
        </div>
      </m.div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line px-5 py-8 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 text-[13px] text-muted">
        <Logo size={22} />
        <span>Built with React, Express and MongoDB.</span>
      </div>
    </footer>
  );
}

/** Marks <html data-scrolling> while the page is scrolling; CSS uses it to pause idle decorative animations. */
function useScrollingFlag() {
  useEffect(() => {
    const root = document.documentElement;
    let t;
    const on = () => { root.setAttribute("data-scrolling", ""); clearTimeout(t); t = setTimeout(() => root.removeAttribute("data-scrolling"), 160); };
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); clearTimeout(t); root.removeAttribute("data-scrolling"); };
  }, []);
}

export default function Landing() {
  useScrollingFlag();
  const reduce = useReducedMotion();
  const wide = useMedia("(min-width: 1024px)");
  const finePointer = useMedia("(hover: hover) and (pointer: fine)");
  const rich = wide && !reduce;
  return (
    <div className="overflow-x-clip bg-bg text-ink">
      <Nav />
      <main>
        <Hero rich={rich} tilt={rich && finePointer} />
        <Statement rich={rich} />
        {rich ? <ScrollStory /> : <StaticStory />}
        <Engineering />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}
