export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high";

export interface Task {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  completed: boolean;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskInput {
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
}

export interface TaskPatch {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  completed?: boolean;
  due_date?: string | null;
}

export interface ListTasksParams {
  q?: string;
  status?: TaskStatus | "";
  priority?: TaskPriority | "";
  sort?: string;
  order?: "asc" | "desc";
  page?: number;
  page_size?: number;
}

export interface PaginatedTasks {
  items: Task[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface StatusCounts {
  todo: number;
  in_progress: number;
  done: number;
}

export interface PriorityCounts {
  low: number;
  medium: number;
  high: number;
}

export interface Stats {
  total: number;
  active: number;
  completed: number;
  overdue: number;
  due_soon: number;
  completion_rate: number;
  by_status: StatusCounts;
  by_priority: PriorityCounts;
}
