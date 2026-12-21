import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Clock3,
  ListTodo,
  Plus,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";

import { EmptyState } from "../components/empty-state";
import { QueryError } from "../components/query-error";
import { DueDateBadge, PriorityBadge, StatusBadge } from "../components/task-badges";
import { useTaskEditor } from "../components/task-editor";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { useAllTasks, useStats } from "../hooks/use-tasks";
import { errorMessage } from "../lib/api";
import {
  PRIORITY_META,
  PRIORITY_ORDER,
  STATUS_META,
  STATUS_ORDER,
} from "../lib/task-meta";
import { cn } from "../lib/utils";

const todayFormatter = new Intl.DateTimeFormat("en", {
  weekday: "long",
  month: "long",
  day: "numeric",
});

function StatCard({
  label,
  value,
  hint,
  icon,
  iconClass,
}: {
  label: string;
  value: number | string;
  hint: string;
  icon: ReactNode;
  iconClass: string;
}) {
  return (
    <div className="surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {label}
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {value}
          </p>
        </div>
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl [&_svg]:h-[18px] [&_svg]:w-[18px]",
            iconClass,
          )}
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="surface p-4 sm:p-5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-3 h-8 w-14" />
          <Skeleton className="mt-4 h-3 w-28" />
        </div>
      ))}
    </div>
  );
}

function UpNextSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex gap-3">
          <Skeleton className="mt-1 h-5 w-5 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-full max-w-sm" />
            <div className="flex gap-2">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-5 w-14" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardPage() {
  const statsQuery = useStats();
  const upNextQuery = useAllTasks({ sort: "due_date", order: "asc" });
  const { openCreate } = useTaskEditor();

  const stats = statsQuery.data;
  const activeTasks = (upNextQuery.data ?? [])
    .filter((task) => task.status !== "done")
    .slice(0, 5);
  const totalForBars = stats?.total ?? 0;
  const percent = (count: number) =>
    totalForBars > 0 ? Math.round((count / totalForBars) * 100) : 0;

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Overview
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
            Here’s your workspace on {todayFormatter.format(new Date())}.
          </p>
        </div>
        <Button variant="outline" asChild className="self-start sm:self-auto">
          <Link to="/tasks">
            View all tasks
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>

      <section aria-label="Workspace summary">
        {statsQuery.isPending ? (
          <StatsSkeleton />
        ) : statsQuery.isError ? (
          <QueryError
            title="Could not load your summary"
            message={errorMessage(statsQuery.error)}
            onRetry={() => void statsQuery.refetch()}
          />
        ) : stats ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <StatCard
              label="Total tasks"
              value={stats.total}
              hint={`${stats.by_status.todo} to do · ${stats.by_status.in_progress} in progress`}
              icon={<ListTodo />}
              iconClass="bg-accent text-accent-foreground"
            />
            <StatCard
              label="Active"
              value={stats.active}
              hint={`${stats.due_soon} due within 7 days`}
              icon={<Clock3 />}
              iconClass="bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300"
            />
            <StatCard
              label="Completed"
              value={stats.completed}
              hint={`${stats.completion_rate}% completion rate`}
              icon={<CheckCircle2 />}
              iconClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300"
            />
            <StatCard
              label="Overdue"
              value={stats.overdue}
              hint={stats.overdue > 0 ? "Needs attention" : "Nothing overdue"}
              icon={<AlertTriangle />}
              iconClass={cn(
                stats.overdue > 0
                  ? "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300"
                  : "bg-muted text-muted-foreground",
              )}
            />
          </div>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section aria-label="Up next" className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-4">
              <div className="space-y-1.5">
                <CardTitle>Up next</CardTitle>
                <CardDescription>
                  Active tasks ordered by due date so the next step is always clear.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild className="-mr-2 shrink-0">
                <Link to="/tasks">
                  All tasks
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {upNextQuery.isPending ? (
                <UpNextSkeleton />
              ) : upNextQuery.isError ? (
                <div
                  role="alert"
                  className="flex flex-col items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-8 text-center"
                >
                  <p className="text-sm text-destructive">
                    Could not load active tasks: {errorMessage(upNextQuery.error)}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void upNextQuery.refetch()}
                  >
                    Try again
                  </Button>
                </div>
              ) : activeTasks.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 aria-hidden="true" />}
                  title="All clear"
                  description="No active tasks right now. Create a new task to keep things moving."
                  className="border-0 bg-transparent py-8"
                  action={
                    <>
                      <Button onClick={openCreate}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New task
                      </Button>
                      <Button variant="outline" asChild>
                        <Link to="/tasks">Review all tasks</Link>
                      </Button>
                    </>
                  }
                />
              ) : (
                <ul className="divide-y">
                  {activeTasks.map((task) => (
                    <li key={task.id}>
                      <Link
                        to={`/tasks?task=${task.id}`}
                        className="group -mx-2 flex items-start gap-3 rounded-lg px-2 py-3 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
                            task.status === "in_progress"
                              ? "border-blue-500 bg-blue-500/10"
                              : "border-slate-300 dark:border-slate-600",
                          )}
                          aria-hidden="true"
                        >
                          {task.status === "in_progress" ? (
                            <span className="h-2 w-2 rounded-full bg-blue-500" />
                          ) : (
                            <CircleDashed className="h-3 w-3 text-slate-400" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                            <p className="text-sm font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
                              {task.title}
                            </p>
                            <DueDateBadge dueDate={task.due_date} />
                          </div>
                          {task.description && (
                            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                              {task.description}
                            </p>
                          )}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <StatusBadge status={task.status} />
                            <PriorityBadge priority={task.priority} />
                          </div>
                        </div>
                        <ChevronRight
                          className="mt-1 hidden h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </section>

        {stats && (
          <section aria-label="Task breakdown" className="space-y-6">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Status breakdown</CardTitle>
                <CardDescription>Where your tasks stand right now.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5">
                {STATUS_ORDER.map((status) => {
                  const meta = STATUS_META[status];
                  const count = stats.by_status[status];
                  const width = percent(count);
                  return (
                    <div key={status}>
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-foreground">
                          <span
                            className={cn("h-2 w-2 rounded-full", meta.dotClass)}
                            aria-hidden="true"
                          />
                          {meta.label}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {count} · {width}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full rounded-full transition-all", meta.dotClass)}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <TrendingUp className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Priority mix
                </CardTitle>
                <CardDescription>How urgent your workload is.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5">
                {PRIORITY_ORDER.map((priority) => {
                  const meta = PRIORITY_META[priority];
                  const count = stats.by_priority[priority];
                  const width = percent(count);
                  return (
                    <div key={priority}>
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-foreground">
                          <span
                            className={cn("h-2 w-2 rounded-full", meta.dotClass)}
                            aria-hidden="true"
                          />
                          {meta.label} priority
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {count} · {width}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full rounded-full transition-all", meta.dotClass)}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </section>
        )}
      </div>
    </div>
  );
}
