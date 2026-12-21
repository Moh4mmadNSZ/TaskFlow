import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  List,
  ListTodo,
  Loader2,
  Plus,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { DeleteTaskDialog } from "../components/delete-task-dialog";
import { EmptyState } from "../components/empty-state";
import { QueryError } from "../components/query-error";
import { TaskDetailDialog } from "../components/task-detail-dialog";
import { useTaskEditor } from "../components/task-editor";
import { TaskBoardCard, TaskRow, type TaskActionHandlers } from "../components/task-item";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { useDebouncedValue } from "../hooks/use-debounced-value";
import { useStatusMutation } from "../hooks/use-status-mutation";
import { useAllTasks, useTasks } from "../hooks/use-tasks";
import { errorMessage } from "../lib/api";
import {
  PRIORITY_META,
  PRIORITY_ORDER,
  SORT_OPTIONS,
  STATUS_META,
  STATUS_ORDER,
  parseSort,
} from "../lib/task-meta";
import type { Task, TaskPriority, TaskStatus } from "../lib/types";
import { cn } from "../lib/utils";
import { usePreferences } from "../providers/preferences";

const PAGE_SIZE = 8;
const DEFAULT_SORT = "created_at:desc";

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border bg-card py-1 pl-2 pr-1 text-xs font-medium text-foreground">
      {label}
      <button
        type="button"
        aria-label={`Remove filter ${label}`}
        onClick={onRemove}
        className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </span>
  );
}

function TaskListSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="surface p-4">
          <div className="flex gap-3">
            <Skeleton className="h-5 w-5 rounded-full" />
            <div className="flex-1 space-y-2.5">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-full max-w-md" />
              <div className="flex gap-2">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-5 w-16" />
                <Skeleton className="h-5 w-24" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3" aria-hidden="true">
      {STATUS_ORDER.map((status) => (
        <div key={status} className="rounded-xl border bg-muted/25 p-3">
          <Skeleton className="mb-3 h-6 w-28" />
          <div className="space-y-2.5">
            <Skeleton className="h-28 w-full rounded-lg" />
            <Skeleton className="h-28 w-full rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TasksPage() {
  const { defaultView } = usePreferences();
  const { openCreate, openEdit } = useTaskEditor();
  const [searchParams, setSearchParams] = useSearchParams();

  const [view, setView] = React.useState<"list" | "board">(defaultView);
  const [searchInput, setSearchInput] = React.useState("");
  const search = useDebouncedValue(searchInput.trim(), 300);
  const [statusFilter, setStatusFilter] = React.useState<TaskStatus | "all">("all");
  const [priorityFilter, setPriorityFilter] = React.useState<TaskPriority | "all">("all");
  const [sortValue, setSortValue] = React.useState(DEFAULT_SORT);
  const [page, setPage] = React.useState(1);

  const [deleteTarget, setDeleteTarget] = React.useState<Task | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const { sort, order } = parseSort(sortValue);

  const queryParams = React.useMemo(
    () => ({
      q: search || undefined,
      status: statusFilter === "all" ? undefined : statusFilter,
      priority: priorityFilter === "all" ? undefined : priorityFilter,
      sort,
      order,
    }),
    [search, statusFilter, priorityFilter, sort, order],
  );

  const listQuery = useTasks({ ...queryParams, page, page_size: PAGE_SIZE }, view === "list");
  const boardQuery = useAllTasks(queryParams, view === "board");
  const statusMutation = useStatusMutation();

  const listData = listQuery.data;

  function changeSearch(value: string) {
    setSearchInput(value);
    setPage(1);
  }

  function changeStatusFilter(value: TaskStatus | "all") {
    setStatusFilter(value);
    setPage(1);
  }

  function changePriorityFilter(value: TaskPriority | "all") {
    setPriorityFilter(value);
    setPage(1);
  }

  function changeSort(value: string) {
    setSortValue(value);
    setPage(1);
  }

  const taskParam = searchParams.get("task");
  const detailId = taskParam && /^\d+$/.test(taskParam) ? Number(taskParam) : null;

  function setDetailId(id: number | null) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (id === null) next.delete("task");
        else next.set("task", String(id));
        return next;
      },
      { replace: true },
    );
  }

  function requestDelete(task: Task) {
    setDeleteTarget(task);
    setDeleteOpen(true);
    if (detailId === task.id) setDetailId(null);
  }

  function handleStatusChange(task: Task, status: TaskStatus) {
    statusMutation.mutate({ id: task.id, status });
  }

  const pendingId = statusMutation.isPending ? statusMutation.variables?.id : undefined;
  const actionHandlers: TaskActionHandlers = {
    onView: (task) => setDetailId(task.id),
    onEdit: openEdit,
    onDelete: requestDelete,
    onStatusChange: handleStatusChange,
    pending: false,
  };

  function clearFilters() {
    setSearchInput("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setSortValue(DEFAULT_SORT);
    setPage(1);
  }

  const hasActiveFilters =
    searchInput.trim() !== "" ||
    statusFilter !== "all" ||
    priorityFilter !== "all" ||
    sortValue !== DEFAULT_SORT;
  const serverHasFilters = Boolean(search) || statusFilter !== "all" || priorityFilter !== "all";

  const sortLabel = SORT_OPTIONS.find((option) => option.value === sortValue)?.label ?? sortValue;

  const emptyState = (icon: React.ReactNode) =>
    serverHasFilters ? (
      <EmptyState
        icon={<SearchX aria-hidden="true" />}
        title="No tasks match"
        description="Try a different search term or clear the active filters to see all of your tasks."
        action={
          <Button variant="outline" onClick={clearFilters}>
            Clear filters
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={icon}
        title="No tasks yet"
        description="Capture your first task and start moving work from To do to Done."
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create your first task
          </Button>
        }
      />
    );

  function renderList() {
    if (listQuery.isPending) return <TaskListSkeleton />;

    if (listQuery.isError && !listQuery.data) {
      return (
        <QueryError
          title="Could not load tasks"
          message={errorMessage(listQuery.error)}
          onRetry={() => void listQuery.refetch()}
        />
      );
    }

    const data = listQuery.data;
    if (!data) return null;
    const items = data.items;
    const total = data.total;

    const startIndex = total === 0 ? 0 : (data.page - 1) * data.page_size + 1;
    const endIndex = Math.min(total, startIndex + items.length - 1);

    return (
      <div className="space-y-4">
        {listQuery.isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            <span>Could not refresh tasks: {errorMessage(listQuery.error)}</span>
            <Button variant="outline" size="sm" onClick={() => void listQuery.refetch()}>
              Retry
            </Button>
          </div>
        )}

        {items.length === 0 ? (
          emptyState(<ListTodo aria-hidden="true" />)
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" role="status">
                Showing <span className="font-medium text-foreground">{startIndex}</span>–
                <span className="font-medium text-foreground">{endIndex}</span> of{" "}
                <span className="font-medium text-foreground">{total}</span>{" "}
                {total === 1 ? "task" : "tasks"}
              </p>
              {listQuery.isFetching && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Updating…
                </span>
              )}
            </div>

            <div className="space-y-3">
              {items.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  {...actionHandlers}
                  pending={pendingId === task.id}
                />
              ))}
            </div>

            {data.total_pages > 1 && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <p className="text-xs text-muted-foreground">
                  Page {data.page} of {data.total_pages}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={data.page <= 1 || listQuery.isFetching}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPage((current) => Math.min(data.total_pages, current + 1))
                    }
                    disabled={data.page >= data.total_pages || listQuery.isFetching}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  function renderBoard() {
    if (boardQuery.isPending) return <BoardSkeleton />;

    if (boardQuery.isError && !boardQuery.data) {
      return (
        <QueryError
          title="Could not load the board"
          message={errorMessage(boardQuery.error)}
          onRetry={() => void boardQuery.refetch()}
        />
      );
    }

    const tasks = boardQuery.data ?? [];
    const visibleCount = tasks.length;

    return (
      <div className="space-y-4">
        {boardQuery.isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            <span>Could not refresh the board: {errorMessage(boardQuery.error)}</span>
            <Button variant="outline" size="sm" onClick={() => void boardQuery.refetch()}>
              Retry
            </Button>
          </div>
        )}

        {tasks.length === 0 ? (
          emptyState(<ListTodo aria-hidden="true" />)
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" role="status">
                <span className="font-medium text-foreground">{visibleCount}</span>{" "}
                {visibleCount === 1 ? "task" : "tasks"} on the board
              </p>
              {boardQuery.isFetching && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Updating…
                </span>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {STATUS_ORDER.map((status) => {
                const meta = STATUS_META[status];
                const columnTasks = tasks.filter((task) => task.status === status);
                return (
                  <section
                    key={status}
                    aria-label={`${meta.label} column`}
                    className={cn(
                      "flex min-h-[12rem] flex-col rounded-xl border border-t-4 bg-muted/25",
                      meta.columnClass,
                    )}
                  >
                    <header className="flex items-center justify-between gap-2 px-3.5 py-3">
                      <div>
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <span
                            className={cn("h-2 w-2 rounded-full", meta.dotClass)}
                            aria-hidden="true"
                          />
                          {meta.label}
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {meta.description}
                        </p>
                      </div>
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border bg-card px-1.5 text-xs font-semibold text-foreground">
                        {columnTasks.length}
                      </span>
                    </header>
                    <div className="flex flex-1 flex-col gap-2.5 px-2.5 pb-2.5">
                      {columnTasks.length === 0 ? (
                        <p className="flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                          {serverHasFilters ? "No matching tasks" : "No tasks here"}
                        </p>
                      ) : (
                        columnTasks.map((task) => (
                          <TaskBoardCard
                            key={task.id}
                            task={task}
                            {...actionHandlers}
                            pending={pendingId === task.id}
                          />
                        ))
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Tasks
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
            Search, filter, and move work from To do to Done.
          </p>
        </div>
        <Button onClick={openCreate} className="self-start sm:self-auto">
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add task
        </Button>
      </div>

      <div className="surface space-y-4 p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(event) => changeSearch(event.target.value)}
              placeholder="Search tasks…"
              aria-label="Search tasks"
              className="pl-9 pr-9"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => changeSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <Select
              value={statusFilter}
              onValueChange={(value) => changeStatusFilter(value as TaskStatus | "all")}
            >
              <SelectTrigger aria-label="Filter by status" className="sm:w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUS_ORDER.map((status) => (
                  <SelectItem key={status} value={status}>
                    {STATUS_META[status].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={priorityFilter}
              onValueChange={(value) => changePriorityFilter(value as TaskPriority | "all")}
            >
              <SelectTrigger aria-label="Filter by priority" className="sm:w-40">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All priorities</SelectItem>
                {PRIORITY_ORDER.map((priority) => (
                  <SelectItem key={priority} value={priority}>
                    {PRIORITY_META[priority].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sortValue} onValueChange={changeSort}>
              <SelectTrigger aria-label="Sort tasks" className="sm:w-44">
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div
              role="group"
              aria-label="Task view"
              className="col-span-2 inline-flex items-center rounded-lg border bg-muted/50 p-0.5 sm:col-span-1"
            >
              <button
                type="button"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
                className={cn(
                  "inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none",
                  view === "list"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                List
              </button>
              <button
                type="button"
                aria-pressed={view === "board"}
                onClick={() => setView("board")}
                className={cn(
                  "inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none",
                  view === "board"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
                Board
              </button>
            </div>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
            <span className="font-medium">Active filters:</span>
            {searchInput.trim() && (
              <FilterChip
                label={`Search: “${searchInput.trim()}”`}
                onRemove={() => changeSearch("")}
              />
            )}
            {statusFilter !== "all" && (
              <FilterChip
                label={`Status: ${STATUS_META[statusFilter].label}`}
                onRemove={() => changeStatusFilter("all")}
              />
            )}
            {priorityFilter !== "all" && (
              <FilterChip
                label={`Priority: ${PRIORITY_META[priorityFilter].label}`}
                onRemove={() => changePriorityFilter("all")}
              />
            )}
            {sortValue !== DEFAULT_SORT && (
              <FilterChip
                label={`Sort: ${sortLabel}`}
                onRemove={() => changeSort(DEFAULT_SORT)}
              />
            )}
            <button
              type="button"
              onClick={clearFilters}
              className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {view === "list" ? renderList() : renderBoard()}

      <TaskDetailDialog
        taskId={detailId}
        onClose={() => setDetailId(null)}
        onEdit={(task) => {
          setDetailId(null);
          openEdit(task);
        }}
        onRequestDelete={requestDelete}
      />
      <DeleteTaskDialog
        task={deleteTarget}
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) setDeleteTarget(null);
        }}
        onDeleted={() => {
          setDeleteTarget(null);
          if (view === "list" && listData && listData.items.length === 1 && page > 1) {
            setPage((current) => Math.max(1, current - 1));
          }
        }}
      />
    </div>
  );
}
