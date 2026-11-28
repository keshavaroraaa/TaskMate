import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { m } from "motion/react";
import { spring } from "../lib/motion";
import { Loader2, X, AlertTriangle, MoreHorizontal } from "lucide-react";
import { priorityLabel, statusLabel } from "../lib/format";

const cx = (...a) => a.filter(Boolean).join(" ");

/* ---------- Buttons ---------- */
const BTN = {
  primary: "bg-accent text-accent-ink shadow-s1 hover:brightness-110",
  secondary: "bg-surface text-ink shadow-s1 hover:bg-sunken",
  ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
  danger: "bg-danger text-white shadow-s1 hover:brightness-110",
  dangerGhost: "text-danger hover:bg-danger-soft",
};
const BTN_BASE = "inline-flex select-none items-center justify-center gap-2 rounded-lg font-medium transition-[transform,background-color,filter,box-shadow] duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";
/** Class string for anything that should look like a button (e.g. a router <Link>). */
export const buttonClass = (variant = "secondary", size = "md") =>
  cx(BTN_BASE, size === "sm" ? "h-8 px-3 text-[13px]" : size === "lg" ? "h-12 px-6 text-[15px]" : "h-10 px-4 text-sm", BTN[variant]);

export function Button({ variant = "secondary", size = "md", loading, disabled, className, children, type = "button", ...rest }) {
  return (
    <button type={type} disabled={disabled || loading} className={cx(buttonClass(variant, size), className)} {...rest}>
      {loading && <Loader2 size={15} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
export function IconButton({ label, className, children, ...rest }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx("inline-grid size-8 place-items-center rounded-lg text-ink-2 transition-[transform,background-color,color] duration-150 hover:bg-sunken hover:text-ink active:scale-90 disabled:opacity-50", className)} {...rest}>
      {children}
    </button>
  );
}

/* ---------- Form fields ---------- */
const FIELD = "w-full rounded-lg border bg-surface-2 px-3 text-sm text-ink placeholder:text-muted transition-[border-color,box-shadow,background-color] duration-150 hover:border-muted/60 focus:border-accent focus:bg-surface focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60";
export function Field({ label, error, hint, htmlFor, children, className }) {
  return (
    <div className={className}>
      {label && <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</label>}
      {children}
      {error ? <p id={`${htmlFor}-err`} role="alert" className="mt-1.5 text-[13px] text-danger">{error}</p> : hint ? <p className="mt-1.5 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}
export function Input({ error, className, id, ...rest }) {
  return <input id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} className={cx(FIELD, "h-10", error ? "border-danger" : "border-line-strong", className)} {...rest} />;
}
export function Textarea({ error, className, id, ...rest }) {
  return <textarea id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} className={cx(FIELD, "min-h-24 resize-y py-2.5", error ? "border-danger" : "border-line-strong", className)} {...rest} />;
}
export function Select({ error, className, id, children, ...rest }) {
  return <select id={id} aria-invalid={!!error} className={cx(FIELD, "h-10 appearance-none bg-no-repeat pr-8", error ? "border-danger" : "border-line-strong", className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", backgroundPosition: "right 0.75rem center" }} {...rest}>{children}</select>;
}

export function Segmented({ value, onChange, options, label }) {
  const groupId = useId(); // the indicator is a shared-layout element: it springs from one option to the next
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-sunken p-0.5 shadow-[inset_0_0_0_1px_var(--line)]">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={active} onClick={() => onChange(o.value)}
            className={cx("relative isolate rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors", active ? "text-ink" : "text-ink-2 hover:text-ink")}>
            {active && <m.span layoutId={groupId} transition={spring} className="absolute inset-0 -z-10 rounded-md bg-surface shadow-s1" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Feedback ---------- */
export function Spinner({ size = 18 }) { return <Loader2 size={size} className="animate-spin text-muted" aria-hidden />; }

/** Loading placeholder. After 4s it says so honestly, since a sleeping/cold backend is the common cause. */
export function LoadingBlock({ label = "Loading" }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 4000); return () => clearTimeout(t); }, []);
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-muted">
      <Spinner size={20} />
      <span>{label}…</span>
      {slow && <span className="max-w-xs text-center text-[13px]">This is taking longer than usual. The server may be starting up; it should respond shortly.</span>}
    </div>
  );
}
export function ErrorBlock({ message, onRetry }) {
  return (
    <div role="alert" className="mx-auto flex max-w-sm flex-col items-center gap-3 py-14 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-danger-soft text-danger"><AlertTriangle size={20} /></span>
      <p className="text-sm text-ink-2">{message}</p>
      {onRetry && <Button size="sm" onClick={() => onRetry()}>Try again</Button>}
    </div>
  );
}
export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 px-4 py-14 text-center">
      {Icon && <span className="mb-2 grid size-12 place-items-center rounded-xl bg-surface text-muted shadow-s1"><Icon size={21} strokeWidth={1.5} /></span>}
      <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
      {children && <p className="text-sm leading-relaxed text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/* ---------- Task vocabulary ---------- */
const PRI = { urgent: "bg-danger", high: "bg-warn", medium: "bg-info", low: "border border-muted bg-transparent" };
export function PriorityMark({ priority, showLabel = true }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-2" title={`${priorityLabel(priority)} priority`}>
      <span className={cx("size-2 rounded-full", PRI[priority])} aria-hidden />
      {showLabel ? priorityLabel(priority) : <span className="sr-only">{priorityLabel(priority)} priority</span>}
    </span>
  );
}
const STAT = { todo: "bg-sunken text-ink-2", in_progress: "bg-info-soft text-info", completed: "bg-accent-soft text-accent" };
export function StatusPill({ status }) {
  return <span className={cx("rounded-md px-2 py-0.5 text-xs font-medium", STAT[status])}>{statusLabel(status)}</span>;
}

/* ---------- Overlays ---------- */
const FOCUSABLE = 'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])';

export function Modal({ title, onClose, children, width = "max-w-lg", footer }) {
  const ref = useRef(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const prev = document.activeElement;
    const node = ref.current;
    node?.querySelector("[data-autofocus]")?.focus() || node?.querySelector(FOCUSABLE)?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); onCloseRef.current(); }
      if (e.key === "Tab" && node) { // keep focus inside the dialog
        const items = [...node.querySelectorAll(FOCUSABLE)];
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, []);

  return createPortal(
    <m.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.14 } }} transition={{ duration: 0.2 }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <m.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
        initial={{ opacity: 0, y: 22, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.985, transition: { duration: 0.14 } }} transition={spring}
        className={cx("flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-surface shadow-s3 sm:rounded-2xl", width)}>
        <div className="flex items-center justify-between px-5 pb-1 pt-4">
          <h2 id={titleId} className="text-base font-semibold tracking-tight">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X size={18} /></IconButton>
        </div>
        <div className="overflow-y-auto px-5 py-3">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </m.div>
    </m.div>,
    document.body
  );
}

