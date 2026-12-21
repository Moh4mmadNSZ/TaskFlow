import { AlertTriangle, CalendarClock } from "lucide-react";

import { Badge } from "./ui/badge";
import { describeDueDate } from "../lib/format";
import { PRIORITY_META, STATUS_META } from "../lib/task-meta";
import type { TaskPriority, TaskStatus } from "../lib/types";
import { cn } from "../lib/utils";

export function StatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <Badge className={cn("border font-medium", meta.badgeClass, className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} aria-hidden="true" />
      {meta.label}
    </Badge>
  );
}

export function PriorityBadge({
  priority,
  className,
}: {
  priority: TaskPriority;
  className?: string;
}) {
  const meta = PRIORITY_META[priority];
  return (
    <Badge className={cn("border font-medium", meta.badgeClass, className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} aria-hidden="true" />
      {meta.label}
    </Badge>
  );
}

export function DueDateBadge({
  dueDate,
  completed = false,
  className,
}: {
  dueDate: string | null;
  completed?: boolean;
  className?: string;
}) {
  const due = describeDueDate(dueDate, completed);
  const Icon = due.state === "overdue" ? AlertTriangle : CalendarClock;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium",
        due.toneClass,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {due.label}
    </span>
  );
}
