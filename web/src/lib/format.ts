const dateFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const shortDateFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function parseDateOnly(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function formatDateOnly(value: string | null, short = false): string {
  if (!value) return "No due date";
  const date = parseDateOnly(value);
  if (!date) return value;
  return (short ? shortDateFormatter : dateFormatter).format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateTimeFormatter.format(date);
}

export function todayDateInput(): string {
  const today = startOfToday();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

export type DueState = "overdue" | "today" | "soon" | "upcoming" | "none";

export function describeDueDate(value: string | null, completed = false): {
  label: string;
  state: DueState;
  toneClass: string;
} {
  if (!value) {
    return { label: "No due date", state: "none", toneClass: "text-muted-foreground" };
  }
  const date = parseDateOnly(value);
  if (!date) {
    return { label: value, state: "none", toneClass: "text-muted-foreground" };
  }
  const difference = daysBetween(startOfToday(), date);
  if (completed) {
    return {
      label: formatDateOnly(value, true),
      state: "none",
      toneClass: "text-muted-foreground",
    };
  }
  if (difference < 0) {
    const overdueBy = Math.abs(difference);
    return {
      label: `${formatDateOnly(value, true)} · ${overdueBy}d overdue`,
      state: "overdue",
      toneClass: "text-rose-600 dark:text-rose-400",
    };
  }
  if (difference === 0) {
    return { label: "Due today", state: "today", toneClass: "text-amber-700 dark:text-amber-400" };
  }
  if (difference <= 7) {
    return {
      label: `In ${difference} day${difference === 1 ? "" : "s"}`,
      state: "soon",
      toneClass: "text-amber-700 dark:text-amber-400",
    };
  }
  return {
    label: formatDateOnly(value, true),
    state: "upcoming",
    toneClass: "text-muted-foreground",
  };
}
