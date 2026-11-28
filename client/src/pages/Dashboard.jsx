import { Link } from "react-router-dom";
import { CheckCheck, ArrowRight } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import PageHeader from "../components/PageHeader";
import TaskRow from "../components/TaskRow";
import AnimatedNumber from "../components/AnimatedNumber";
import { FiguresSkeleton, RowsSkeleton } from "../components/Skeleton";
import { EmptyState, ErrorBlock, Button, cx } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useTaskEditor } from "../context/TaskEditorContext";
import { useAsync } from "../hooks/useAsync";
import { useTaskActions } from "../hooks/useTaskActions";
import { statsApi, errorMessage } from "../lib/api";
import { formatLong, greeting, timeAgo, timeZone, todayStr } from "../lib/format";
import { fadeUp, springSoft } from "../lib/motion";

function Figure({ label, value, tone, to }) {
  const body = (
    <>
      <span className="block text-[13px] text-muted">{label}</span>
      <AnimatedNumber value={value} className={cx("mt-1.5 block text-[34px] font-semibold leading-none tracking-[-0.035em]", tone)} />
    </>
  );
  const cls = "block py-4 pr-4 sm:py-1";
  return to ? <Link to={to} className={cx(cls, "rounded-md transition-colors hover:bg-sunken/60")}>{body}</Link> : <div className={cls}>{body}</div>;
}

function Section({ title, action, children, index = 0 }) {
  return (
    <m.section variants={fadeUp} custom={index} initial="hidden" animate="show">
      <div className="mb-1 flex items-center justify-between border-b border-line pb-2.5">
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>{action}
      </div>
      {children}
    </m.section>
  );
}

const VERB = { created: "Created", updated: "Edited", completed: "Completed", reopened: "Reopened", moved: "Moved", deleted: "Deleted" };

export default function Dashboard() {
  const { user } = useAuth();
  const { version, openCreate } = useTaskEditor();
  const actions = useTaskActions();
  const summary = useAsync(() => statsApi.summary(timeZone()).then((r) => r.data), [version]);
  const activity = useAsync(() => statsApi.activity().then((r) => r.data), [version]);

  const today = summary.data?.today || todayStr();
  const t = summary.data?.totals;
  const rows = (list) => (
    <ul>
      <AnimatePresence initial={false} mode="popLayout">
        {list.map((task) => <TaskRow key={task.id} task={task} today={today} busy={actions.busyId === task.id} onToggle={actions.toggle} onEdit={actions.edit} onDelete={actions.askDelete} />)}
      </AnimatePresence>
    </ul>
  );

  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name.split(" ")[0]}`} subtitle={formatLong()}>
        <Button variant="primary" onClick={() => openCreate()}>New task</Button>
      </PageHeader>

      {summary.loading && !summary.data ? (
        <><FiguresSkeleton /><div className="mt-10"><RowsSkeleton rows={4} /></div></>
      ) : summary.error && !summary.data ? (
        <ErrorBlock message={errorMessage(summary.error)} onRetry={summary.reload} />
      ) : t.total === 0 ? (
        <EmptyState icon={CheckCheck} title="Nothing here yet" action={<Button variant="primary" onClick={() => openCreate()}>Create your first task</Button>}>
          Add a task and your dashboard will fill in with what's due, what's overdue, and how much you've finished.
        </EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 divide-line border-y border-line sm:grid-cols-5 sm:divide-x [&>*]:sm:px-5 [&>*:first-child]:sm:pl-0">
            <Figure label="Total" value={t.total} />
            <Figure label="To do" value={t.pending} />
            <Figure label="In progress" value={t.inProgress} />
            <Figure label="Completed" value={t.completed} tone="text-accent" />
            <Figure label="Overdue" value={t.overdue} tone={t.overdue ? "text-danger" : undefined} to={t.overdue ? "/tasks?due=overdue" : undefined} />
          </div>

          <div className="mt-5 flex items-center gap-3 text-[13px] text-ink-2">
            <span className="shrink-0">Completion</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={t.completionRate} aria-valuemin={0} aria-valuemax={100} aria-label="Completion rate">
              <m.div className="h-full rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${t.completionRate}%` }} transition={springSoft} />
            </div>
            <AnimatedNumber value={t.completionRate} suffix="%" className="w-10 shrink-0 text-right font-medium text-ink" />
          </div>

          <div className="mt-11 grid gap-11 lg:grid-cols-[1fr_300px]">
            <div className="grid gap-11">
              <Section index={0} title="Today" action={<span className="num text-[13px] text-muted">{summary.data.todayTasks.length} due</span>}>
                {summary.data.todayTasks.length ? rows(summary.data.todayTasks) : <p className="py-6 text-sm text-muted">Nothing is due today.</p>}
              </Section>
              <Section index={1} title="Coming up" action={<Link to="/calendar" className="inline-flex items-center gap-1 text-[13px] text-ink-2 transition-colors hover:text-ink">Calendar<ArrowRight size={13} /></Link>}>
                {summary.data.upcoming.length ? rows(summary.data.upcoming) : <p className="py-6 text-sm text-muted">No deadlines in the next 7 days.</p>}
              </Section>
            </div>

            <Section index={2} title="Recent activity" action={<Link to="/activity" className="inline-flex items-center gap-1 text-[13px] text-ink-2 transition-colors hover:text-ink">All<ArrowRight size={13} /></Link>}>
              {activity.loading && !activity.data ? <RowsSkeleton rows={4} /> : activity.error ? (
                <p className="py-6 text-sm text-muted">Couldn't load activity. <button className="underline" onClick={() => activity.reload()}>Retry</button></p>
              ) : activity.data?.length ? (
                <ol className="relative mt-3 grid gap-4 border-l border-line pl-4">
                  {activity.data.slice(0, 10).map((a) => (
                    <li key={a.id} className="relative text-[13px] leading-snug">
                      <span className="absolute -left-[21px] top-1.5 size-2 rounded-full border-2 border-surface bg-line-strong" aria-hidden />
                      <span className="text-ink">{a.details || VERB[a.action]}</span>
                      <span className="num mt-0.5 block text-xs text-muted">{timeAgo(a.createdAt)}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="py-6 text-sm text-muted">Activity appears here as you work.</p>}
            </Section>
          </div>
        </>
      )}
      {actions.dialog}
    </>
  );
}
