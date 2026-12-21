import type { TaskPriority, TaskStatus } from "./types";

export const STATUS_ORDER: TaskStatus[] = ["todo", "in_progress", "done"];

export const STATUS_META: Record<
  TaskStatus,
  {
    label: string;
    shortLabel: string;
    description: string;
    dotClass: string;
    badgeClass: string;
    columnClass: string;
  }
> = {
  todo: {
    label: "To do",
    shortLabel: "To do",
    description: "Ready to be picked up",
    dotClass: "bg-slate-400",
    badgeClass:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
    columnClass: "border-t-slate-400",
  },
  in_progress: {
    label: "In progress",
    shortLabel: "In progress",
    description: "Actively being worked on",
    dotClass: "bg-blue-500",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300",
    columnClass: "border-t-blue-500",
  },
  done: {
    label: "Done",
    shortLabel: "Done",
    description: "Completed work",
    dotClass: "bg-emerald-500",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300",
    columnClass: "border-t-emerald-500",
  },
};

export const PRIORITY_ORDER: TaskPriority[] = ["high", "medium", "low"];

export const PRIORITY_META: Record<
  TaskPriority,
  {
    label: string;
    description: string;
    dotClass: string;
    badgeClass: string;
  }
> = {
  high: {
    label: "High",
    description: "Urgent and important",
    dotClass: "bg-rose-500",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300",
  },
  medium: {
    label: "Medium",
    description: "Normal priority",
    dotClass: "bg-amber-500",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
  },
  low: {
    label: "Low",
    description: "Nice to have",
    dotClass: "bg-sky-500",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300",
  },
};

const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  todo: ["in_progress", "done"],
  in_progress: ["todo", "done"],
  done: ["todo"],
};

export function allowedTransitions(from: TaskStatus): TaskStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return from === to || allowedTransitions(from).includes(to);
}

export function statusOptionsFor(current: TaskStatus): TaskStatus[] {
  return [current, ...allowedTransitions(current)];
}

export interface StatusAction {
  label: string;
  target: TaskStatus;
  icon: "start" | "complete" | "reopen" | "pause";
}

export function statusActions(current: TaskStatus): StatusAction[] {
  switch (current) {
    case "todo":
      return [
        { label: "Start task", target: "in_progress", icon: "start" },
        { label: "Mark complete", target: "done", icon: "complete" },
      ];
    case "in_progress":
      return [
        { label: "Move back to To do", target: "todo", icon: "pause" },
        { label: "Mark complete", target: "done", icon: "complete" },
      ];
    case "done":
      return [{ label: "Reopen task", target: "todo", icon: "reopen" }];
  }
}

export const SORT_OPTIONS = [
  { value: "created_at:desc", label: "Newest first" },
  { value: "created_at:asc", label: "Oldest first" },
  { value: "updated_at:desc", label: "Recently updated" },
  { value: "due_date:asc", label: "Due date" },
  { value: "priority:desc", label: "Priority" },
  { value: "title:asc", label: "Title A–Z" },
];

export function parseSort(value: string): { sort: string; order: "asc" | "desc" } {
  const [sort = "created_at", order = "desc"] = value.split(":");
  return { sort, order: order === "asc" ? "asc" : "desc" };
}
