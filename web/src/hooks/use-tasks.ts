import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api } from "../lib/api";
import type { ListTasksParams } from "../lib/types";

export function useTasks(params: ListTasksParams, enabled = true) {
  return useQuery({
    queryKey: ["tasks", "page", params],
    queryFn: () => api.listTasks(params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAllTasks(
  params: Omit<ListTasksParams, "page" | "page_size">,
  enabled = true,
) {
  return useQuery({
    queryKey: ["tasks", "all", params],
    queryFn: () => api.listAllTasks(params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useStats() {
  return useQuery({
    queryKey: ["stats"],
    queryFn: () => api.getStats(),
  });
}

export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: () => api.health(),
    retry: 1,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
}
