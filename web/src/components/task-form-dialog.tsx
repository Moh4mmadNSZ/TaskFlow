import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CalendarDays, Loader2 } from "lucide-react";

import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Input, Label, Textarea } from "./ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { useToast } from "./ui/toast";
import { ApiError, api, errorMessage } from "../lib/api";
import {
  PRIORITY_META,
  PRIORITY_ORDER,
  STATUS_META,
  STATUS_ORDER,
  statusOptionsFor,
} from "../lib/task-meta";
import type { Task, TaskInput, TaskPriority, TaskStatus } from "../lib/types";

interface TaskFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: Task | null;
}

interface FormErrors {
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
  due_date?: string;
}

export function TaskFormDialog({ open, onOpenChange, task }: TaskFormDialogProps) {
  const isEditing = Boolean(task);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [title, setTitle] = React.useState(task?.title ?? "");
  const [description, setDescription] = React.useState(task?.description ?? "");
  const [status, setStatus] = React.useState<TaskStatus>(task?.status ?? "todo");
  const [priority, setPriority] = React.useState<TaskPriority>(task?.priority ?? "medium");
  const [dueDate, setDueDate] = React.useState(task?.due_date ?? "");
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [formError, setFormError] = React.useState("");

  const mutation = useMutation({
    mutationFn: (input: TaskInput) =>
      task ? api.updateTask(task.id, input) : api.createTask(input),
    onSuccess: async (saved) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["stats"] }),
        queryClient.invalidateQueries({ queryKey: ["task", saved.id] }),
      ]);
      toast({
        title: isEditing ? "Task updated" : "Task created",
        description: isEditing
          ? `"${saved.title}" has been saved.`
          : `"${saved.title}" was added to your workspace.`,
        variant: "success",
      });
      onOpenChange(false);
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      if (error instanceof ApiError) {
        const nextErrors: FormErrors = {};
        for (const [field, fieldMessage] of Object.entries(error.details)) {
          if (field === "title" || field === "description" || field === "status" || field === "priority" || field === "due_date") {
            nextErrors[field] = fieldMessage;
          }
        }
        setErrors(nextErrors);
      }
      toast({ title: "Could not save task", description: message, variant: "error" });
    },
  });

  const statusOptions = task ? statusOptionsFor(task.status) : STATUS_ORDER;

  function validate(): FormErrors {
    const next: FormErrors = {};
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      next.title = "Title is required.";
    } else if (trimmedTitle.length > 200) {
      next.title = "Title must be at most 200 characters.";
    }
    if (description.trim().length > 5000) {
      next.description = "Description must be at most 5000 characters.";
    }
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      next.due_date = "Enter a valid due date.";
    }
    if (!statusOptions.includes(status)) {
      next.status = "This status change is not allowed from the current status.";
    }
    return next;
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    mutation.mutate({
      title: title.trim(),
      description: description.trim(),
      status,
      priority,
      due_date: dueDate || null,
    });
  }

  function handleOpenChange(nextOpen: boolean) {
    if (mutation.isPending) return;
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit task" : "Create a task"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update the details or move the task to its next status."
              : "Capture what needs to be done. You can refine the details at any time."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid gap-5" noValidate>
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="task-title">Title</Label>
              <span className="text-xs text-muted-foreground">{title.length}/200</span>
            </div>
            <Input
              id="task-title"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (errors.title) setErrors((current) => ({ ...current, title: undefined }));
              }}
              placeholder="e.g. Draft the release checklist"
              maxLength={200}
              autoFocus
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? "task-title-error" : undefined}
              disabled={mutation.isPending}
            />
            {errors.title && (
              <p id="task-title-error" className="text-xs font-medium text-destructive">
                {errors.title}
              </p>
            )}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="task-description">Description</Label>
            <Textarea
              id="task-description"
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                if (errors.description) {
                  setErrors((current) => ({ ...current, description: undefined }));
                }
              }}
              placeholder="Add context, links, or acceptance notes…"
              rows={4}
              maxLength={5000}
              aria-invalid={Boolean(errors.description)}
              aria-describedby={errors.description ? "task-description-error" : undefined}
              disabled={mutation.isPending}
            />
            {errors.description && (
              <p id="task-description-error" className="text-xs font-medium text-destructive">
                {errors.description}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="task-status">Status</Label>
              <Select
                value={status}
                onValueChange={(value) => setStatus(value as TaskStatus)}
                disabled={mutation.isPending}
              >
                <SelectTrigger id="task-status" aria-invalid={Boolean(errors.status)}>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {STATUS_META[option].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.status ? (
                <p className="text-xs font-medium text-destructive">{errors.status}</p>
              ) : (
                isEditing && (
                  <p className="text-xs text-muted-foreground">
                    Completed tasks can only be reopened to To do.
                  </p>
                )
              )}
            </div>

            <div className="grid gap-2">
              <Label htmlFor="task-priority">Priority</Label>
              <Select
                value={priority}
                onValueChange={(value) => setPriority(value as TaskPriority)}
                disabled={mutation.isPending}
              >
                <SelectTrigger id="task-priority" aria-invalid={Boolean(errors.priority)}>
                  <SelectValue placeholder="Select priority" />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITY_ORDER.map((option) => (
                    <SelectItem key={option} value={option}>
                      {PRIORITY_META[option].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="task-due-date">Due date (optional)</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <CalendarDays
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="task-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(event) => {
                    setDueDate(event.target.value);
                    if (errors.due_date) {
                      setErrors((current) => ({ ...current, due_date: undefined }));
                    }
                  }}
                  className="pl-9"
                  aria-invalid={Boolean(errors.due_date)}
                  aria-describedby={errors.due_date ? "task-due-date-error" : undefined}
                  disabled={mutation.isPending}
                />
              </div>
              {dueDate && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDueDate("")}
                  disabled={mutation.isPending}
                >
                  Clear
                </Button>
              )}
            </div>
            {errors.due_date && (
              <p id="task-due-date-error" className="text-xs font-medium text-destructive">
                {errors.due_date}
              </p>
            )}
          </div>

          <DialogFooter className="pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {mutation.isPending
                ? isEditing
                  ? "Saving…"
                  : "Creating…"
                : isEditing
                  ? "Save changes"
                  : "Create task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
