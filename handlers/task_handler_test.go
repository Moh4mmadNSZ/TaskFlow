package handlers

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"taskflow/models"
	"taskflow/store"
)

func newTestAPI(t *testing.T, now time.Time) (*httptest.Server, *TaskHandler) {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "api.db"))
	if err != nil {
		t.Fatalf("store.Open() error = %v", err)
	}
	t.Cleanup(func() {
		if err := st.Close(); err != nil {
			t.Errorf("store.Close() error = %v", err)
		}
	})

	handler := NewTaskHandler(st, slog.New(slog.NewTextHandler(io.Discard, nil)))
	handler.now = func() time.Time { return now }
	mux := http.NewServeMux()
	handler.RegisterRoutes(mux)
	server := httptest.NewServer(SecurityHeaders(mux))
	t.Cleanup(server.Close)
	return server, handler
}

func doRequest(t *testing.T, server *httptest.Server, method, path, body string) (int, []byte, http.Header) {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, server.URL+path, reader)
	if err != nil {
		t.Fatalf("NewRequest() error = %v", err)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := server.Client().Do(req)
	if err != nil {
		t.Fatalf("Do() error = %v", err)
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("ReadAll() error = %v", err)
	}
	return resp.StatusCode, data, resp.Header
}

func decodeTask(t *testing.T, data []byte) models.Task {
	t.Helper()
	var task models.Task
	if err := json.Unmarshal(data, &task); err != nil {
		t.Fatalf("decode task: %v\nbody: %s", err, data)
	}
	return task
}

func TestHealth(t *testing.T) {
	t.Parallel()
	server, _ := newTestAPI(t, time.Now())
	status, body, headers := doRequest(t, server, http.MethodGet, "/health", "")
	if status != http.StatusOK {
		t.Fatalf("status = %d, want 200", status)
	}
	if string(body) != "TaskFlow API is running\n" {
		t.Fatalf("body = %q", body)
	}
	if headers.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("security header missing: %v", headers)
	}
}

func TestCreateTaskLegacyAndExtended(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	server, _ := newTestAPI(t, now)

	status, body, _ := doRequest(t, server, http.MethodPost, "/api/v1/tasks",
		`{"title":"  Legacy task  ","completed":true}`)
	if status != http.StatusCreated {
		t.Fatalf("legacy create status = %d, body = %s", status, body)
	}
	legacy := decodeTask(t, body)
	if legacy.Title != "Legacy task" || legacy.Status != models.StatusDone || !legacy.Completed {
		t.Fatalf("legacy task = %#v", legacy)
	}
	if legacy.Priority != models.PriorityMedium {
		t.Fatalf("legacy priority = %q", legacy.Priority)
	}
	if !legacy.CreatedAt.Equal(now) || !legacy.UpdatedAt.Equal(now) {
		t.Fatalf("timestamps = %v / %v", legacy.CreatedAt, legacy.UpdatedAt)
	}

	status, body, _ = doRequest(t, server, http.MethodPost, "/api/v1/tasks",
		`{"title":"Modern task","description":"Details","status":"in_progress","priority":"high","due_date":"2026-12-31"}`)
	if status != http.StatusCreated {
		t.Fatalf("extended create status = %d, body = %s", status, body)
	}
	task := decodeTask(t, body)
	if task.Status != models.StatusInProgress || task.Priority != models.PriorityHigh {
		t.Fatalf("extended task = %#v", task)
	}
	if task.DueDate == nil || *task.DueDate != "2026-12-31" || task.Description != "Details" {
		t.Fatalf("extended task fields = %#v", task)
	}

	status, body, _ = doRequest(t, server, http.MethodPost, "/api/v1/tasks",
		`{"title":"In progress task","status":"in_progress","completed":false}`)
	if status != http.StatusCreated {
		t.Fatalf("in-progress create status = %d, body = %s", status, body)
	}
	inProgress := decodeTask(t, body)
	if inProgress.Status != models.StatusInProgress || inProgress.Completed {
		t.Fatalf("in-progress task = %#v", inProgress)
	}
}

