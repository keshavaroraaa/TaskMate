import { Pencil, Trash2, Tag, CalendarDays } from "lucide-react";
import { m } from "motion/react";
import TaskCheck from "./TaskCheck";
import { Menu, PriorityMark, StatusPill, cx } from "./ui";
import { formatDue, isOverdue } from "../lib/format";
import { spring } from "../lib/motion";

/**
 * One task in a list. It is a motion element so rows slide in when created, slide out when deleted,
 * and neighbours glide into the gap (layout="position"); parents wrap lists in <AnimatePresence mode="popLayout">.
 * `ref` is a normal prop in React 19; popLayout needs it forwarded to the DOM node.
 */
export default function TaskRow({ task, today, busy, onToggle, onEdit, onDelete, showStatus = false, ref }) {
  const done = task.status === "completed";
  const overdue = isOverdue(task, today);
  return (
    <m.li ref={ref} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -18, transition: { duration: 0.16 } }} transition={spring}
      className="group -mx-2 flex items-start gap-3 rounded-lg border-b border-line/70 px-2 py-3 transition-colors last:border-b-0 hover:bg-sunken/55">
      <div className="pt-0.5"><TaskCheck done={done} title={task.title} disabled={busy} onToggle={() => onToggle(task)} /></div>
      <button type="button" onClick={() => onEdit(task)} className="min-w-0 flex-1 rounded-md text-left">
        <span className={cx("title-strike block truncate text-[15px] leading-snug tracking-[-0.011em]", done ? "text-muted" : "text-ink")} data-done={done}>{task.title}</span>
        {task.description && !done && <span className="mt-0.5 line-clamp-1 block text-[13px] text-muted">{task.description}</span>}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
          {task.dueDate && (
            <span className={cx("inline-flex items-center gap-1 num", overdue && "font-medium text-danger")}>
              <CalendarDays size={13} aria-hidden />{formatDue(task.dueDate, today)}{overdue && <span className="sr-only"> (overdue)</span>}
            </span>
          )}
          <PriorityMark priority={task.priority} />
          <span className="text-muted">{task.category}</span>
          {task.tags.slice(0, 3).map((t) => <span key={t} className="inline-flex items-center gap-0.5 text-muted"><Tag size={11} aria-hidden />{t}</span>)}
          {task.tags.length > 3 && <span className="text-muted">+{task.tags.length - 3}</span>}
          {showStatus && <StatusPill status={task.status} />}
        </span>
      </button>
      <div className="opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <Menu label={`Actions for "${task.title}"`} items={[
          { label: "Edit", icon: <Pencil size={14} />, onClick: () => onEdit(task) },
          { label: "Delete", icon: <Trash2 size={14} />, danger: true, onClick: () => onDelete(task) },
        ]} />
      </div>
    </m.li>
  );
}
