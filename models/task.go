package models

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

// Status is the lifecycle state of a task.
type Status string

const (
	StatusTodo       Status = "todo"
	StatusInProgress Status = "in_progress"
	StatusDone       Status = "done"
)

// Priority is the urgency assigned to a task.
type Priority string

const (
	PriorityLow    Priority = "low"
	PriorityMedium Priority = "medium"
	PriorityHigh   Priority = "high"
)

const (
	MaxTitleLength       = 200
	MaxDescriptionLength = 5000
	DateLayout           = "2006-01-02"
	DueSoonDays          = 7
)

// Task is the public task representation returned by the API.
type Task struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Status      Status    `json:"status"`
	Priority    Priority  `json:"priority"`
	Completed   bool      `json:"completed"`
	DueDate     *string   `json:"due_date"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// SyncCompleted keeps the legacy completed field in sync with status.
func (t *Task) SyncCompleted() {
	t.Completed = t.Status == StatusDone
}

// ValidateTitle checks a title after trimming surrounding whitespace.
func ValidateTitle(title string) error {
	trimmed := strings.TrimSpace(title)
	if trimmed == "" {
		return &FieldError{Field: "title", Message: "Title cannot be empty"}
	}
	if utf8.RuneCountInString(trimmed) > MaxTitleLength {
		return &FieldError{
			Field:   "title",
			Message: fmt.Sprintf("Title must be at most %d characters", MaxTitleLength),
		}
	}
	return nil
}

// ValidateDescription checks the optional description length.
func ValidateDescription(description string) error {
	if utf8.RuneCountInString(description) > MaxDescriptionLength {
		return &FieldError{
			Field:   "description",
			Message: fmt.Sprintf("Description must be at most %d characters", MaxDescriptionLength),
		}
	}
	return nil
}

// ParseStatus validates and returns a task status.
func ParseStatus(raw string) (Status, error) {
	status := Status(strings.TrimSpace(strings.ToLower(raw)))
	if !status.Valid() {
		return "", &FieldError{
			Field:   "status",
			Message: `Status must be one of "todo", "in_progress", or "done"`,
		}
	}
	return status, nil
}

// Valid reports whether the status is supported.
func (s Status) Valid() bool {
	switch s {
	case StatusTodo, StatusInProgress, StatusDone:
		return true
	default:
		return false
	}
}

// ParsePriority validates and returns a task priority.
func ParsePriority(raw string) (Priority, error) {
	priority := Priority(strings.TrimSpace(strings.ToLower(raw)))
	if !priority.Valid() {
		return "", &FieldError{
			Field:   "priority",
			Message: `Priority must be one of "low", "medium", or "high"`,
		}
	}
	return priority, nil
}

// Valid reports whether the priority is supported.
func (p Priority) Valid() bool {
	switch p {
	case PriorityLow, PriorityMedium, PriorityHigh:
		return true
	default:
		return false
	}
}

// ParseDueDate validates an optional YYYY-MM-DD due date. Empty values clear
// the due date and are returned as nil.
func ParseDueDate(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	value := strings.TrimSpace(*raw)
	if value == "" {
		return nil, nil
	}
	parsed, err := time.Parse(DateLayout, value)
	if err != nil || parsed.Format(DateLayout) != value {
		return nil, &FieldError{
			Field:   "due_date",
			Message: "Due date must be a valid date in YYYY-MM-DD format",
		}
	}
	normalized := parsed.Format(DateLayout)
	return &normalized, nil
}

// ValidateTransition checks whether a status change is allowed.
func ValidateTransition(from, to Status) error {
	if from == to {
		return nil
	}
	allowed := false
	switch from {
	case StatusTodo:
		allowed = to == StatusInProgress || to == StatusDone
	case StatusInProgress:
		allowed = to == StatusTodo || to == StatusDone
	case StatusDone:
		allowed = to == StatusTodo
	}
	if !allowed {
		return &TransitionError{From: from, To: to}
	}
	return nil
}

// FieldError describes an invalid request field.
type FieldError struct {
	Field   string
	Message string
}

func (e *FieldError) Error() string {
	return e.Message
}

// TransitionError describes an invalid task status transition.
type TransitionError struct {
	From Status
	To   Status
}

func (e *TransitionError) Error() string {
	return fmt.Sprintf("Cannot move task from %q to %q", e.From, e.To)
}

// StatusCounts is the number of tasks in each status.
type StatusCounts struct {
	Todo       int `json:"todo"`
	InProgress int `json:"in_progress"`
	Done       int `json:"done"`
}

// PriorityCounts is the number of tasks at each priority.
type PriorityCounts struct {
	Low    int `json:"low"`
	Medium int `json:"medium"`
	High   int `json:"high"`
}

// Stats is the aggregate dashboard summary.
type Stats struct {
	Total          int            `json:"total"`
	Active         int            `json:"active"`
	Completed      int            `json:"completed"`
	Overdue        int            `json:"overdue"`
	DueSoon        int            `json:"due_soon"`
	CompletionRate int            `json:"completion_rate"`
	ByStatus       StatusCounts   `json:"by_status"`
	ByPriority     PriorityCounts `json:"by_priority"`
}
