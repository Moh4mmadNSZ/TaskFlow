import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";
import { useToast } from "./ui/toast";
import { api, errorMessage } from "../lib/api";
import type { Task } from "../lib/types";

export function DeleteTaskDialog({
  task,
  open,
  onOpenChange,
  onDeleted,
}: {
  task: Task | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const mutation = useMutation({
    mutationFn: (id: number) => api.deleteTask(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["stats"] }),
        queryClient.removeQueries({ queryKey: ["task"] }),
      ]);
      toast({
        title: "Task deleted",
        description: task ? `"${task.title}" was removed.` : "The task was removed.",
        variant: "success",
      });
      onOpenChange(false);
      onDeleted?.();
    },
    onError: (error) => {
      toast({ title: "Could not delete task", description: errorMessage(error), variant: "error" });
    },
  });

  function handleOpenChange(nextOpen: boolean) {
    if (mutation.isPending) return;
    onOpenChange(nextOpen);
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <Trash2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <AlertDialogTitle>Delete this task?</AlertDialogTitle>
          <AlertDialogDescription>
            {task ? (
              <>
                <span className="font-medium text-foreground">“{task.title}”</span> will be
                permanently removed from your workspace. This action cannot be undone.
              </>
            ) : (
              "This task will be permanently removed. This action cannot be undone."
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>Keep task</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={mutation.isPending || !task}
            onClick={() => {
              if (task) mutation.mutate(task.id);
            }}
          >
            {mutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            )}
            {mutation.isPending ? "Deleting…" : "Delete task"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
