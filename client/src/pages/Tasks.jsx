import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X, ListChecks, SearchX, ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { RowsSkeleton } from "../components/Skeleton";
import PageHeader from "../components/PageHeader";
import TaskRow from "../components/TaskRow";
import { Button, EmptyState, ErrorBlock, Input, Select } from "../components/ui";
import { useTaskEditor } from "../context/TaskEditorContext";
import { useAsync, useDebounced } from "../hooks/useAsync";
import { useTaskActions } from "../hooks/useTaskActions";
import { taskApi, errorMessage } from "../lib/api";
import { PRIORITIES, STATUSES, plural, timeZone, todayStr } from "../lib/format";

const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "dueDate:asc", label: "Due soonest" },
  { value: "dueDate:desc", label: "Due latest" },
  { value: "priority:desc", label: "Highest priority" },
  { value: "priority:asc", label: "Lowest priority" },
];
const DUES = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Next 7 days" },
  { value: "none", label: "No due date" },
];
const PAGE_SIZE = 20;

export default function Tasks() {
  const [params, setParams] = useSearchParams();
  const { version, openCreate } = useTaskEditor();
  const actions = useTaskActions();
  const [categories, setCategories] = useState([]);

  const q = params.get("q") || "";
  const status = params.get("status") || "";
  const priority = params.get("priority") || "";
  const category = params.get("category") || "";
  const due = params.get("due") || "";
  const sortKey = params.get("sort") || "createdAt:desc";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [sort, order] = sortKey.split(":");

  // The text box is local state so typing is instant; the URL (and the request) update after a pause.
  const [text, setText] = useState(q);
  const debounced = useDebounced(text, 300);
  useEffect(() => { setText(q); }, [q]);
  useEffect(() => { if (debounced !== q) update({ q: debounced }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [debounced]);

  function update(patch) {
    const next = new URLSearchParams(params);
    Object.entries({ page: "", ...patch }).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k))); // any filter change returns to page 1
    setParams(next, { replace: true });
  }
  const anyFilter = q || status || priority || category || due;
  const clear = () => { setText(""); setParams(new URLSearchParams(sortKey !== "createdAt:desc" ? { sort: sortKey } : {}), { replace: true }); };

  const list = useAsync(
    () => taskApi.list({ q: q || undefined, status: status || undefined, priority: priority || undefined, category: category || undefined, due: due || undefined, sort, order, page, limit: PAGE_SIZE, tz: timeZone() }),
    [q, status, priority, category, due, sort, order, page, version]
  );
  useEffect(() => { taskApi.categories().then((r) => setCategories(r.data)).catch(() => {}); }, [version]);

  const tasks = list.data?.data || [];
  const meta = list.data?.meta;
  const today = todayStr();

  return (
    <>
      <PageHeader title="Tasks" subtitle={meta ? plural(meta.total, "task") + (anyFilter ? " match your filters" : "") : " "}>
        <Button variant="primary" onClick={() => openCreate()}>New task</Button>
      </PageHeader>

      <div className="mb-4 grid gap-3">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-3 text-muted" aria-hidden />
          <Input id="search" type="search" aria-label="Search tasks by title" placeholder="Search by title" value={text} onChange={(e) => setText(e.target.value)} className="pl-9 pr-9" />
          {text && <button aria-label="Clear search" onClick={() => setText("")} className="absolute right-2 top-2 grid size-6 place-items-center rounded text-muted hover:text-ink"><X size={15} /></button>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <Select aria-label="Filter by status" value={status} onChange={(e) => update({ status: e.target.value })}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
          <Select aria-label="Filter by priority" value={priority} onChange={(e) => update({ priority: e.target.value })}><option value="">All priorities</option>{PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
          <Select aria-label="Filter by category" value={category} onChange={(e) => update({ category: e.target.value })}><option value="">All categories</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          <Select aria-label="Filter by deadline" value={due} onChange={(e) => update({ due: e.target.value })}><option value="">Any deadline</option>{DUES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</Select>
          <Select aria-label="Sort tasks" value={sortKey} onChange={(e) => update({ sort: e.target.value === "createdAt:desc" ? "" : e.target.value })}>{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
        </div>
        {anyFilter && <div><Button size="sm" variant="ghost" onClick={clear}><X size={14} />Clear filters</Button></div>}
      </div>

      <div className="border-t border-line pt-1" aria-busy={list.loading}>
        {list.loading && !list.data ? <RowsSkeleton rows={7} /> : list.error && !list.data ? (
          <ErrorBlock message={errorMessage(list.error)} onRetry={list.reload} />
        ) : tasks.length === 0 ? (
          anyFilter ? (
            <EmptyState icon={SearchX} title="No tasks match" action={<Button onClick={clear}>Clear filters</Button>}>Try a different search or remove a filter.</EmptyState>
          ) : (
            <EmptyState icon={ListChecks} title="No tasks yet" action={<Button variant="primary" onClick={() => openCreate()}>Create a task</Button>}>Tasks you add will show up here, ready to filter and sort.</EmptyState>
          )
        ) : (
          <ul className={list.loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <AnimatePresence initial={false} mode="popLayout">
              {tasks.map((t) => <TaskRow key={t.id} task={t} today={today} showStatus busy={actions.busyId === t.id} onToggle={actions.toggle} onEdit={actions.edit} onDelete={actions.askDelete} />)}
            </AnimatePresence>
          </ul>
        )}
      </div>

      {meta && meta.pages > 1 && (
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm text-ink-2">
          <span className="num">Page {meta.page} of {meta.pages}</span>
          <div className="flex gap-2">
            <Button size="sm" disabled={meta.page <= 1} onClick={() => update({ page: String(meta.page - 1) })}><ChevronLeft size={15} />Previous</Button>
            <Button size="sm" disabled={meta.page >= meta.pages} onClick={() => update({ page: String(meta.page + 1) })}>Next<ChevronRight size={15} /></Button>
          </div>
        </nav>
      )}
      {actions.dialog}
    </>
  );
}
