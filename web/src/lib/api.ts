import type {
  ListTasksParams,
  PaginatedTasks,
  Stats,
  Task,
  TaskInput,
  TaskPatch,
} from "./types";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const REQUEST_TIMEOUT_MS = 12_000;

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, string>;

  constructor(
    message: string,
    options: { status?: number; code?: string; details?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status ?? 0;
    this.code = options.code ?? "network_error";
    this.details = options.details ?? {};
  }
}

interface ErrorBody {
  error?: string | { message?: string };
  code?: string;
  details?: Record<string, string>;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("The request timed out. Please try again.", { code: "timeout" });
    }
    throw new ApiError("Could not reach the TaskFlow API. Check your connection and try again.", {
      code: "network_error",
    });
  } finally {
    window.clearTimeout(timeout);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  let body: unknown;
  if (contentType.includes("application/json")) {
    try {
      body = await response.json();
    } catch {
      body = null;
    }
  } else {
    body = await response.text();
  }

  if (!response.ok) {
    const errorBody = (body ?? {}) as ErrorBody;
    const message =
      typeof errorBody.error === "string"
        ? errorBody.error
        : typeof errorBody.error === "object" && errorBody.error?.message
          ? errorBody.error.message
          : `Request failed with status ${response.status}`;
    throw new ApiError(message, {
      status: response.status,
      code: errorBody.code ?? "http_error",
      details:
        errorBody.details && typeof errorBody.details === "object" ? errorBody.details : {},
    });
  }

  return body as T;
}

function buildQuery(params: ListTasksParams): string {
  const query = new URLSearchParams();
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.status) query.set("status", params.status);
  if (params.priority) query.set("priority", params.priority);
  if (params.sort) query.set("sort", params.sort);
  if (params.order) query.set("order", params.order);
  if (params.page) query.set("page", String(params.page));
  if (params.page_size) query.set("page_size", String(params.page_size));
  const value = query.toString();
  return value ? `?${value}` : "";
}

export const api = {
  listTasks(params: ListTasksParams = {}): Promise<PaginatedTasks> {
    return request<PaginatedTasks>(`/api/v1/tasks${buildQuery(params)}`);
  },

  getTask(id: number): Promise<Task> {
    return request<Task>(`/api/v1/tasks/${id}`);
  },

  createTask(input: TaskInput): Promise<Task> {
    return request<Task>("/api/v1/tasks", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  updateTask(id: number, input: TaskInput): Promise<Task> {
    return request<Task>(`/api/v1/tasks/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  patchTask(id: number, patch: TaskPatch): Promise<Task> {
    return request<Task>(`/api/v1/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  deleteTask(id: number): Promise<void> {
    return request<void>(`/api/v1/tasks/${id}`, { method: "DELETE" });
  },

  getStats(): Promise<Stats> {
    return request<Stats>("/api/v1/stats");
  },

  async listAllTasks(params: Omit<ListTasksParams, "page" | "page_size"> = {}): Promise<Task[]> {
    const firstPage = await api.listTasks({ ...params, page: 1, page_size: 100 });
    if (firstPage.total_pages <= 1) return firstPage.items;
    const remainingPages = await Promise.all(
      Array.from({ length: firstPage.total_pages - 1 }, (_, index) =>
        api.listTasks({ ...params, page: index + 2, page_size: 100 }),
      ),
    );
    return firstPage.items.concat(...remainingPages.map((page) => page.items));
  },

  async health(): Promise<string> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        signal: controller.signal,
        headers: { Accept: "text/plain" },
      });
      const text = await response.text();
      if (!response.ok) {
        throw new ApiError(text || "Health check failed", {
          status: response.status,
          code: "unhealthy",
        });
      }
      return text.trim();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError("Could not reach the TaskFlow API.", { code: "network_error" });
    } finally {
      window.clearTimeout(timeout);
    }
  },
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}
