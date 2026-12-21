import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, errorMessage } from "../lib/api";
import { STATUS_META } from "../lib/task-meta";
import type { TaskStatus } from "../lib/types";
import { useToast } from "../components/ui/toast";

export interface StatusChange {
  id: number;
  status: TaskStatus;
}

export function useStatusMutation() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, status }: StatusChange) => api.patchTask(id, { status }),
    onSuccess: async (task) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["stats"] }),
        queryClient.invalidateQueries({ queryKey: ["task", task.id] }),
      ]);
      toast({
        title: `Moved to ${STATUS_META[task.status].label}`,
        description: `"${task.title}" is now ${STATUS_META[task.status].label.toLowerCase()}.`,
        variant: "success",
      });
    },
    onError: (error) => {
      toast({
        title: "Could not update status",
        description: errorMessage(error),
        variant: "error",
      });
    },
  });
}
