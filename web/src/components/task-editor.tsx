import * as React from "react";

import { TaskFormDialog } from "./task-form-dialog";
import type { Task } from "../lib/types";

interface TaskEditorContextValue {
  openCreate: () => void;
  openEdit: (task: Task) => void;
}

const TaskEditorContext = React.createContext<TaskEditorContextValue | null>(null);

export function TaskEditorProvider({ children }: { children: React.ReactNode }) {
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);

  const openCreate = React.useCallback(() => {
    setCreateOpen(true);
  }, []);

  const openEdit = React.useCallback((task: Task) => {
    setEditingTask(task);
  }, []);

  const value = React.useMemo(() => ({ openCreate, openEdit }), [openCreate, openEdit]);

  return (
    <TaskEditorContext.Provider value={value}>
      {children}
      <TaskFormDialog key={createOpen ? "create-open" : "create-closed"} open={createOpen} onOpenChange={setCreateOpen} />
      <TaskFormDialog
        key={editingTask ? `edit-${editingTask.id}` : "edit-none"}
        open={Boolean(editingTask)}
        task={editingTask}
        onOpenChange={(open) => {
          if (!open) setEditingTask(null);
        }}
      />
    </TaskEditorContext.Provider>
  );
}

export function useTaskEditor(): TaskEditorContextValue {
  const context = React.useContext(TaskEditorContext);
  if (!context) {
    throw new Error("useTaskEditor must be used within TaskEditorProvider");
  }
  return context;
}
