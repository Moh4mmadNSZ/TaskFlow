import {
  CheckCircle2,
  Circle,
  Eye,
  Loader2,
  MoreHorizontal,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";

import { DueDateBadge, PriorityBadge, StatusBadge } from "./task-badges";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { statusActions, type StatusAction } from "../lib/task-meta";
import type { Task, TaskStatus } from "../lib/types";
import { cn } from "../lib/utils";

export interface TaskActionHandlers {
  onView: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onStatusChange: (task: Task, status: TaskStatus) => void;
  pending?: boolean;
}

const ACTION_ICONS = {
  start: Play,
  complete: CheckCircle2,
  reopen: RotateCcw,
  pause: Undo2,
} as const;

function ActionIcon({ icon }: { icon: StatusAction["icon"] }) {
  const Icon = ACTION_ICONS[icon];
  return <Icon aria-hidden="true" />;
}

function TaskActionsMenu({
  task,
  onView,
  onEdit,
  onDelete,
}: Pick<TaskActionHandlers, "onView" | "onEdit" | "onDelete"> & { task: Task }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="iconSm"
          aria-label={`Task actions for ${task.title}`}
          className="shrink-0"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="max-w-[13rem] truncate">{task.title}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => onView(task)}>
          <Eye aria-hidden="true" />
          View details
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onEdit(task)}>
          <Pencil aria-hidden="true" />
          Edit task
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => onDelete(task)}
          className="text-destructive focus:bg-destructive/10 focus:text-destructive [&_svg]:text-destructive"
        >
          <Trash2 aria-hidden="true" />
          Delete task
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TaskRow({ task, ...handlers }: TaskActionHandlers & { task: Task }) {
  const { onView, onEdit, onDelete, onStatusChange, pending = false } = handlers;
  const nextStatus: TaskStatus = task.completed ? "todo" : "done";
  const toggleLabel = task.completed
    ? `Reopen "${task.title}"`
    : `Mark "${task.title}" as complete`;

  return (
    <article className="surface group animate-fade-up p-4 transition-shadow hover:shadow-lift">
      <div className="flex items-start gap-2 sm:gap-3">
        <Button
          variant="ghost"
          size="iconSm"
          className="mt-0.5 shrink-0 rounded-full"
          onClick={() => onStatusChange(task, nextStatus)}
          disabled={pending}
          aria-label={toggleLabel}
          title={toggleLabel}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : task.completed ? (
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          ) : (
            <Circle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          )}
        </Button>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onView(task)}
              className="min-w-0 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              <h3
                className={cn(
                  "text-sm font-semibold leading-snug text-foreground transition-colors group-hover:text-primary sm:text-[15px]",
                  task.completed && "text-muted-foreground line-through group-hover:text-muted-foreground",
                )}
              >
                {task.title}
              </h3>
            </button>
            <div className="-mr-1 -mt-1 flex shrink-0 items-center gap-0.5">
              <Button
                variant="ghost"
                size="iconSm"
                className="hidden sm:inline-flex"
                aria-label={`Edit "${task.title}"`}
                onClick={() => onEdit(task)}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </Button>
              <TaskActionsMenu task={task} onView={onView} onEdit={onEdit} onDelete={onDelete} />
            </div>
          </div>

          {task.description && (
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {task.description}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <StatusBadge status={task.status} />
            <PriorityBadge priority={task.priority} />
            <DueDateBadge dueDate={task.due_date} completed={task.completed} />
          </div>
        </div>
      </div>
    </article>
  );
}

export function TaskBoardCard({ task, ...handlers }: TaskActionHandlers & { task: Task }) {
  const { onView, onEdit, onDelete, onStatusChange, pending = false } = handlers;

  return (
    <article className="group animate-fade-up rounded-lg border bg-card p-3.5 shadow-soft transition-shadow hover:shadow-lift">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => onView(task)}
          className="min-w-0 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        >
          <h3
            className={cn(
              "text-sm font-semibold leading-snug text-foreground transition-colors group-hover:text-primary",
              task.completed && "text-muted-foreground line-through group-hover:text-muted-foreground",
            )}
          >
            {task.title}
          </h3>
        </button>
        <div className="-mr-1.5 -mt-1.5 shrink-0">
          <TaskActionsMenu task={task} onView={onView} onEdit={onEdit} onDelete={onDelete} />
        </div>
      </div>

      {task.description && (
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {task.description}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <PriorityBadge priority={task.priority} />
        <DueDateBadge dueDate={task.due_date} completed={task.completed} />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-3">
        {statusActions(task.status).map((action, index) => (
          <Button
            key={action.target}
            variant={action.target === "done" ? "default" : "outline"}
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={pending}
            onClick={() => onStatusChange(task, action.target)}
          >
            {pending && index === 0 ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ActionIcon icon={action.icon} />
            )}
            {action.label}
          </Button>
        ))}
      </div>
    </article>
  );
}
