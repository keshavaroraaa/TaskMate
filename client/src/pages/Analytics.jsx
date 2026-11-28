import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { ChartColumn } from "lucide-react";
import { m } from "motion/react";
import AnimatedNumber from "../components/AnimatedNumber";
import { FiguresSkeleton, Skeleton } from "../components/Skeleton";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorBlock, Segmented, cx } from "../components/ui";
import { useTaskEditor } from "../context/TaskEditorContext";
import { useAsync } from "../hooks/useAsync";
import { statsApi, errorMessage } from "../lib/api";
import { PRIORITIES, STATUSES, fromDateStr, timeZone } from "../lib/format";
import { springSoft } from "../lib/motion";

const shortDate = (s) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(fromDateStr(s));

function Figure({ label, value, suffix, tone, note }) {
  return (
    <div className="py-4 pr-4 sm:py-1">
      <span className="block text-[13px] text-muted">{label}</span>
      <AnimatedNumber value={value} suffix={suffix} className={cx("mt-1.5 block text-[34px] font-semibold leading-none tracking-[-0.035em]", tone)} />
      {note && <span className="mt-1.5 block text-xs text-muted">{note}</span>}
    </div>
  );
}

function BarList({ rows, total, label }) {
  return (
    <ul className="grid gap-3.5" aria-label={label}>
      {rows.map((r) => {
        const pct = total ? Math.round((r.value / total) * 100) : 0;
        return (
          <li key={r.label}>
            <div className="mb-1.5 flex items-baseline justify-between text-sm"><span>{r.label}</span><span className="num text-ink-2">{r.value}<span className="ml-2 text-muted">{pct}%</span></span></div>
            <div className="h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${r.label}: ${r.value} of ${total}`}><m.div className="h-full rounded-full" style={{ background: r.color }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={springSoft} /></div>
          </li>
        );
      })}
    </ul>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] shadow-pop">
      <div className="mb-1 font-medium">{shortDate(label)}</div>
      {payload.map((p) => <div key={p.dataKey} className="flex items-center gap-2 text-ink-2"><span className="size-2 rounded-full" style={{ background: p.color }} />{p.name}<span className="num ml-auto pl-4 text-ink">{p.value}</span></div>)}
    </div>
  );
}

export default function Analytics() {
  const { version } = useTaskEditor();
  const [days, setDays] = useState(14);
  const summary = useAsync(() => statsApi.summary(timeZone()).then((r) => r.data), [version]);
  const trends = useAsync(() => statsApi.trends(timeZone(), days).then((r) => r.data), [days, version]);
  const s = summary.data;

  if (summary.loading && !s) return <><PageHeader title="Analytics" /><FiguresSkeleton n={4} /><Skeleton className="mt-10 h-64 w-full rounded-xl" /></>;
  if (summary.error && !s) return <><PageHeader title="Analytics" /><ErrorBlock message={errorMessage(summary.error)} onRetry={summary.reload} /></>;
  if (s.totals.total === 0) return <><PageHeader title="Analytics" /><EmptyState icon={ChartColumn} title="No data to analyze yet">Create and complete a few tasks and your trends and breakdowns will appear here.</EmptyState></>;

  const t = s.totals;
  const priorityColor = { low: "var(--muted)", medium: "var(--info)", high: "var(--warn)", urgent: "var(--danger)" };
  const statusColor = { todo: "var(--line-strong)", in_progress: "var(--info)", completed: "var(--accent)" };

  return (
    <>
      <PageHeader title="Analytics" subtitle="Calculated live from your tasks." />

      <div className="grid grid-cols-2 divide-line border-y border-line sm:grid-cols-4 sm:divide-x [&>*]:sm:px-5 [&>*:first-child]:sm:pl-0">
        <Figure label="Completed" value={t.completed} tone="text-accent" note={`of ${t.total} tasks`} />
        <Figure label="Pending" value={t.pending} note="not started" />
        <Figure label="Completion rate" value={t.completionRate} suffix="%" />
        <Figure label="Overdue" value={t.overdue} tone={t.overdue ? "text-danger" : undefined} note={t.overdue ? "need attention" : "all on track"} />
      </div>

      <section className="mt-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Productivity trend</h2>
            <p className="mt-0.5 text-[13px] text-muted num">{trends.data ? `${trends.data.completedInRange} completed, ${trends.data.createdInRange} created in the last ${days} days` : " "}</p>
          </div>
          <Segmented label="Trend range" value={days} onChange={setDays} options={[{ value: 7, label: "7 days" }, { value: 14, label: "14 days" }, { value: 30, label: "30 days" }]} />
        </div>
        <div className="h-64 w-full" aria-busy={trends.loading}>
          {trends.error && !trends.data ? <ErrorBlock message={errorMessage(trends.error)} onRetry={trends.reload} /> : trends.data && (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends.data.series} margin={{ top: 4, right: 4, left: -24, bottom: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} interval="preserveStartEnd" minTickGap={24} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--sunken)" }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 13, color: "var(--ink-2)" }} />
                <Bar dataKey="created" name="Created" fill="var(--line-strong)" radius={[3, 3, 0, 0]} maxBarSize={14} />
                <Bar dataKey="completed" name="Completed" fill="var(--accent)" radius={[3, 3, 0, 0]} maxBarSize={14} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <div className="mt-10 grid gap-10 md:grid-cols-2">
        <section>
          <h2 className="mb-4 border-b border-line pb-2 text-base font-semibold">By status</h2>
          <BarList label="Tasks by status" total={t.total} rows={STATUSES.map((x) => ({ label: x.label, value: s.byStatus[x.value], color: statusColor[x.value] }))} />
        </section>
        <section>
          <h2 className="mb-4 border-b border-line pb-2 text-base font-semibold">By priority</h2>
          <BarList label="Tasks by priority" total={t.total} rows={[...PRIORITIES].reverse().map((x) => ({ label: x.label, value: s.byPriority[x.value], color: priorityColor[x.value] }))} />
        </section>
      </div>
    </>
  );
}
