import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, api, errorMessage } from "./api";
import type { Task } from "./types";

const sampleTask: Task = {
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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("api client", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds list query parameters", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ items: [], total: 0, page: 2, page_size: 5, total_pages: 0 }),
    );

    await api.listTasks({
      q: "  launch ",
      status: "todo",
      priority: "high",
      sort: "due_date",
      order: "asc",
      page: 2,
      page_size: 5,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "/api/v1/tasks?q=launch&status=todo&priority=high&sort=due_date&order=asc&page=2&page_size=5",
    );
    expect(new Headers(init.headers).get("Accept")).toBe("application/json");
    expect(init.method).toBeUndefined();
  });

  it("omits empty filters from the query string", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ items: [], total: 0, page: 1, page_size: 8, total_pages: 0 }),
    );

    await api.listTasks({ q: "   ", status: "", priority: "", page: 1, page_size: 8 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/tasks?page=1&page_size=8");
  });

  it("creates a task with a JSON body", async () => {
    fetchMock.mockResolvedValue(jsonResponse(sampleTask, 201));
    const input = {
      title: "Ship release",
      description: "Coordinate the launch",
      status: "todo" as const,
      priority: "high" as const,
      due_date: "2026-12-30",
    };

    await expect(api.createTask(input)).resolves.toEqual(sampleTask);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/tasks");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify(input));
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
  });

  it("handles a 204 response when deleting", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(api.deleteTask(7)).resolves.toBeUndefined();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/tasks/7");
    expect(init.method).toBe("DELETE");
  });

  it("maps API error responses to ApiError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          error: "Invalid status transition",
          code: "invalid_transition",
          details: { from: "done", to: "in_progress" },
        },
        409,
      ),
    );

    await expect(api.patchTask(3, { status: "in_progress" })).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      code: "invalid_transition",
      message: "Invalid status transition",
      details: { from: "done", to: "in_progress" },
    });
  });

  it("uses a fallback message for non-JSON error responses", async () => {
    fetchMock.mockResolvedValue(new Response("upstream down", { status: 502 }));

    await expect(api.getTask(1)).rejects.toMatchObject({
      status: 502,
      code: "http_error",
      message: "Request failed with status 502",
    });
  });

  it("wraps network failures as ApiError", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(api.getStats()).rejects.toMatchObject({
      name: "ApiError",
      code: "network_error",
      status: 0,
    });
  });

  it("fetches every page of tasks for board views", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ items: [sampleTask], total: 2, page: 1, page_size: 100, total_pages: 2 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [{ ...sampleTask, id: 2, title: "Second task" }],
          total: 2,
          page: 2,
          page_size: 100,
          total_pages: 2,
        }),
      );

    const tasks = await api.listAllTasks({ sort: "due_date", order: "asc" });

    expect(tasks.map((task) => task.id)).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "/api/v1/tasks?sort=due_date&order=asc&page=2&page_size=100",
    );
  });

  it("checks the health endpoint and trims the response", async () => {
    fetchMock.mockResolvedValue(
      new Response("TaskFlow API is running\n", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      }),
    );

    await expect(api.health()).resolves.toBe("TaskFlow API is running");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/health");
  });

  it("reports unhealthy responses as ApiError", async () => {
    fetchMock.mockResolvedValue(new Response("TaskFlow API is unavailable", { status: 503 }));

    await expect(api.health()).rejects.toMatchObject({
      status: 503,
      code: "unhealthy",
    });
  });

  it("exposes useful error messages", () => {
    expect(errorMessage(new ApiError("Nope", { status: 400 }))).toBe("Nope");
    expect(errorMessage(new Error("Boom"))).toBe("Boom");
    expect(errorMessage("unexpected")).toBe("Something went wrong. Please try again.");
  });
});
