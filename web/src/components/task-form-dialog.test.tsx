import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TaskFormDialog } from "./task-form-dialog";
import { ToastProvider } from "./ui/toast";
import { ApiError, api } from "../lib/api";
import type { Task } from "../lib/types";

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      createTask: vi.fn(),
      updateTask: vi.fn(),
    },
  };
});

const createdTask: Task = {
  id: 1,
  title: "Ship release",
  description: "Coordinate the launch",
  status: "todo",
  priority: "high",
  completed: false,
  due_date: "2026-12-30",
  created_at: "2026-12-21T10:00:00Z",
  updated_at: "2026-12-21T10:00:00Z",
};

function renderDialog(task?: Task) {
  const onOpenChange = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <TaskFormDialog open task={task} onOpenChange={onOpenChange} />
      </ToastProvider>
    </QueryClientProvider>,
  );

  return { onOpenChange };
}

describe("TaskFormDialog", () => {
  beforeEach(() => {
    vi.mocked(api.createTask).mockReset();
    vi.mocked(api.updateTask).mockReset();
  });

  it("validates that a title is required before calling the API", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Create task" }));

    expect(await screen.findByText("Title is required.")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveAttribute("aria-invalid", "true");
    expect(api.createTask).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("submits a trimmed new task with chosen priority and due date", async () => {
    vi.mocked(api.createTask).mockResolvedValue(createdTask);
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();

    await user.type(screen.getByLabelText("Title"), "  Ship release  ");
    await user.type(screen.getByLabelText("Description"), "Coordinate the launch");
    fireEvent.change(screen.getByLabelText("Due date (optional)"), {
      target: { value: "2026-12-30" },
    });
    await user.click(screen.getByLabelText("Priority"));
    await user.click(await screen.findByRole("option", { name: "High" }));
    await user.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(api.createTask).toHaveBeenCalledWith({
        title: "Ship release",
        description: "Coordinate the launch",
        status: "todo",
        priority: "high",
        due_date: "2026-12-30",
      }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(await screen.findByText("Task created")).toBeInTheDocument();
  });

  it("maps server validation errors to the field and shows an alert", async () => {
    vi.mocked(api.createTask).mockRejectedValue(
      new ApiError("A task with this title already exists", {
        status: 400,
        code: "validation_error",
        details: { title: "A task with this title already exists" },
      }),
    );
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();

    await user.type(screen.getByLabelText("Title"), "Duplicate");
    await user.click(screen.getByRole("button", { name: "Create task" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A task with this title already exists",
    );
    expect(screen.getByLabelText("Title")).toHaveAttribute("aria-invalid", "true");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("loads an existing task and saves edits, including clearing the due date", async () => {
    const existing: Task = {
      id: 5,
      title: "Draft notes",
      description: "Initial context",
      status: "in_progress",
      priority: "high",
      completed: false,
      due_date: "2026-12-31",
      created_at: "2026-12-20T09:00:00Z",
      updated_at: "2026-12-20T09:00:00Z",
    };
    vi.mocked(api.updateTask).mockResolvedValue({
      ...existing,
      title: "Final notes",
      due_date: null,
    });
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog(existing);

    expect(screen.getByLabelText("Title")).toHaveValue("Draft notes");
    expect(screen.getByLabelText("Description")).toHaveValue("Initial context");
    expect(screen.getByLabelText("Due date (optional)")).toHaveValue("2026-12-31");

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Final notes");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(api.updateTask).toHaveBeenCalledWith(5, {
        title: "Final notes",
        description: "Initial context",
        status: "in_progress",
        priority: "high",
        due_date: null,
      }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(await screen.findByText("Task updated")).toBeInTheDocument();
  });

  it("only offers valid status transitions when editing a completed task", async () => {
    const user = userEvent.setup();
    renderDialog({
      ...createdTask,
      status: "done",
      priority: "medium",
      completed: true,
    });

    await user.click(screen.getByLabelText("Status"));

    expect(await screen.findByRole("option", { name: "To do" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Done" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "In progress" })).not.toBeInTheDocument();
  });
});
