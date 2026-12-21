import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";

import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Skeleton } from "./ui/skeleton";
import { QueryError } from "./query-error";
import { DueDateBadge, PriorityBadge, StatusBadge } from "./task-badges";
import { api, errorMessage } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { statusActions, type StatusAction } from "../lib/task-meta";
import type { Task } from "../lib/types";
import { useStatusMutation } from "../hooks/use-status-mutation";

const ACTION_ICONS = {
  start: Play,
  complete: CheckCircle2,
  reopen: RotateCcw,
  pause: Undo2,
} as const;

function ActionIcon({ icon }: { icon: StatusAction["icon"] }) {
  const Icon = ACTION_ICONS[icon];
  return <Icon className="h-4 w-4" aria-hidden="true" />;
}

export function TaskDetailDialog({
  taskId,
  onClose,
  onEdit,
  onRequestDelete,
}: {
  taskId: number | null;
  onClose: () => void;
  onEdit: (task: Task) => void;
  onRequestDelete: (task: Task) => void;
}) {
  const open = taskId !== null;
  const query = useQuery({
    queryKey: ["task", taskId],
    queryFn: () => api.getTask(taskId as number),
    enabled: taskId !== null,
  });
  const statusMutation = useStatusMutation();

  const task = query.data;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="max-w-xl">
        {query.isPending && taskId !== null && (
          <>
            <DialogHeader>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-3/4" />
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex gap-2">
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-6 w-20" />
              </div>
              <Skeleton className="h-20 w-full" />
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            </div>
          </>
        )}

        {query.isError && (
          <div className="space-y-3">
            <DialogHeader>
              <DialogTitle>Task details</DialogTitle>
            </DialogHeader>
            <QueryError
              title="Could not load this task"
              message={errorMessage(query.error)}
              onRetry={() => void query.refetch()}
            />
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </div>
        )}

        {task && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Task #{task.id}
                </span>
                <StatusBadge status={task.status} />
                <PriorityBadge priority={task.priority} />
              </div>
              <DialogTitle className="pr-6 text-xl leading-snug">{task.title}</DialogTitle>
              <DialogDescription>
                {task.description
                  ? "Review the details and move the task forward when you are ready."
                  : "No description was added for this task."}
              </DialogDescription>
            </DialogHeader>

            {task.description && (
              <div className="rounded-xl border bg-muted/30 p-4">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                  {task.description}
                </p>
              </div>
            )}

            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border bg-card p-3">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  Due date
                </dt>
                <dd className="mt-1.5 text-sm font-medium">
                  <DueDateBadge dueDate={task.due_date} completed={task.completed} />
                </dd>
              </div>
              <div className="rounded-lg border bg-card p-3">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Last updated
                </dt>
                <dd className="mt-1.5 text-sm font-medium">{formatDateTime(task.updated_at)}</dd>
              </div>
              <div className="rounded-lg border bg-card p-3 sm:col-span-2">
                <dt className="text-xs font-medium text-muted-foreground">Created</dt>
                <dd className="mt-1 text-sm font-medium">{formatDateTime(task.created_at)}</dd>
              </div>
            </dl>

            {statusActions(task.status).length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Quick status update
                </p>
                <div className="flex flex-wrap gap-2">
                  {statusActions(task.status).map((action) => (
                    <Button
                      key={action.target}
                      variant={action.target === "done" ? "default" : "outline"}
                      size="sm"
                      disabled={statusMutation.isPending}
                      onClick={() =>
                        statusMutation.mutate({ id: task.id, status: action.target })
                      }
                    >
                      <ActionIcon icon={action.icon} />
                      {action.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <DialogFooter className="border-t pt-4">
              <Button
                variant="ghost"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => onRequestDelete(task)}
                disabled={statusMutation.isPending}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete
              </Button>
              <div className="flex flex-1 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
                <Button onClick={() => onEdit(task)} disabled={statusMutation.isPending}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit task
                </Button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
