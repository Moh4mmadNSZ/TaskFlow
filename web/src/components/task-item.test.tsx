import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TaskBoardCard, TaskRow } from "./task-item";
import type { Task } from "../lib/types";

const baseTask: Task = {
  id: 11,
  title: "Ship release",
  description: "Coordinate the launch checklist",
  status: "todo",
  priority: "high",
  completed: false,
  due_date: "2026-12-30",
  created_at: "2026-12-21T10:00:00Z",
  updated_at: "2026-12-21T10:00:00Z",
};

function handlers() {
  return {
    onView: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onStatusChange: vi.fn(),
  };
}

describe("TaskRow", () => {
  it("renders task details and handles quick, view, and edit actions", async () => {
    const user = userEvent.setup();
    const actionHandlers = handlers();

    render(<TaskRow task={baseTask} {...actionHandlers} />);

    expect(screen.getByRole("heading", { name: "Ship release" })).toBeInTheDocument();
    expect(screen.getByText("Coordinate the launch checklist")).toBeInTheDocument();
    expect(screen.getByText("High")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: 'Mark "Ship release" as complete' }),
    );
    expect(actionHandlers.onStatusChange).toHaveBeenCalledWith(baseTask, "done");

    await user.click(screen.getByRole("button", { name: 'Edit "Ship release"' }));
    expect(actionHandlers.onEdit).toHaveBeenCalledWith(baseTask);

    await user.click(screen.getByRole("heading", { name: "Ship release" }));
    expect(actionHandlers.onView).toHaveBeenCalledWith(baseTask);
  });

  it("allows completed tasks to be reopened", async () => {
    const user = userEvent.setup();
    const actionHandlers = handlers();
    const completedTask: Task = { ...baseTask, status: "done", completed: true };

    render(<TaskRow task={completedTask} {...actionHandlers} />);

    await user.click(screen.getByRole("button", { name: 'Reopen "Ship release"' }));
    expect(actionHandlers.onStatusChange).toHaveBeenCalledWith(completedTask, "todo");
  });

  it("opens the actions menu and invokes delete", async () => {
    const user = userEvent.setup();
    const actionHandlers = handlers();

    render(<TaskRow task={baseTask} {...actionHandlers} />);

    await user.click(
      screen.getByRole("button", { name: "Task actions for Ship release" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete task" }));

    expect(actionHandlers.onDelete).toHaveBeenCalledWith(baseTask);
  });

  it("disables the quick action while pending", () => {
    const actionHandlers = handlers();
    render(<TaskRow task={baseTask} {...actionHandlers} pending />);

    expect(
      screen.getByRole("button", { name: 'Mark "Ship release" as complete' }),
    ).toBeDisabled();
  });
});

describe("TaskBoardCard", () => {
  it("shows transitions for the current status", async () => {
    const user = userEvent.setup();
    const actionHandlers = handlers();
    const inProgressTask: Task = { ...baseTask, status: "in_progress" };

    render(<TaskBoardCard task={inProgressTask} {...actionHandlers} />);

    await user.click(screen.getByRole("button", { name: "Mark complete" }));
    expect(actionHandlers.onStatusChange).toHaveBeenCalledWith(inProgressTask, "done");

    await user.click(screen.getByRole("button", { name: "Move back to To do" }));
    expect(actionHandlers.onStatusChange).toHaveBeenCalledWith(inProgressTask, "todo");
  });

  it("offers reopen only for completed tasks", async () => {
    const user = userEvent.setup();
    const actionHandlers = handlers();
    const doneTask: Task = { ...baseTask, status: "done", completed: true };

    render(<TaskBoardCard task={doneTask} {...actionHandlers} />);

    expect(screen.getByRole("button", { name: "Reopen task" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reopen task" }));
    expect(actionHandlers.onStatusChange).toHaveBeenCalledWith(doneTask, "todo");
  });
});