func TestCreateTaskValidation(t *testing.T) {
	t.Parallel()
	server, _ := newTestAPI(t, time.Now())

	cases := []struct {
		name       string
		body       string
		wantStatus int
		wantCode   string
	}{
		{name: "empty title", body: `{"title":"   "}`, wantStatus: 400, wantCode: "validation_error"},
		{name: "missing title", body: `{"description":"No title"}`, wantStatus: 400, wantCode: "validation_error"},
		{name: "invalid status", body: `{"title":"Task","status":"blocked"}`, wantStatus: 400, wantCode: "validation_error"},
		{name: "invalid priority", body: `{"title":"Task","priority":"critical"}`, wantStatus: 400, wantCode: "validation_error"},
		{name: "invalid due date", body: `{"title":"Task","due_date":"2026-02-30"}`, wantStatus: 400, wantCode: "validation_error"},
		{name: "malformed JSON", body: `{"title":`, wantStatus: 400, wantCode: "invalid_json"},
		{name: "unknown field", body: `{"title":"Task","fake":true}`, wantStatus: 400, wantCode: "invalid_json"},
		{name: "inconsistent completed", body: `{"title":"Task","status":"todo","completed":true}`, wantStatus: 400, wantCode: "validation_error"},
		{name: "completed true on done mismatch", body: `{"title":"Task","status":"done","completed":false}`, wantStatus: 400, wantCode: "validation_error"},
		{name: "trailing JSON", body: `{"title":"Task"} {}`, wantStatus: 400, wantCode: "invalid_json"},
		{name: "empty body", body: "", wantStatus: 400, wantCode: "invalid_json"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			status, body, _ := doRequest(t, server, http.MethodPost, "/api/v1/tasks", tc.body)
			if status != tc.wantStatus {
				t.Fatalf("status = %d, want %d, body = %s", status, tc.wantStatus, body)
			}
			var response struct {
				Error string `json:"error"`
				Code  string `json:"code"`
			}
			if err := json.Unmarshal(body, &response); err != nil {
				t.Fatalf("decode error: %v, body = %s", err, body)
			}
			if response.Code != tc.wantCode || response.Error == "" {
				t.Fatalf("error response = %#v", response)
			}
		})
	}
}

func TestListTasksCompatibilityAndPagination(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	server, _ := newTestAPI(t, now)

	for _, body := range []string{
		`{"title":"Alpha task","status":"todo","priority":"high","due_date":"2026-12-30"}`,
		`{"title":"Beta task","status":"in_progress","priority":"medium"}`,
		`{"title":"Gamma task","status":"done","priority":"low","due_date":"2026-12-20"}`,
	} {
		status, response, _ := doRequest(t, server, http.MethodPost, "/api/v1/tasks", body)
		if status != http.StatusCreated {
			t.Fatalf("create status = %d, body = %s", status, response)
		}
	}

	status, body, _ := doRequest(t, server, http.MethodGet, "/api/v1/tasks", "")
	if status != http.StatusOK {
		t.Fatalf("legacy list status = %d, body = %s", status, body)
	}
	var legacy []models.Task
	if err := json.Unmarshal(body, &legacy); err != nil {
		t.Fatalf("legacy list should be an array: %v, body = %s", err, body)
	}
	if len(legacy) != 3 {
		t.Fatalf("legacy list length = %d", len(legacy))
	}

	status, body, _ = doRequest(t, server, http.MethodGet,
		"/api/v1/tasks?page=1&page_size=2&sort=title&order=asc&q=task", "")
	if status != http.StatusOK {
		t.Fatalf("paginated list status = %d, body = %s", status, body)
	}
	var page struct {
		Items      []models.Task `json:"items"`
		Total      int           `json:"total"`
		Page       int           `json:"page"`
		PageSize   int           `json:"page_size"`
		TotalPages int           `json:"total_pages"`
	}
	if err := json.Unmarshal(body, &page); err != nil {
		t.Fatalf("decode page: %v, body = %s", err, body)
	}
	if page.Total != 3 || page.TotalPages != 2 || len(page.Items) != 2 || page.Items[0].Title != "Alpha task" {
		t.Fatalf("page = %#v", page)
	}

	status, body, _ = doRequest(t, server, http.MethodGet, "/api/v1/tasks?status=todo&priority=high", "")
	if status != http.StatusOK {
		t.Fatalf("filter list status = %d, body = %s", status, body)
	}
	var filtered []models.Task
	if err := json.Unmarshal(body, &filtered); err != nil {
		t.Fatalf("decode filtered list: %v", err)
	}
	if len(filtered) != 1 || filtered[0].Title != "Alpha task" {
		t.Fatalf("filtered list = %#v", filtered)
	}

	for _, path := range []string{
		"/api/v1/tasks?status=blocked",
		"/api/v1/tasks?priority=critical",
		"/api/v1/tasks?sort=drop_table",
		"/api/v1/tasks?order=sideways",
		"/api/v1/tasks?page=0",
		"/api/v1/tasks?page_size=101",
	} {
		status, body, _ := doRequest(t, server, http.MethodGet, path, "")
		if status != http.StatusBadRequest {
			t.Errorf("%s status = %d, want 400, body = %s", path, status, body)
		}
	}
}

