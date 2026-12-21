package store

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"taskflow/models"
)

func newTestStore(t *testing.T) *SQLiteStore {
	t.Helper()
	st, err := Open(filepath.Join(t.TempDir(), "taskflow.db"))
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	t.Cleanup(func() {
		if err := st.Close(); err != nil {
			t.Errorf("Close() error = %v", err)
		}
	})
	return st
}

func date(value string) *string {
	return &value
}

func testTask(title string, status models.Status, priority models.Priority, due *string, created time.Time) models.Task {
	return models.Task{
		Title:       title,
		Description: "Description for " + title,
		Status:      status,
		Priority:    priority,
		DueDate:     due,
		CreatedAt:   created.UTC(),
		UpdatedAt:   created.UTC(),
	}
}

func TestCreateGetUpdateDelete(t *testing.T) {
	t.Parallel()
	st := newTestStore(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)

	created, err := st.CreateTask(ctx, testTask("Write tests", models.StatusTodo, models.PriorityHigh, date("2026-12-31"), now))
	if err != nil {
		t.Fatalf("CreateTask() error = %v", err)
	}
	if created.ID == 0 {
		t.Fatal("expected a generated ID")
	}
	if created.Completed {
		t.Fatal("new todo task should not be completed")
	}

	got, err := st.GetTask(ctx, created.ID)
	if err != nil {
		t.Fatalf("GetTask() error = %v", err)
	}
	if got.Title != created.Title || got.DueDate == nil || *got.DueDate != "2026-12-31" {
		t.Fatalf("GetTask() = %#v", got)
	}

	got.Title = "Write better tests"
	got.Status = models.StatusDone
	got.UpdatedAt = now.Add(time.Hour)
	updated, err := st.UpdateTask(ctx, got)
	if err != nil {
		t.Fatalf("UpdateTask() error = %v", err)
	}
	if !updated.Completed || updated.Status != models.StatusDone {
		t.Fatalf("updated task = %#v", updated)
	}

	if err := st.DeleteTask(ctx, created.ID); err != nil {
		t.Fatalf("DeleteTask() error = %v", err)
	}
	if _, err := st.GetTask(ctx, created.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetTask() after delete error = %v, want ErrNotFound", err)
	}
	if err := st.DeleteTask(ctx, created.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("DeleteTask() missing error = %v, want ErrNotFound", err)
	}
	if _, err := st.UpdateTask(ctx, got); !errors.Is(err, ErrNotFound) {
		t.Fatalf("UpdateTask() missing error = %v, want ErrNotFound", err)
	}
}

func TestListSearchFilterSortAndPaginate(t *testing.T) {
	t.Parallel()
	st := newTestStore(t)
	ctx := context.Background()
	base := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)

	tasks := []models.Task{
		testTask("Alpha planning", models.StatusTodo, models.PriorityHigh, date("2026-12-20"), base),
		testTask("Beta implementation", models.StatusInProgress, models.PriorityMedium, nil, base.Add(time.Hour)),
		testTask("Gamma 100% done", models.StatusDone, models.PriorityLow, date("2026-12-10"), base.Add(2*time.Hour)),
		testTask("Delta review", models.StatusTodo, models.PriorityHigh, date("2026-12-25"), base.Add(3*time.Hour)),
	}
	for _, task := range tasks {
		if _, err := st.CreateTask(ctx, task); err != nil {
			t.Fatalf("CreateTask() error = %v", err)
		}
	}

	result, err := st.ListTasks(ctx, ListFilters{Sort: SortCreatedAt, Order: "desc"})
	if err != nil {
		t.Fatalf("ListTasks() error = %v", err)
	}
	if result.Total != 4 || len(result.Tasks) != 4 {
		t.Fatalf("ListTasks() = total %d, len %d", result.Total, len(result.Tasks))
	}
	if result.Tasks[0].Title != "Delta review" {
		t.Fatalf("default order first = %q", result.Tasks[0].Title)
	}

	result, err = st.ListTasks(ctx, ListFilters{Search: "100%", Sort: SortTitle, Order: "asc"})
	if err != nil {
		t.Fatalf("ListTasks(search) error = %v", err)
	}
	if len(result.Tasks) != 1 || result.Tasks[0].Title != "Gamma 100% done" {
		t.Fatalf("search result = %#v", result.Tasks)
	}

	result, err = st.ListTasks(ctx, ListFilters{Search: "%", Sort: SortTitle, Order: "asc"})
	if err != nil {
		t.Fatalf("ListTasks(escaped wildcard) error = %v", err)
	}
	if len(result.Tasks) != 1 || result.Tasks[0].Title != "Gamma 100% done" {
		t.Fatalf("escaped wildcard result = %#v", result.Tasks)
	}

	result, err = st.ListTasks(ctx, ListFilters{Status: models.StatusTodo, Sort: SortTitle, Order: "asc"})
	if err != nil {
		t.Fatalf("ListTasks(status) error = %v", err)
	}
	if len(result.Tasks) != 2 {
		t.Fatalf("todo result length = %d", len(result.Tasks))
	}

	result, err = st.ListTasks(ctx, ListFilters{Priority: models.PriorityHigh, Sort: SortTitle, Order: "asc"})
	if err != nil {
		t.Fatalf("ListTasks(priority) error = %v", err)
	}
	if len(result.Tasks) != 2 || result.Tasks[0].Title != "Alpha planning" {
		t.Fatalf("priority result = %#v", result.Tasks)
	}

	result, err = st.ListTasks(ctx, ListFilters{Sort: SortDueDate, Order: "asc", Page: 1, PageSize: 2})
	if err != nil {
		t.Fatalf("ListTasks(due_date) error = %v", err)
	}
	if len(result.Tasks) != 2 || result.Total != 4 || result.TotalPages != 2 {
		t.Fatalf("pagination result = %#v", result)
	}
	if result.Tasks[0].Title != "Gamma 100% done" || result.Tasks[1].Title != "Alpha planning" {
		t.Fatalf("due date order = %#v", result.Tasks)
	}

	result, err = st.ListTasks(ctx, ListFilters{Sort: SortDueDate, Order: "asc", Page: 2, PageSize: 2})
	if err != nil {
		t.Fatalf("ListTasks(page 2) error = %v", err)
	}
	if len(result.Tasks) != 2 || result.Tasks[1].DueDate != nil {
		t.Fatalf("null due date should sort last: %#v", result.Tasks)
	}
}

