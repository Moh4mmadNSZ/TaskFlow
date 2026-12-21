import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("manages a task through its full lifecycle", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "All clear" })).toBeVisible();

  await page.getByRole("button", { name: "New task" }).first().click();
  const createDialog = page.getByRole("dialog");
  await expect(createDialog.getByRole("heading", { name: "Create a task" })).toBeVisible();
  await createDialog.getByLabel("Title").fill("Prepare launch notes");
  await createDialog
    .getByLabel("Description")
    .fill("Summarise the release highlights for customers.");
  await createDialog.getByLabel("Priority").click();
  await page.getByRole("option", { name: "High" }).click();
  await createDialog.getByLabel("Due date (optional)").fill("2026-12-30");
  await createDialog.getByRole("button", { name: "Create task" }).click();

  await expect(page.getByText("Task created", { exact: true })).toBeVisible();
  await expect(createDialog).not.toBeVisible();
  await expect(page.getByRole("link", { name: /Prepare launch notes/ })).toBeVisible();

  await page.getByRole("link", { name: "Tasks", exact: true }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Prepare launch notes" })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search tasks" });
  await search.fill("launch");
  await expect(page.getByRole("heading", { name: "Prepare launch notes" })).toBeVisible();
  await search.fill("no-such-task");
  await expect(page.getByRole("heading", { name: "No tasks match" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("heading", { name: "Prepare launch notes" })).toBeVisible();
  await expect(page.getByText("Active filters:")).toHaveCount(0);

  await page.getByRole("combobox", { name: "Filter by status" }).click();
  await page.getByRole("option", { name: "To do", exact: true }).click();
  await page.getByRole("combobox", { name: "Filter by priority" }).click();
  await page.getByRole("option", { name: "High", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Prepare launch notes" })).toBeVisible();
  await expect(page.getByText("Active filters:")).toBeVisible();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByText("Active filters:")).toHaveCount(0);

  await page.getByRole("button", { name: "Prepare launch notes", exact: true }).click();
  const detailDialog = page.getByRole("dialog");
  await expect(
    detailDialog.getByRole("heading", { name: "Prepare launch notes" }),
  ).toBeVisible();
  await expect(detailDialog.getByText("Summarise the release highlights for customers.")).toBeVisible();

  await detailDialog.getByRole("button", { name: "Start task" }).click();
  await expect(page.getByText("Moved to In progress", { exact: true })).toBeVisible();
  await expect(detailDialog.getByText("In progress", { exact: true })).toBeVisible();
  await detailDialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(detailDialog).not.toBeVisible();

  await page.getByRole("button", { name: 'Edit "Prepare launch notes"' }).click();
  const editDialog = page.getByRole("dialog");
  await expect(editDialog.getByRole("heading", { name: "Edit task" })).toBeVisible();
  await expect(editDialog.getByLabel("Title")).toHaveValue("Prepare launch notes");
  await editDialog.getByLabel("Title").fill("Prepare launch notes v2");
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Task updated", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Prepare launch notes v2" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Board", exact: true }).click();
  const progressColumn = page.getByRole("region", { name: "In progress column" });
  await expect(
    progressColumn.getByRole("heading", { name: "Prepare launch notes v2" }),
  ).toBeVisible();
  await progressColumn.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByText("Moved to Done", { exact: true })).toBeVisible();
  const doneColumn = page.getByRole("region", { name: "Done column" });
  await expect(
    doneColumn.getByRole("heading", { name: "Prepare launch notes v2" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Prepare launch notes v2" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Task actions for Prepare launch notes v2" })
    .click();
  await page.getByRole("menuitem", { name: "Delete task" }).click();
  const confirmDialog = page.getByRole("alertdialog");
  await expect(
    confirmDialog.getByRole("heading", { name: "Delete this task?" }),
  ).toBeVisible();
  await confirmDialog.getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByText("Task deleted", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Prepare launch notes v2" }),
  ).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "No tasks yet" })).toBeVisible();
});

test("persists theme and default view preferences across reloads", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: /^Dark\b/ }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: /^Dark\b/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByRole("button", { name: /^Light\b/ }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: /^Board\b/ }).click();
  await page.getByRole("link", { name: "Tasks", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Board", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.reload();
  await expect(page.getByRole("button", { name: "Board", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("supports mobile navigation without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();

  const dashboardOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(dashboardOverflow).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Open navigation menu" }).click();
  const navDialog = page.getByRole("dialog");
  await expect(navDialog.getByRole("link", { name: "Tasks", exact: true })).toBeVisible();
  await navDialog.getByRole("link", { name: "Tasks", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();

  const tasksOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(tasksOverflow).toBeLessThanOrEqual(0);
});
