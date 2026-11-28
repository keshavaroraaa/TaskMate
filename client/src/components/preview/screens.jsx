import { CalendarDays, ChartColumn, Columns3, History, LayoutDashboard, ListChecks, Plus, Settings } from "lucide-react";
import { m, useMotionValue, useTransform } from "motion/react";
import { Logo, PriorityMark, cx } from "../ui";
import TaskRow from "../TaskRow";
import { addDaysStr, fromDateStr, toDateStr, todayStr } from "../../lib/format";
import { sampleData } from "./data";

const NAV = [
  ["Dashboard", LayoutDashboard], ["Tasks", ListChecks], ["Board", Columns3], ["Calendar", CalendarDays], ["Analytics", ChartColumn], ["Activity", History],
];
const noop = () => {};

/** The TaskMate window chrome: sidebar + raised content panel, same proportions and tokens as the real app. */
export function PreviewWindow({ active = "Dashboard", children }) {
  return (
    <div className="flex h-full w-full overflow-hidden rounded-2xl bg-bg shadow-s3">
      <div className="flex w-[178px] shrink-0 flex-col px-3 pb-3 pt-4">
        <div className="px-1.5"><Logo size={22} /></div>
        <div className="mt-4 flex h-9 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-ink shadow-s1"><Plus size={15} />New task</div>
        <div className="mt-4 grid gap-0.5">
          {NAV.map(([label, Icon]) => (
            <div key={label} className={cx("flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px]", label === active ? "bg-surface font-medium text-ink shadow-s1" : "text-ink-2")}>
              <Icon size={15} strokeWidth={1.8} aria-hidden />{label}
            </div>
          ))}
        </div>
        <div className="mt-auto flex h-8 items-center gap-2.5 px-2.5 text-[13px] text-ink-2"><Settings size={15} strokeWidth={1.8} aria-hidden />Settings</div>
      </div>
      <div className="my-2 mr-2 min-w-0 flex-1 overflow-hidden rounded-xl bg-surface shadow-s2">{children}</div>
    </div>
  );
}

