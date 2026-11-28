import { cx } from "./ui";

/** Completion toggle. Rendered as a real checkbox for assistive tech; the ring fills and the tick draws on click. */
export default function TaskCheck({ done, onToggle, disabled, title }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={done ? `Reopen "${title}"` : `Complete "${title}"`} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      className={cx("group/check grid size-[22px] shrink-0 place-items-center rounded-full border transition-colors disabled:opacity-60", done ? "check-on border-accent bg-accent" : "border-line-strong hover:border-accent")}>
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden>
        <path className="check-tick" d="M5.5 12.5l4.5 4.5 8.5-9" stroke="var(--accent-ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {!done && <path d="M5.5 12.5l4.5 4.5 8.5-9" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="opacity-0 transition-opacity group-hover/check:opacity-35" />}
      </svg>
    </button>
  );
}
