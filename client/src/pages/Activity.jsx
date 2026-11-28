import { useEffect, useState } from "react";
import { History, Plus, Pencil, CheckCircle2, RotateCcw, ArrowRightLeft, Trash2 } from "lucide-react";
import { m } from "motion/react";
import PageHeader from "../components/PageHeader";
import { RowsSkeleton } from "../components/Skeleton";
import { Button, EmptyState, ErrorBlock, cx } from "../components/ui";
import { useTaskEditor } from "../context/TaskEditorContext";
import { statsApi, errorMessage } from "../lib/api";
import { toDateStr, todayStr, addDaysStr, fromDateStr } from "../lib/format";
import { fadeUp } from "../lib/motion";

const ICON = { created: Plus, updated: Pencil, completed: CheckCircle2, reopened: RotateCcw, moved: ArrowRightLeft, deleted: Trash2 };
const TONE = { completed: "bg-accent-soft text-accent", deleted: "bg-danger-soft text-danger" };
const PAGE = 30;

/** "Today", "Yesterday", or a long date, in the viewer's local time zone. */
export function dayLabel(iso, today = todayStr()) {
  const d = toDateStr(new Date(iso));
  if (d === today) return "Today";
  if (d === addDaysStr(today, -1)) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: fromDateStr(d).getFullYear() === fromDateStr(today).getFullYear() ? undefined : "numeric" }).format(new Date(iso));
}

/** Groups already-sorted (newest first) entries into consecutive day buckets. */
export function groupByDay(entries, today = todayStr()) {
  const groups = [];
  for (const e of entries) {
    const label = dayLabel(e.createdAt, today);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(e); else groups.push({ label, items: [e] });
  }
  return groups;
}

const clock = (iso) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));

export default function Activity() {
  const { version } = useTaskEditor();
  const [state, setState] = useState({ items: [], meta: null, loading: true, loadingMore: false, error: null });

  async function load(page, replace) {
    setState((s) => ({ ...s, loading: replace && s.items.length === 0, loadingMore: !replace, error: null }));
    try {
      const { data, meta } = await statsApi.activity({ page, limit: PAGE });
      setState((s) => ({ items: replace ? data : [...s.items, ...data], meta, loading: false, loadingMore: false, error: null }));
    } catch (error) { setState((s) => ({ ...s, loading: false, loadingMore: false, error })); }
  }
  useEffect(() => { load(1, true); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [version]);

  const { items, meta, loading, loadingMore, error } = state;
  const groups = groupByDay(items);
  const hasMore = meta && meta.page < meta.pages;

  return (
    <>
      <PageHeader title="Activity" subtitle={meta ? `${meta.total} ${meta.total === 1 ? "event" : "events"}, newest first` : " "} />
      {loading ? <RowsSkeleton rows={8} /> : error && !items.length ? <ErrorBlock message={errorMessage(error)} onRetry={() => load(1, true)} /> : !items.length ? (
        <EmptyState icon={History} title="No activity yet">Creating, editing, moving, completing and deleting tasks is recorded here.</EmptyState>
      ) : (
        <div className="grid gap-9">
          {groups.map((g, gi) => (
            <m.section key={g.label} variants={fadeUp} custom={Math.min(gi, 4)} initial="hidden" animate="show" aria-label={g.label}>
              <h2 className="mb-1 border-b border-line pb-2.5 text-sm font-semibold tracking-tight">{g.label}</h2>
              <ol>
                {g.items.map((a) => {
                  const Icon = ICON[a.action] || Pencil;
                  return (
                    <li key={a.id} className="flex items-center gap-3 border-b border-line/70 py-3 last:border-b-0">
                      <span className={cx("grid size-8 shrink-0 place-items-center rounded-lg", TONE[a.action] || "bg-sunken text-ink-2")}><Icon size={15} aria-hidden /></span>
                      <span className="min-w-0 flex-1 truncate text-[14px] tracking-[-0.01em]">{a.details || a.action}</span>
                      <time dateTime={a.createdAt} className="num shrink-0 text-[13px] text-muted">{clock(a.createdAt)}</time>
                    </li>
                  );
                })}
              </ol>
            </m.section>
          ))}
          {error && <p role="alert" className="text-sm text-danger">{errorMessage(error)}</p>}
          {hasMore && <div className="flex justify-center"><Button loading={loadingMore} onClick={() => load(meta.page + 1, false)}>Load older activity</Button></div>}
        </div>
      )}
    </>
  );
}
