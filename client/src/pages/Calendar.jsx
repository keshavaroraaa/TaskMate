import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, CalendarX } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import PageHeader from "../components/PageHeader";
import TaskRow from "../components/TaskRow";
import { Button, EmptyState, ErrorBlock, IconButton, Segmented, cx } from "../components/ui";
import { useTaskEditor } from "../context/TaskEditorContext";
import { useAsync } from "../hooks/useAsync";
import { useTaskActions } from "../hooks/useTaskActions";
import { taskApi, errorMessage } from "../lib/api";
import { addDaysStr, fromDateStr, toDateStr, todayStr, plural } from "../lib/format";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const mondayOf = (s) => { const d = fromDateStr(s); const off = (d.getDay() + 6) % 7; d.setDate(d.getDate() - off); return toDateStr(d); };
const monthLabel = (s) => new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(fromDateStr(s));
const weekLabel = (a, b) => { const f = (s, y) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: y ? "numeric" : undefined }).format(fromDateStr(s)); return `${f(a)} – ${f(b, true)}`; };
const dayLabel = (s) => new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(fromDateStr(s));

/** The dates shown for a cursor: a month grid (whole weeks) or a single week. */
function visibleDays(view, cursor) {
  if (view === "week") { const start = mondayOf(cursor); return Array.from({ length: 7 }, (_, i) => addDaysStr(start, i)); }
  const first = cursor.slice(0, 8) + "01";
  const start = mondayOf(first);
  const dim = new Date(fromDateStr(first).getFullYear(), fromDateStr(first).getMonth() + 1, 0).getDate();
  const weeks = Math.ceil(((fromDateStr(first).getDay() + 6) % 7 + dim) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDaysStr(start, i));
}

const dot = { urgent: "bg-danger", high: "bg-warn", medium: "bg-info", low: "bg-muted" };

export default function CalendarPage() {
  const { version, openCreate } = useTaskEditor();
  const actions = useTaskActions();
  const today = todayStr();
  const [view, setView] = useState("month");
  const [cursor, setCursor] = useState(today);
  const [selected, setSelected] = useState(today);

  const days = useMemo(() => visibleDays(view, cursor), [view, cursor]);
  const from = days[0], to = days[days.length - 1];
  const list = useAsync(() => taskApi.list({ dueFrom: from, dueTo: to, limit: 200, sort: "dueDate", order: "asc" }), [from, to, version]);

  const byDate = useMemo(() => {
    const m = {};
    (list.data?.data || []).forEach((t) => { (m[t.dueDate] ||= []).push(t); });
    return m;
  }, [list.data]);

  const shift = (dir) => {
    const d = fromDateStr(cursor);
    if (view === "week") d.setDate(d.getDate() + 7 * dir); else { d.setDate(1); d.setMonth(d.getMonth() + dir); }
    setCursor(toDateStr(d));
  };
  const goToday = () => { setCursor(today); setSelected(today); };
  const cursorMonth = cursor.slice(0, 7);
  const dayTasks = byDate[selected] || [];

  return (
    <>
      <PageHeader title="Calendar" subtitle="Tasks by due date.">
        <Segmented label="Calendar view" value={view} onChange={setView} options={[{ value: "month", label: "Month" }, { value: "week", label: "Week" }]} />
      </PageHeader>

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight" aria-live="polite">{view === "month" ? monthLabel(cursor) : weekLabel(from, to)}</h2>
            <div className="flex items-center gap-1">
              <IconButton label={view === "month" ? "Previous month" : "Previous week"} onClick={() => shift(-1)}><ChevronLeft size={18} /></IconButton>
              <Button size="sm" onClick={goToday}>Today</Button>
              <IconButton label={view === "month" ? "Next month" : "Next week"} onClick={() => shift(1)}><ChevronRight size={18} /></IconButton>
            </div>
          </div>

          {list.error && !list.data ? <ErrorBlock message={errorMessage(list.error)} onRetry={list.reload} /> : (
            <m.div key={`${view}-${cursor.slice(0, view === "month" ? 7 : 10)}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}
              className={cx("overflow-hidden rounded-xl bg-surface-2 shadow-s1", list.loading && "opacity-70 transition-opacity")} aria-busy={list.loading}>
              <div className="grid grid-cols-7 border-b border-line bg-sunken/50 text-center text-xs text-muted">
                {WEEKDAYS.map((w) => <div key={w} className="py-2">{w}</div>)}
              </div>
              <div className="grid grid-cols-7">
                {days.map((d, i) => {
                  const items = byDate[d] || [];
                  const outside = view === "month" && d.slice(0, 7) !== cursorMonth;
                  const isSel = d === selected, isToday = d === today;
                  const shown = view === "week" ? items : items.slice(0, 3);
                  return (
                    <button key={d} type="button" onClick={() => setSelected(d)} aria-pressed={isSel}
                      className={cx("flex flex-col items-stretch gap-1 border-b border-r border-line p-1.5 text-left transition-colors hover:bg-sunken/60 [&:nth-child(7n)]:border-r-0",
                        view === "week" ? "min-h-56" : "min-h-[84px] sm:min-h-28", isSel && "bg-accent-soft/60 ring-2 ring-inset ring-accent", outside && "bg-sunken/40", i >= days.length - 7 && "border-b-0")}>
                      <span className="sr-only">{dayLabel(d)}, {plural(items.length, "task")}. </span>
                      <span aria-hidden className={cx("num grid size-6 place-items-center self-start rounded-full text-[13px]", isToday ? "bg-accent font-semibold text-accent-ink" : outside ? "text-muted" : "text-ink")}>{Number(d.slice(8))}</span>
                      <span className="hidden gap-0.5 sm:grid">
                        {shown.map((t) => (
                          <span key={t.id} className={cx("flex items-center gap-1 truncate rounded px-1 py-0.5 text-xs", t.status === "completed" ? "text-muted line-through" : t.dueDate < today ? "bg-danger-soft text-danger" : "bg-sunken text-ink-2")}>
                            <span className={cx("size-1.5 shrink-0 rounded-full", dot[t.priority])} aria-hidden /><span className="truncate">{t.title}</span>
                          </span>
                        ))}
                        {view === "month" && items.length > 3 && <span className="px-1 text-xs text-muted">+{items.length - 3} more</span>}
                      </span>
                      {items.length > 0 && <span className="mt-auto flex gap-0.5 sm:hidden" aria-hidden>{items.slice(0, 4).map((t) => <span key={t.id} className={cx("size-1.5 rounded-full", dot[t.priority])} />)}</span>}
                    </button>
                  );
                })}
              </div>
            </m.div>
          )}
        </div>

        <aside aria-label="Selected day">
          <div className="mb-1 flex items-center justify-between border-b border-line pb-2">
            <h2 className="text-sm font-semibold">{selected === today ? "Today" : dayLabel(selected)}</h2>
            <Button size="sm" onClick={() => openCreate({ dueDate: selected })}><Plus size={14} />Add task</Button>
          </div>
          {dayTasks.length ? (
            <ul><AnimatePresence initial={false} mode="popLayout">{dayTasks.map((t) => <TaskRow key={t.id} task={t} today={today} busy={actions.busyId === t.id} onToggle={actions.toggle} onEdit={actions.edit} onDelete={actions.askDelete} />)}</AnimatePresence></ul>
          ) : (
            <EmptyState icon={CalendarX} title="Nothing scheduled">No tasks are due on {dayLabel(selected)}.</EmptyState>
          )}
        </aside>
      </div>
      {actions.dialog}
    </>
  );
}