export function DashboardScreen() {
  const { todayTasks, today } = sampleData();
  const figs = [["Total", 22, ""], ["To do", 9, ""], ["In progress", 3, ""], ["Completed", 10, "text-accent"], ["Overdue", 3, "text-danger"]];
  return (
    <div className="px-7 pt-6">
      <div className="text-[26px] font-semibold tracking-[-0.03em]">Good morning, Keshav</div>
      <div className="mt-1 text-[13px] text-muted">Your day, in order</div>
      <div className="mt-5 grid grid-cols-5 divide-x divide-line border-y border-line">
        {figs.map(([l, v, c]) => (
          <div key={l} className="py-3 pl-4 first:pl-0"><div className="text-[12px] text-muted">{l}</div><div className={cx("num mt-1 text-[26px] font-semibold leading-none tracking-[-0.035em]", c)}>{v}</div></div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-3 text-[12px] text-ink-2">
        Completion<div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken"><div className="h-full w-[45%] rounded-full bg-accent" /></div><span className="num font-medium text-ink">45%</span>
      </div>
      <div className="mt-6 border-b border-line pb-2 text-[13px] font-semibold">Today</div>
      <ul>{todayTasks.map((task) => <TaskRow key={task.id} task={task} today={today} onToggle={noop} onEdit={noop} onDelete={noop} />)}</ul>
    </div>
  );
}

function MiniCard({ task, today, lifted }) {
  return (
    <div className={cx("rounded-xl bg-surface p-3", lifted ? "shadow-s3" : "shadow-s1")}>
      <div className={cx("text-[13px] leading-snug tracking-[-0.01em]", task.status === "completed" && "text-muted line-through")}>{task.title}</div>
      <div className="mt-2 flex items-center gap-3 text-[12px]"><PriorityMark priority={task.priority} /><span className="text-muted">{task.category}</span></div>
    </div>
  );
}
export { MiniCard };

/**
 * Kanban preview. When `progress` (a Motion value 0..1) is given, one card lifts out of To Do and travels
 * through In Progress into Completed as the page scrolls: the same "drop saves instantly" story the real board tells.
 */
export function BoardScreen({ progress }) {
  const { columns, travelling, today } = sampleData();
  const cols = [["To Do", columns.todo, true], ["In Progress", columns.in_progress, false], ["Completed", columns.completed, true]];
  const idle = useMotionValue(0); // a real (constant) motion value when the preview is static
  const tx = useTransform(progress ?? idle, (v) => `translateX(calc(${Math.min(2, Math.max(0, v * 2))} * (100% + 0.75rem)))`);
  const lift = progress ? "scale(1.03)" : "none";
  return (
    <div className="relative px-7 pt-6">
      <div className="text-[26px] font-semibold tracking-[-0.03em]">Board</div>
      <div className="mt-1 text-[13px] text-muted">Drag cards between columns. Changes save as you drop.</div>
      <div className="relative mt-5 grid grid-cols-3 gap-3">
        {cols.map(([label, items, reserve], ci) => (
          <div key={label} className="rounded-2xl bg-sunken/55 p-2">
            <div className="px-1.5 pb-2 pt-1 text-[13px] font-semibold">{label}<span className="num ml-2 font-normal text-muted">{items.length}</span></div>
            <div className="grid gap-2">
              {reserve && ci === 0 && <div className="h-[68px] rounded-xl border border-dashed border-line-strong" />}
              {reserve && ci === 2 && <div className="h-[68px] rounded-xl border border-dashed border-line-strong" />}
              {items.map((t) => <MiniCard key={t.id} task={t} today={today} />)}
            </div>
          </div>
        ))}
        <m.div className="absolute left-0 top-[38px] z-10" style={{ width: "calc((100% - 1.5rem) / 3)", transform: tx }}>
          <div style={{ transform: lift, transformOrigin: "center" }}><MiniCard task={travelling} today={today} lifted /></div>
        </m.div>
      </div>
    </div>
  );
}

export function CalendarScreen() {
  const { today } = sampleData();
  const now = fromDateStr(today);
  const first = toDateStr(new Date(now.getFullYear(), now.getMonth(), 1, 12));
  const off = (fromDateStr(first).getDay() + 6) % 7;
  const start = addDaysStr(first, -off);
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((off + dim) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDaysStr(start, i));
  const chips = { [addDaysStr(today, 0)]: [["Finalize Q4 roadmap", "bg-danger"], ["Reply to comments", "bg-warn"]], [addDaysStr(today, 1)]: [["Review PR #142", "bg-info"]], [addDaysStr(today, 2)]: [["Friday demo slides", "bg-warn"]], [addDaysStr(today, -2)]: [["Fix login bug", "bg-danger"]], [addDaysStr(today, 4)]: [["Weekend hike", "bg-muted"]], [addDaysStr(today, 6)]: [["Onboarding emails", "bg-info"]] };
  const month = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(now);
  return (
    <div className="px-7 pt-6">
      <div className="text-[26px] font-semibold tracking-[-0.03em]">Calendar</div>
      <div className="mt-1 text-[13px] text-muted">Tasks by due date.</div>
      <div className="mt-4 text-[15px] font-semibold tracking-tight">{month}</div>
      <div className="mt-2.5 overflow-hidden rounded-xl bg-surface-2 shadow-s1">
        <div className="grid grid-cols-7 border-b border-line bg-sunken/50 text-center text-[11px] text-muted">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => <div key={w} className="py-1.5">{w}</div>)}</div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const inMonth = d.slice(0, 7) === today.slice(0, 7);
            return (
              <div key={d} className={cx("h-[58px] border-b border-r border-line p-1 [&:nth-child(7n)]:border-r-0", !inMonth && "bg-sunken/40")}>
                <span className={cx("num grid size-5 place-items-center rounded-full text-[11px]", d === today ? "bg-accent font-semibold text-accent-ink" : inMonth ? "text-ink" : "text-muted")}>{Number(d.slice(8))}</span>
                {(chips[d] || []).slice(0, 2).map(([label, dot]) => <div key={label} className="mt-0.5 flex items-center gap-1 truncate rounded bg-sunken px-1 text-[10px] text-ink-2"><span className={cx("size-1.5 shrink-0 rounded-full", dot)} /><span className="truncate">{label}</span></div>)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
export { todayStr };