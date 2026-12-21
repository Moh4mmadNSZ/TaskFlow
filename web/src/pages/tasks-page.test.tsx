import { QueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppProviders } from "../app";
import { ApiError, api } from "../lib/api";
import type { PaginatedTasks, Task } from "../lib/types";
import { TasksPage } from "./tasks-page";

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listTasks: vi.fn(),
      listAllTasks: vi.fn(),
      getTask: vi.fn(),
      patchTask: vi.fn(),
      deleteTask: vi.fn(),
    },
  };
});

const taskOne: Task = {
  id: 1,
  title: "Ship release",
  description: "Coordinate the launch checklist",
  status: "todo",
  priority: "high",
  completed: false,
  due_date: "2026-12-30",
  created_at: "2026-12-21T10:00:00Z",
  updated_at: "2026-12-21T10:00:00Z",
};

const taskTwo: Task = {
  ...taskOne,
  id: 2,
  title: "Write docs",
  description: "Document the API endpoints",
  status: "in_progress",
  priority: "medium",
};

const taskThree: Task = {
  ...taskOne,
  id: 3,
  title: "Launch",
  description: "Share the release notes",
  status: "done",
  priority: "low",
  completed: true,
};

function pageOf(
  items: Task[],
  overrides: Partial<PaginatedTasks> = {},
): PaginatedTasks {
  return {
    items,
    total: items.length,
    page: 1,
    page_size: 8,
    total_pages: items.length > 0 ? 1 : 0,
    ...overrides,
  };
}

function renderTasksPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <MemoryRouter initialEntries={["/tasks"]}>
      <AppProviders queryClient={queryClient}>
        <Routes>
          <Route path="/tasks" element={<TasksPage />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  );
}

describe("TasksPage", () => {
  beforeEach(() => {
    vi.mocked(api.listTasks).mockReset();
    vi.mocked(api.listAllTasks).mockReset();
    vi.mocked(api.getTask).mockReset();
    vi.mocked(api.patchTask).mockReset();
    vi.mocked(api.deleteTask).mockReset();
  });

  it("loads tasks from the API and shows a result summary", async () => {
    vi.mocked(api.listTasks).mockResolvedValue(pageOf([taskOne, taskTwo]));

    renderTasksPage();

    expect(await screen.findByRole("heading", { name: "Ship release" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Write docs" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1–2 of 2 tasks");
    expect(api.listTasks).toHaveBeenCalledWith({
      q: undefined,
      status: undefined,
      priority: undefined,
      sort: "created_at",
      order: "desc",
      page: 1,
      page_size: 8,
    });
  });

  it("shows an empty state when there are no tasks", async () => {
    vi.mocked(api.listTasks).mockResolvedValue(pageOf([], { total_pages: 0 }));

    renderTasksPage();

    expect(
      await screen.findByRole("heading", { name: "No tasks yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create your first task" }),
    ).toBeInTheDocument();
  });

  it("shows an error state with a working retry", async () => {
    vi.mocked(api.listTasks)
      .mockRejectedValueOnce(
        new ApiError("Service unavailable", { status: 503, code: "unavailable" }),
      )
      .mockResolvedValueOnce(pageOf([taskOne]));
    const user = userEvent.setup();

    renderTasksPage();

    expect(
      await screen.findByRole("heading", { name: "Could not load tasks" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Service unavailable")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { name: "Ship release" })).toBeInTheDocument();
    expect(api.listTasks).toHaveBeenCalledTimes(2);
  });

  it("searches with debounce and recovers through clear filters", async () => {
    vi.mocked(api.listTasks).mockImplementation(async (params = {}) =>
      params.q === "missing" ? pageOf([], { total_pages: 0 }) : pageOf([taskOne]),
    );
    const user = userEvent.setup();

    renderTasksPage();
    await screen.findByRole("heading", { name: "Ship release" });

    fireEvent.change(screen.getByRole("searchbox", { name: "Search tasks" }), {
      target: { value: "missing" },
    });

    expect(
      await screen.findByRole("heading", { name: "No tasks match" }, { timeout: 2500 }),
    ).toBeInTheDocument();
    expect(api.listTasks).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "missing", page: 1 }),
    );

    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(
      await screen.findByRole("heading", { name: "Ship release" }, { timeout: 2500 }),
    ).toBeInTheDocument();
  });

  it("groups tasks into status columns in board view", async () => {
    vi.mocked(api.listTasks).mockResolvedValue(pageOf([taskOne]));
    vi.mocked(api.listAllTasks).mockResolvedValue([taskOne, taskTwo, taskThree]);
    const user = userEvent.setup();

    renderTasksPage();
    await screen.findByRole("heading", { name: "Ship release" });

    await user.click(screen.getByRole("button", { name: "Board" }));

    const todoColumn = await screen.findByRole("region", { name: "To do column" });
    expect(within(todoColumn).getByRole("heading", { name: "Ship release" })).toBeInTheDocument();

    const progressColumn = screen.getByRole("region", { name: "In progress column" });
    expect(within(progressColumn).getByRole("heading", { name: "Write docs" })).toBeInTheDocument();

    const doneColumn = screen.getByRole("region", { name: "Done column" });
    expect(within(doneColumn).getByRole("heading", { name: "Launch" })).toBeInTheDocument();

    await waitFor(() =>
      expect(api.listAllTasks).toHaveBeenCalledWith({
        q: undefined,
        status: undefined,
        priority: undefined,
        sort: "created_at",
        order: "desc",
      }),
    );
  });
});
