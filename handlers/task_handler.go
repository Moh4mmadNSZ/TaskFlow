package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"taskflow/models"
	"taskflow/store"
)

const (
	defaultPageSize = 20
	maxPageSize     = 100
)

// TaskHandler serves the TaskFlow HTTP API.
type TaskHandler struct {
	store  store.Store
	logger *slog.Logger
	now    func() time.Time
}

// NewTaskHandler constructs a handler backed by the given store.
func NewTaskHandler(st store.Store, logger *slog.Logger) *TaskHandler {
	if logger == nil {
		logger = slog.Default()
	}
	return &TaskHandler{
		store:  st,
		logger: logger,
		now:    time.Now,
	}
}

// RegisterRoutes attaches all API routes to the mux.
func (h *TaskHandler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/health", h.health)
	mux.HandleFunc("/api/v1/tasks", h.tasksCollection)
	mux.HandleFunc("/api/v1/tasks/{id}", h.taskItem)
	mux.HandleFunc("/api/v1/stats", h.stats)
	mux.HandleFunc("/", h.notFound)
}

func (h *TaskHandler) health(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w, "GET")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := h.store.Ping(ctx); err != nil {
		h.logger.Error("health_check_failed", "error", err)
		http.Error(w, "TaskFlow API is unavailable", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("TaskFlow API is running\n"))
}

func (h *TaskHandler) notFound(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotFound, "not_found", "Route not found", nil)
}

func (h *TaskHandler) tasksCollection(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		h.listTasks(w, r)
	case http.MethodPost:
		h.createTask(w, r)
	default:
		methodNotAllowed(w, "GET, POST")
	}
}

func (h *TaskHandler) taskItem(w http.ResponseWriter, r *http.Request) {
	id, ok := parseTaskID(w, r)
	if !ok {
		return
	}
	switch r.Method {
	case http.MethodGet:
		h.getTask(w, r, id)
	case http.MethodPut:
		h.replaceTask(w, r, id)
	case http.MethodPatch:
		h.patchTask(w, r, id)
	case http.MethodDelete:
		h.deleteTask(w, r)
	default:
		methodNotAllowed(w, "GET, PUT, PATCH, DELETE")
	}
}

func (h *TaskHandler) stats(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w, "GET")
		return
	}
	stats, err := h.store.Stats(r.Context(), h.now(), models.DueSoonDays)
	if err != nil {
		h.internalError(w, "compute_stats", err)
		return
	}
	writeJSON(w, http.StatusOK, stats)
}

// optionalString distinguishes an omitted field from an explicit null.
type optionalString struct {
	Set   bool
	Value *string
}

func (o *optionalString) UnmarshalJSON(data []byte) error {
	o.Set = true
	if string(data) == "null" {
		o.Value = nil
		return nil
	}
	var value string
	if err := json.Unmarshal(data, &value); err != nil {
		return errors.New("must be a string or null")
	}
	o.Value = &value
	return nil
}

type taskPayload struct {
	Title       *string        `json:"title"`
	Description *string        `json:"description"`
	Status      *string        `json:"status"`
	Priority    *string        `json:"priority"`
	Completed   *bool          `json:"completed"`
	DueDate     optionalString `json:"due_date"`
}

func (p taskPayload) hasAnyField() bool {
	return p.Title != nil ||
		p.Description != nil ||
		p.Status != nil ||
		p.Priority != nil ||
		p.Completed != nil ||
		p.DueDate.Set
}

