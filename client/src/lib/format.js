export const STATUSES = [
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
];
export const PRIORITIES = [
  { value: "low", label: "Low", rank: 0 },
  { value: "medium", label: "Medium", rank: 1 },
  { value: "high", label: "High", rank: 2 },
  { value: "urgent", label: "Urgent", rank: 3 },
];
export const statusLabel = (v) => STATUSES.find((s) => s.value === v)?.label ?? v;
export const priorityLabel = (v) => PRIORITIES.find((p) => p.value === v)?.label ?? v;

export const timeZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
};

const pad = (n) => String(n).padStart(2, "0");
/** Local calendar date as YYYY-MM-DD (not UTC: a task due "today" must match the person's today). */
export const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toDateStr(new Date());
/** Parses YYYY-MM-DD as a local date at noon (immune to DST edges). */
export const fromDateStr = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
export const addDaysStr = (s, n) => { const d = fromDateStr(s); d.setDate(d.getDate() + n); return toDateStr(d); };
export const diffDays = (a, b) => Math.round((fromDateStr(a) - fromDateStr(b)) / 86400000);

export function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const fmt = (opts) => new Intl.DateTimeFormat(undefined, opts);
export const formatLong = (date = new Date()) => fmt({ weekday: "long", day: "numeric", month: "long" }).format(date);

/** "Today", "Tomorrow", "Yesterday", "Mon, 3 Mar" (adds the year when it is not this year). */
export function formatDue(dateStr, today = todayStr()) {
  if (!dateStr) return "";
  const diff = diffDays(dateStr, today);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const d = fromDateStr(dateStr);
  const sameYear = d.getFullYear() === fromDateStr(today).getFullYear();
  return fmt({ weekday: diff > -7 && diff < 7 ? "short" : undefined, day: "numeric", month: "short", year: sameYear ? undefined : "numeric" }).format(d);
}

export const isOverdue = (task, today = todayStr()) => !!task.dueDate && task.status !== "completed" && task.dueDate < today;

export function timeAgo(iso, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return fmt({ day: "numeric", month: "short" }).format(new Date(iso));
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