func TestStats(t *testing.T) {
	t.Parallel()
	st := newTestStore(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)

	tasks := []models.Task{
		testTask("Overdue", models.StatusTodo, models.PriorityHigh, date("2026-12-20"), now),
		testTask("Due today", models.StatusInProgress, models.PriorityMedium, date("2026-12-21"), now),
		testTask("Due soon", models.StatusTodo, models.PriorityLow, date("2026-12-27"), now),
		testTask("Done", models.StatusDone, models.PriorityHigh, date("2026-12-19"), now),
		testTask("No due date", models.StatusTodo, models.PriorityMedium, nil, now),
	}
	for _, task := range tasks {
		if _, err := st.CreateTask(ctx, task); err != nil {
			t.Fatalf("CreateTask() error = %v", err)
		}
	}

	stats, err := st.Stats(ctx, now, 7)
	if err != nil {
		t.Fatalf("Stats() error = %v", err)
	}
	if stats.Total != 5 || stats.Completed != 1 || stats.Active != 4 {
		t.Fatalf("totals = %#v", stats)
	}
	if stats.Overdue != 1 || stats.DueSoon != 2 {
		t.Fatalf("due counts = overdue %d, due soon %d", stats.Overdue, stats.DueSoon)
	}
	if stats.CompletionRate != 20 {
		t.Fatalf("CompletionRate = %d, want 20", stats.CompletionRate)
	}
	if stats.ByStatus.Todo != 3 || stats.ByStatus.InProgress != 1 || stats.ByStatus.Done != 1 {
		t.Fatalf("ByStatus = %#v", stats.ByStatus)
	}
	if stats.ByPriority.Low != 1 || stats.ByPriority.Medium != 2 || stats.ByPriority.High != 2 {
		t.Fatalf("ByPriority = %#v", stats.ByPriority)
	}
}

func TestPersistenceAcrossReopen(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "persistent.db")
	ctx := context.Background()
	now := time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)

	st, err := Open(path)
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	created, err := st.CreateTask(ctx, testTask("Persist me", models.StatusTodo, models.PriorityMedium, nil, now))
	if err != nil {
		t.Fatalf("CreateTask() error = %v", err)
	}
	if err := st.Close(); err != nil {
		t.Fatalf("Close() error = %v", err)
	}

	st, err = Open(path)
	if err != nil {
		t.Fatalf("reopen error = %v", err)
	}
	defer st.Close()
	got, err := st.GetTask(ctx, created.ID)
	if err != nil {
		t.Fatalf("GetTask() after reopen error = %v", err)
	}
	if got.Title != "Persist me" {
		t.Fatalf("persisted title = %q", got.Title)
	}
}

func TestConcurrentCreates(t *testing.T) {
	t.Parallel()
	st := newTestStore(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)

	const workers = 10
	errs := make(chan error, workers)
	for i := 0; i < workers; i++ {
		go func() {
			_, err := st.CreateTask(ctx, testTask("Concurrent", models.StatusTodo, models.PriorityMedium, nil, now))
			errs <- err
		}()
	}
	for i := 0; i < workers; i++ {
		if err := <-errs; err != nil {
			t.Fatalf("concurrent CreateTask() error = %v", err)
		}
	}

	result, err := st.ListTasks(ctx, ListFilters{Sort: SortCreatedAt, Order: "asc"})
	if err != nil {
		t.Fatalf("ListTasks() error = %v", err)
	}
	if result.Total != workers {
		t.Fatalf("total = %d, want %d", result.Total, workers)
	}
}