func TestGetReplacePatchDelete(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	server, _ := newTestAPI(t, now)

	status, body, _ := doRequest(t, server, http.MethodPost, "/api/v1/tasks",
		`{"title":"Original","description":"Before","priority":"low"}`)
	if status != http.StatusCreated {
		t.Fatalf("create status = %d, body = %s", status, body)
	}
	created := decodeTask(t, body)

	status, body, _ = doRequest(t, server, http.MethodGet, "/api/v1/tasks/"+itoa(created.ID), "")
	if status != http.StatusOK || decodeTask(t, body).Title != "Original" {
		t.Fatalf("get status = %d, body = %s", status, body)
	}

	status, body, _ = doRequest(t, server, http.MethodPut, "/api/v1/tasks/"+itoa(created.ID),
		`{"title":"Completed legacy","completed":true}`)
	if status != http.StatusOK {
		t.Fatalf("put status = %d, body = %s", status, body)
	}
	replaced := decodeTask(t, body)
	if replaced.Status != models.StatusDone || !replaced.Completed || replaced.Description != "" {
		t.Fatalf("replaced task = %#v", replaced)
	}

	status, body, _ = doRequest(t, server, http.MethodPatch, "/api/v1/tasks/"+itoa(created.ID),
		`{"status":"in_progress"}`)
	if status != http.StatusConflict {
		t.Fatalf("invalid transition status = %d, want 409, body = %s", status, body)
	}
	var conflict struct {
		Code    string            `json:"code"`
		Details map[string]string `json:"details"`
	}
	if err := json.Unmarshal(body, &conflict); err != nil {
		t.Fatalf("decode conflict: %v", err)
	}
	if conflict.Code != "invalid_transition" || conflict.Details["from"] != "done" || conflict.Details["to"] != "in_progress" {
		t.Fatalf("conflict = %#v", conflict)
	}

	status, body, _ = doRequest(t, server, http.MethodPatch, "/api/v1/tasks/"+itoa(created.ID),
		`{"status":"todo","priority":"high","description":"After","due_date":null}`)
	if status != http.StatusOK {
		t.Fatalf("patch status = %d, body = %s", status, body)
	}
	patched := decodeTask(t, body)
	if patched.Status != models.StatusTodo || patched.Priority != models.PriorityHigh || patched.Description != "After" {
		t.Fatalf("patched task = %#v", patched)
	}
	if patched.DueDate != nil {
		t.Fatalf("due date should be cleared, got %v", patched.DueDate)
	}

	status, body, _ = doRequest(t, server, http.MethodPatch, "/api/v1/tasks/"+itoa(created.ID), `{}`)
	if status != http.StatusBadRequest {
		t.Fatalf("empty patch status = %d, body = %s", status, body)
	}

	status, body, _ = doRequest(t, server, http.MethodDelete, "/api/v1/tasks/"+itoa(created.ID), "")
	if status != http.StatusNoContent || len(body) != 0 {
		t.Fatalf("delete status = %d, body = %q", status, body)
	}
	status, body, _ = doRequest(t, server, http.MethodGet, "/api/v1/tasks/"+itoa(created.ID), "")
	if status != http.StatusNotFound {
		t.Fatalf("get after delete status = %d, body = %s", status, body)
	}
	status, _, _ = doRequest(t, server, http.MethodDelete, "/api/v1/tasks/"+itoa(created.ID), "")
	if status != http.StatusNotFound {
		t.Fatalf("second delete status = %d", status)
	}
}