export function ConfirmDialog({ title, message, confirmLabel = "Delete", loading, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose} width="max-w-sm"
      footer={<><Button onClick={onClose} disabled={loading} data-autofocus>Cancel</Button><Button variant="danger" loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <p className="text-sm leading-relaxed text-ink-2">{message}</p>
    </Modal>
  );
}

/* ---------- Popover menu ---------- */
export function Menu({ label = "More actions", items, icon, align = "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <IconButton label={label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>{icon || <MoreHorizontal size={17} />}</IconButton>
      {open && (
        <m.div role="menu" initial={{ opacity: 0, scale: 0.95, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.14, ease: [0.22, 0.7, 0.2, 1] }}
          style={{ transformOrigin: align === "right" ? "top right" : "top left" }}
          className={cx("absolute z-30 mt-1 min-w-40 rounded-xl bg-surface p-1 shadow-pop", align === "right" ? "right-0" : "left-0")}>
          {items.filter(Boolean).map((it) => (
            <button key={it.label} role="menuitem" disabled={it.disabled} onClick={(e) => { e.stopPropagation(); setOpen(false); it.onClick(); }}
              className={cx("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-sunken disabled:opacity-40", it.danger ? "text-danger hover:bg-danger-soft" : "text-ink")}>
              {it.icon}{it.label}
            </button>
          ))}
        </m.div>
      )}
    </div>
  );
}

/* Brand mark: a continuous-curve ("squircle") tile holding a task ring that is opened at the top right,
   with a check that breaks out through the gap: "a task, completed". Colours come from the theme tokens,
   so it stays crisp on light and dark surfaces. */
const SQUIRCLE = "M16 0C5.6 0 3.2 0 1.6 1.6S0 5.6 0 16s0 12.8 1.6 14.4S5.6 32 16 32s12.8 0 14.4-1.6S32 26.4 32 16s0-12.8-1.6-14.4S26.4 0 16 0Z";

export function LogoMark({ size = 28, title }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} className="shrink-0">
      <path d={SQUIRCLE} fill="var(--accent)" />
      <path d={SQUIRCLE} stroke="var(--accent-ink)" strokeOpacity="0.14" strokeWidth="1" transform="translate(.5 .5) scale(.96875)" />
      <path d="M22.1 9.9A8.5 8.5 0 1 0 24.5 16" stroke="var(--accent-ink)" strokeOpacity="0.45" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M11.9 16.4l3.3 3.3 7.6-8.4" stroke="var(--accent-ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = 28, wordmark = true }) {
  if (!wordmark) return <LogoMark size={size} title="TaskMate" />;
  return (
    <span className="inline-flex items-center gap-2.5 leading-none">
      <LogoMark size={size} />
      <span className="text-[17px] tracking-[-0.025em] text-ink">
        <span className="font-semibold">Task</span><span className="font-normal text-ink-2">Mate</span>
      </span>
    </span>
  );
}

export { cx };