// createTask creates a task. The legacy completed boolean is accepted and
// mapped onto the status field when status is omitted.
func (h *TaskHandler) createTask(w http.ResponseWriter, r *http.Request) {
	var payload taskPayload
	if err := decodeJSON(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error(), nil)
		return
	}

	title, err := requireTitle(payload.Title)
	if err != nil {
		writeModelError(w, err)
		return
	}
	description, err := optionalDescription(payload.Description, "")
	if err != nil {
		writeModelError(w, err)
		return
	}

	status := models.StatusTodo
	if payload.Status != nil {
		status, err = models.ParseStatus(*payload.Status)
		if err != nil {
			writeModelError(w, err)
			return
		}
	}
	if payload.Completed != nil {
		if payload.Status != nil {
			if *payload.Completed != (status == models.StatusDone) {
				writeFieldError(w, "completed", "completed must match status")
				return
			}
		} else if *payload.Completed {
			status = models.StatusDone
		} else {
			status = models.StatusTodo
		}
	}

	priority := models.PriorityMedium
	if payload.Priority != nil {
		priority, err = models.ParsePriority(*payload.Priority)
		if err != nil {
			writeModelError(w, err)
			return
		}
	}

	dueDate, err := models.ParseDueDate(payload.DueDate.Value)
	if err != nil {
		writeModelError(w, err)
		return
	}

	now := h.now().UTC()
	task := models.Task{
		Title:       title,
		Description: description,
		Status:      status,
		Priority:    priority,
		DueDate:     dueDate,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	task.SyncCompleted()

	created, err := h.store.CreateTask(r.Context(), task)
	if err != nil {
		h.internalError(w, "create_task", err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *TaskHandler) listTasks(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	filters := store.ListFilters{
		Search: strings.TrimSpace(query.Get("q")),
		Sort:   store.SortCreatedAt,
		Order:  "desc",
		Page:   1,
	}

	if raw := strings.TrimSpace(query.Get("status")); raw != "" {
		status, err := models.ParseStatus(raw)
		if err != nil {
			writeModelError(w, err)
			return
		}
		filters.Status = status
	}
	if raw := strings.TrimSpace(query.Get("priority")); raw != "" {
		priority, err := models.ParsePriority(raw)
		if err != nil {
			writeModelError(w, err)
			return
		}
		filters.Priority = priority
	}
	if raw := strings.TrimSpace(query.Get("sort")); raw != "" {
		if !validSort(raw) {
			writeFieldError(w, "sort", "Sort must be one of created_at, updated_at, due_date, title, priority, status")
			return
		}
		filters.Sort = raw
	}
	if raw := strings.TrimSpace(query.Get("order")); raw != "" {
		order := strings.ToLower(raw)
		if order != "asc" && order != "desc" {
			writeFieldError(w, "order", `Order must be "asc" or "desc"`)
			return
		}
		filters.Order = order
	}
	if len([]rune(filters.Search)) > 200 {
		writeFieldError(w, "q", "Search query must be at most 200 characters")
		return
	}

	paginated := query.Has("page") || query.Has("page_size")
	if paginated {
		if raw := query.Get("page"); raw != "" {
			page, err := strconv.Atoi(raw)
			if err != nil || page < 1 {
				writeFieldError(w, "page", "Page must be a positive integer")
				return
			}
			filters.Page = page
		}
		filters.PageSize = defaultPageSize
		if raw := query.Get("page_size"); raw != "" {
			pageSize, err := strconv.Atoi(raw)
			if err != nil || pageSize < 1 || pageSize > maxPageSize {
				writeFieldError(w, "page_size", "page_size must be an integer between 1 and 100")
				return
			}
			filters.PageSize = pageSize
		}
	}

	result, err := h.store.ListTasks(r.Context(), filters)
	if err != nil {
		h.internalError(w, "list_tasks", err)
		return
	}
	if result.Tasks == nil {
		result.Tasks = []models.Task{}
	}

	// Preserve the original array response when no pagination was requested.
	if !paginated {
		writeJSON(w, http.StatusOK, result.Tasks)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":       result.Tasks,
		"total":       result.Total,
		"page":        result.Page,
		"page_size":   result.PageSize,
		"total_pages": result.TotalPages,
	})
}

func (h *TaskHandler) getTask(w http.ResponseWriter, r *http.Request, id int64) {
	task, err := h.store.GetTask(r.Context(), id)
	if err != nil {
		h.storeError(w, "get_task", err)
		return
	}
	writeJSON(w, http.StatusOK, task)
}

// replaceTask implements PUT as a full replacement while keeping legacy
// title/completed payloads working.
func (h *TaskHandler) replaceTask(w http.ResponseWriter, r *http.Request, id int64) {
	var payload taskPayload
	if err := decodeJSON(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error(), nil)
		return
	}

	title, err := requireTitle(payload.Title)
	if err != nil {
		writeModelError(w, err)
		return
	}
	description, err := optionalDescription(payload.Description, "")
	if err != nil {
		writeModelError(w, err)
		return
	}

	status := models.StatusTodo
	if payload.Status != nil {
		status, err = models.ParseStatus(*payload.Status)
		if err != nil {
			writeModelError(w, err)
			return
		}
	}
	if payload.Completed != nil {
		if payload.Status != nil {
			if *payload.Completed != (status == models.StatusDone) {
				writeFieldError(w, "completed", "completed must match status")
				return
			}
		} else if *payload.Completed {
			status = models.StatusDone
		} else {
			status = models.StatusTodo
		}
	}

	priority := models.PriorityMedium
	if payload.Priority != nil {
		priority, err = models.ParsePriority(*payload.Priority)
		if err != nil {
			writeModelError(w, err)
			return
		}
	}

	dueDate, err := models.ParseDueDate(payload.DueDate.Value)
	if err != nil {
		writeModelError(w, err)
		return
	}

	existing, err := h.store.GetTask(r.Context(), id)
	if err != nil {
		h.storeError(w, "get_task_for_update", err)
		return
	}
	if err := models.ValidateTransition(existing.Status, status); err != nil {
		writeModelError(w, err)
		return
	}

	updated := models.Task{
		ID:          id,
		Title:       title,
		Description: description,
		Status:      status,
		Priority:    priority,
		DueDate:     dueDate,
		CreatedAt:   existing.CreatedAt,
		UpdatedAt:   h.now().UTC(),
	}
	updated.SyncCompleted()

	result, err := h.store.UpdateTask(r.Context(), updated)
	if err != nil {
		h.storeError(w, "update_task", err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

// patchTask implements partial updates, including status transitions and
// clearing optional due dates with null.
func (h *TaskHandler) patchTask(w http.ResponseWriter, r *http.Request, id int64) {
	var payload taskPayload
	if err := decodeJSON(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error(), nil)
		return
	}
	if !payload.hasAnyField() {
		writeError(w, http.StatusBadRequest, "validation_error", "At least one field must be provided", nil)
		return
	}

	existing, err := h.store.GetTask(r.Context(), id)
	if err != nil {
		h.storeError(w, "get_task_for_patch", err)
		return
	}
	updated := existing

	if payload.Title != nil {
		title, err := requireTitle(payload.Title)
		if err != nil {
			writeModelError(w, err)
			return
		}
		updated.Title = title
	}
	if payload.Description != nil {
		description, err := optionalDescription(payload.Description, updated.Description)
		if err != nil {
			writeModelError(w, err)
			return
		}
		updated.Description = description
	}
	if payload.Priority != nil {
		priority, err := models.ParsePriority(*payload.Priority)
		if err != nil {
			writeModelError(w, err)
			return
		}
		updated.Priority = priority
	}
	if payload.DueDate.Set {
		dueDate, err := models.ParseDueDate(payload.DueDate.Value)
		if err != nil {
			writeModelError(w, err)
			return
		}
		updated.DueDate = dueDate
	}

	if payload.Status != nil || payload.Completed != nil {
		target := existing.Status
		if payload.Status != nil {
			parsed, err := models.ParseStatus(*payload.Status)
			if err != nil {
				writeModelError(w, err)
				return
			}
			target = parsed
		}
		if payload.Completed != nil {
			if payload.Status != nil {
				if *payload.Completed != (target == models.StatusDone) {
					writeFieldError(w, "completed", "completed must match status")
					return
				}
			} else if *payload.Completed {
				target = models.StatusDone
			} else if existing.Status == models.StatusDone {
				target = models.StatusTodo
			}
		}
		if err := models.ValidateTransition(existing.Status, target); err != nil {
			writeModelError(w, err)
			return
		}
		updated.Status = target
	}

	updated.UpdatedAt = h.now().UTC()
	updated.SyncCompleted()

	result, err := h.store.UpdateTask(r.Context(), updated)
	if err != nil {
		h.storeError(w, "patch_task", err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func (h *TaskHandler) deleteTask(w http.ResponseWriter, r *http.Request) {
	id, ok := parseTaskID(w, r)
	if !ok {
		return
	}
	if err := h.store.DeleteTask(r.Context(), id); err != nil {
		h.storeError(w, "delete_task", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func requireTitle(raw *string) (string, error) {
	if raw == nil {
		return "", &models.FieldError{Field: "title", Message: "Title is required"}
	}
	title := strings.TrimSpace(*raw)
	if err := models.ValidateTitle(title); err != nil {
		return "", err
	}
	return title, nil
}

func optionalDescription(raw *string, fallback string) (string, error) {
	if raw == nil {
		return fallback, nil
	}
	description := strings.TrimSpace(*raw)
	if err := models.ValidateDescription(description); err != nil {
		return "", err
	}
	return description, nil
}

func validSort(value string) bool {
	switch value {
	case store.SortCreatedAt, store.SortUpdatedAt, store.SortDueDate,
		store.SortTitle, store.SortPriority, store.SortStatus:
		return true
	default:
		return false
	}
}

func parseTaskID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id < 1 {
		writeError(w, http.StatusBadRequest, "invalid_id", "Invalid task ID", nil)
		return 0, false
	}
	return id, true
}

func methodNotAllowed(w http.ResponseWriter, allow string) {
	w.Header().Set("Allow", allow)
	writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed", nil)
}

func writeModelError(w http.ResponseWriter, err error) {
	var fieldErr *models.FieldError
	if errors.As(err, &fieldErr) {
		writeFieldError(w, fieldErr.Field, fieldErr.Message)
		return
	}
	var transitionErr *models.TransitionError
	if errors.As(err, &transitionErr) {
		writeError(w, http.StatusConflict, "invalid_transition", transitionErr.Error(), map[string]string{
			"from": string(transitionErr.From),
			"to":   string(transitionErr.To),
		})
		return
	}
	writeError(w, http.StatusBadRequest, "validation_error", err.Error(), nil)
}

func (h *TaskHandler) storeError(w http.ResponseWriter, operation string, err error) {
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "Task not found", nil)
		return
	}
	h.internalError(w, operation, err)
}

func (h *TaskHandler) internalError(w http.ResponseWriter, operation string, err error) {
	h.logger.Error("request_failed", "operation", operation, "error", err)
	writeError(w, http.StatusInternalServerError, "internal_error", "Internal server error", nil)
}
