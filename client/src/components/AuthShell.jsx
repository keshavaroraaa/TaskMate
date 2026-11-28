import { lazy, Suspense } from "react";
import { m } from "motion/react";
import { Link } from "react-router-dom";
import { Logo } from "./ui";
import { ease } from "../lib/motion";

// The product backdrop is decorative, so it is code-split and never blocks the form from rendering.
const AuthPreview = lazy(() => import("./preview/AuthPreview"));

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-dvh overflow-x-clip lg:grid-cols-[minmax(420px,520px)_1fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link to="/" aria-label="TaskMate home" className="w-fit rounded-md"><Logo size={28} /></Link>
        <m.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} className="my-auto w-full max-w-[380px] py-10">
          <h1 className="text-[32px] font-semibold tracking-[-0.035em] leading-[1.1]">{title}</h1>
          <p className="mt-2 text-[15px] text-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-sm text-ink-2">{footer}</p>
        </m.div>
      </div>
      <div className="relative hidden items-center overflow-hidden bg-sunken/70 lg:flex" aria-hidden>
        <m.div initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8, ease, delay: 0.1 }} className="ml-[7%] w-[104%] shrink-0">
          <Suspense fallback={<div style={{ height: 420 }} />}><AuthPreview /></Suspense>
        </m.div>
      </div>
    </div>
  );
}