func TestStatsEndpoint(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	server, _ := newTestAPI(t, now)

	for _, body := range []string{
		`{"title":"Overdue","status":"todo","priority":"high","due_date":"2026-12-20"}`,
		`{"title":"Due soon","status":"in_progress","priority":"medium","due_date":"2026-12-25"}`,
		`{"title":"Done","status":"done","priority":"low"}`,
	} {
		status, response, _ := doRequest(t, server, http.MethodPost, "/api/v1/tasks", body)
		if status != http.StatusCreated {
			t.Fatalf("create status = %d, body = %s", status, response)
		}
	}

	status, body, _ := doRequest(t, server, http.MethodGet, "/api/v1/stats", "")
	if status != http.StatusOK {
		t.Fatalf("stats status = %d, body = %s", status, body)
	}
	var stats models.Stats
	if err := json.Unmarshal(body, &stats); err != nil {
		t.Fatalf("decode stats: %v", err)
	}
	if stats.Total != 3 || stats.Completed != 1 || stats.Active != 2 || stats.Overdue != 1 || stats.DueSoon != 1 {
		t.Fatalf("stats = %#v", stats)
	}
	if stats.CompletionRate != 33 || stats.ByStatus.Todo != 1 || stats.ByPriority.High != 1 {
		t.Fatalf("stats details = %#v", stats)
	}
}

func TestErrorsAndMethods(t *testing.T) {
	t.Parallel()
	server, _ := newTestAPI(t, time.Now())

	status, body, headers := doRequest(t, server, http.MethodPost, "/health", "")
	if status != http.StatusMethodNotAllowed || headers.Get("Allow") != "GET" {
		t.Fatalf("health POST = %d, allow %q, body %s", status, headers.Get("Allow"), body)
	}
	status, _, headers = doRequest(t, server, http.MethodDelete, "/api/v1/tasks", "")
	if status != http.StatusMethodNotAllowed || headers.Get("Allow") != "GET, POST" {
		t.Fatalf("tasks DELETE = %d, allow %q", status, headers.Get("Allow"))
	}
	status, body, _ = doRequest(t, server, http.MethodGet, "/api/v1/tasks/not-a-number", "")
	if status != http.StatusBadRequest {
		t.Fatalf("invalid id status = %d, body = %s", status, body)
	}
	status, body, _ = doRequest(t, server, http.MethodGet, "/api/v1/tasks/999", "")
	if status != http.StatusNotFound {
		t.Fatalf("missing task status = %d, body = %s", status, body)
	}
	status, body, _ = doRequest(t, server, http.MethodGet, "/missing", "")
	if status != http.StatusNotFound || !bytes.Contains(body, []byte(`"code":"not_found"`)) {
		t.Fatalf("missing route status = %d, body = %s", status, body)
	}
}

func itoa(id int64) string {
	return strconv.FormatInt(id, 10)
}
