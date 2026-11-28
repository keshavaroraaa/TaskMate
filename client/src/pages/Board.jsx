import { useState } from "react";
import { ArrowRightLeft, CalendarDays, Plus, GripVertical, Columns3 } from "lucide-react";
import { m } from "motion/react";
import PageHeader from "../components/PageHeader";
import { BoardSkeleton } from "../components/Skeleton";
import { ErrorBlock, Menu, PriorityMark, cx, Button } from "../components/ui";
import { useTaskEditor } from "../context/TaskEditorContext";
import { useToast } from "../context/ToastContext";
import { useAsync } from "../hooks/useAsync";
import { taskApi, errorMessage } from "../lib/api";
import { STATUSES, formatDue, isOverdue, statusLabel, todayStr } from "../lib/format";
import { spring } from "../lib/motion";

const LIMIT = 200;

/*
 * Drag-and-drop stays on the browser's native HTML5 events (they're reliable and need no library), so the
 * draggable element is a plain <li>. Motion's own drag props would clash with the native `onDragStart` names,
 * so the card face is an inner motion element: its shared `layoutId` makes the card glide from one column
 * to the next when its status changes, and glide back if the server rejects the move.
 */
function Card({ task, moving, dragging, onDragStart, onDragEnd, onOpen, onMove, today }) {
  const overdue = isOverdue(task, today);
  return (
    <li draggable={!moving} onDragStart={(e) => onDragStart(e, task)} onDragEnd={onDragEnd} className="list-none">
      <m.div layoutId={`card-${task.id}`} transition={spring}
        className={cx("group rounded-xl bg-surface p-3 shadow-s1 transition-[opacity,box-shadow] duration-150 hover:shadow-s2", dragging && "opacity-40", moving && "opacity-70")}>
        <div className="flex items-start gap-1">
          <GripVertical size={14} className="mt-1 hidden shrink-0 cursor-grab text-line-strong transition-colors group-hover:text-muted sm:block" aria-hidden />
          <button type="button" onClick={() => onOpen(task)} className="min-w-0 flex-1 rounded-md text-left">
            <span className={cx("block text-sm leading-snug tracking-[-0.01em]", task.status === "completed" && "text-muted line-through")}>{task.title}</span>
            <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              <PriorityMark priority={task.priority} />
              {task.dueDate && <span className={cx("num inline-flex items-center gap-1", overdue ? "font-medium text-danger" : "text-ink-2")}><CalendarDays size={12} aria-hidden />{formatDue(task.dueDate, today)}</span>}
              <span className="text-muted">{task.category}</span>
            </span>
          </button>
          <Menu label={`Move "${task.title}"`} icon={<ArrowRightLeft size={15} />}
            items={STATUSES.filter((s) => s.value !== task.status).map((s) => ({ label: `Move to ${s.label}`, onClick: () => onMove(task, s.value) }))} />
        </div>
      </m.div>
    </li>
  );
}

export default function Board() {
  const { version, openCreate, openEdit } = useTaskEditor();
  const toast = useToast();
  const list = useAsync(() => taskApi.list({ limit: LIMIT, sort: "priority", order: "desc" }), [version]);
  const [dragId, setDragId] = useState(null);
  const [overCol, setOverCol] = useState(null);
  const [movingId, setMovingId] = useState(null);
  const today = todayStr();

  const tasks = list.data?.data || [];
  const total = list.data?.meta?.total || 0;

  /** Optimistic move: the card jumps immediately, and snaps back with an error if the server rejects it. */
  async function move(task, status) {
    if (task.status === status) return;
    const previous = list.data;
    const patch = (t) => (t.id === task.id ? { ...t, status, completedAt: status === "completed" ? new Date().toISOString() : null } : t);
    list.setData((d) => ({ ...d, data: d.data.map(patch) }));
    setMovingId(task.id);
    try {
      const { data: saved } = await taskApi.setStatus(task.id, status);
      list.setData((d) => ({ ...d, data: d.data.map((t) => (t.id === saved.id ? saved : t)) }));
    } catch (err) {
      list.setData(previous);
      toast.error(`${errorMessage(err, "Couldn't move the task.")} It was returned to ${statusLabel(task.status)}.`);
    } finally { setMovingId(null); }
  }

  const onDrop = (e, status) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || dragId;
    setOverCol(null); setDragId(null);
    const task = tasks.find((t) => t.id === id);
    if (task) move(task, status);
  };

  return (
    <>
      <PageHeader title="Board" subtitle="Drag cards between columns. Changes save as you drop.">
        <Button variant="primary" onClick={() => openCreate()}>New task</Button>
      </PageHeader>

      {list.loading && !list.data ? <BoardSkeleton /> : list.error && !list.data ? <ErrorBlock message={errorMessage(list.error)} onRetry={list.reload} /> : (
        <>
          <div className="grid items-start gap-4 md:grid-cols-3">
            {STATUSES.map((col) => {
              const items = tasks.filter((t) => t.status === col.value);
              const active = overCol === col.value && dragId;
              return (
                <section key={col.value} aria-label={`${col.label}, ${items.length} tasks`}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overCol !== col.value) setOverCol(col.value); }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOverCol(null); }}
                  onDrop={(e) => onDrop(e, col.value)}
                  className={cx("rounded-2xl p-2.5 transition-[background-color,box-shadow] duration-200", active ? "bg-accent-soft shadow-[inset_0_0_0_1.5px_var(--accent)]" : "bg-sunken/55")}>
                  <header className="flex items-center justify-between px-1.5 pb-2.5 pt-1">
                    <h2 className="text-sm font-semibold tracking-tight">{col.label}<span className="num ml-2 font-normal text-muted">{items.length}</span></h2>
                    <button type="button" aria-label={`Add task to ${col.label}`} onClick={() => openCreate({ status: col.value })} className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-ink"><Plus size={16} /></button>
                  </header>
                  <ul className="grid min-h-16 gap-2">
                    {items.map((t) => <Card key={t.id} task={t} today={today} moving={movingId === t.id} dragging={dragId === t.id}
                      onDragStart={(e, task) => { e.dataTransfer.setData("text/plain", task.id); e.dataTransfer.effectAllowed = "move"; setDragId(task.id); }}
                      onDragEnd={() => { setDragId(null); setOverCol(null); }} onOpen={openEdit} onMove={move} />)}
                    {!items.length && <li className="grid place-items-center rounded-xl border border-dashed border-line-strong py-8 text-[13px] text-muted">{active ? "Drop here" : "No tasks"}</li>}
                  </ul>
                </section>
              );
            })}
          </div>
          {total > LIMIT && <p className="mt-4 text-[13px] text-muted">Showing the {LIMIT} highest-priority tasks of {total}. Use the Tasks page to see the rest.</p>}
          {total === 0 && <p className="mt-6 flex items-center gap-2 text-[13px] text-muted"><Columns3 size={15} aria-hidden />Your board is empty. Create a task and it will appear in To Do.</p>}
        </>
      )}
    </>
  );
}
