package store

import (
	"context"
	"errors"
	"time"

	"taskflow/models"
)

// ErrNotFound is returned when a task does not exist.
var ErrNotFound = errors.New("task not found")

// Sort fields accepted by ListFilters.
const (
	SortCreatedAt = "created_at"
	SortUpdatedAt = "updated_at"
	SortDueDate   = "due_date"
	SortTitle     = "title"
	SortPriority  = "priority"
	SortStatus    = "status"
)

// ListFilters controls task searching, filtering, sorting, and pagination.
// PageSize <= 0 means return all matching tasks without pagination.
type ListFilters struct {
	Search   string
	Status   models.Status
	Priority models.Priority
	Sort     string
	Order    string
	Page     int
	PageSize int
}

// ListResult is a page of tasks plus pagination metadata.
type ListResult struct {
	Tasks      []models.Task
	Total      int
	Page       int
	PageSize   int
	TotalPages int
}

// Store is the persistence contract used by the HTTP handlers.
type Store interface {
	CreateTask(ctx context.Context, task models.Task) (models.Task, error)
	GetTask(ctx context.Context, id int64) (models.Task, error)
	ListTasks(ctx context.Context, filters ListFilters) (ListResult, error)
	UpdateTask(ctx context.Context, task models.Task) (models.Task, error)
	DeleteTask(ctx context.Context, id int64) error
	Stats(ctx context.Context, today time.Time, dueSoonDays int) (models.Stats, error)
	Ping(ctx context.Context) error
	Close() error
}
