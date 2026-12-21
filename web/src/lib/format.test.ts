import { afterEach, describe, expect, it, vi } from "vitest";

import {
  describeDueDate,
  formatDateOnly,
  formatDateTime,
  todayDateInput,
} from "./format";

describe("formatDateOnly", () => {
  it("formats ISO date-only strings", () => {
    expect(formatDateOnly("2026-12-31")).toBe("Dec 31, 2026");
    expect(formatDateOnly("2026-12-31", true)).toBe("Dec 31");
  });

  it("handles missing and unparseable values", () => {
    expect(formatDateOnly(null)).toBe("No due date");
    expect(formatDateOnly("not-a-date")).toBe("not-a-date");
  });
});

describe("due date descriptions", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("labels overdue, today, soon, upcoming, and completed tasks", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 21, 12, 0, 0));

    expect(describeDueDate("2026-12-20")).toMatchObject({
      label: "Dec 20 · 1d overdue",
      state: "overdue",
    });
    expect(describeDueDate("2026-12-21")).toMatchObject({
      label: "Due today",
      state: "today",
    });
    expect(describeDueDate("2026-12-24")).toMatchObject({
      label: "In 3 days",
      state: "soon",
    });
    expect(describeDueDate("2027-01-05")).toMatchObject({
      label: "Jan 5",
      state: "upcoming",
    });
    expect(describeDueDate(null)).toMatchObject({ state: "none" });
    expect(describeDueDate("2026-12-20", true)).toMatchObject({
      label: "Dec 20",
      state: "none",
    });
    expect(todayDateInput()).toBe("2026-12-21");
  });
});

describe("formatDateTime", () => {
  it("formats a local timestamp and falls back for invalid input", () => {
    const localNoon = new Date(2026, 11, 21, 12, 30);
    expect(formatDateTime(localNoon.toISOString())).toContain("Dec 21, 2026");
    expect(formatDateTime("not-a-date")).toBe("not-a-date");
  });
});
