package store

import (
	"context"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"taskflow/models"

	_ "modernc.org/sqlite"
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

// SQLiteStore stores tasks in a SQLite database.
type SQLiteStore struct {
	db *sql.DB
}

// Open opens (or creates) a SQLite database, creates missing parent
// directories, and applies embedded migrations.
func Open(path string) (*SQLiteStore, error) {
	if strings.TrimSpace(path) == "" {
		return nil, errors.New("database path cannot be empty")
	}
	if dir := filepath.Dir(path); path != ":memory:" && !strings.HasPrefix(path, "file:") {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, fmt.Errorf("create database directory: %w", err)
		}
	}

	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open sqlite database: %w", err)
	}
	// A single connection keeps writes deterministic and avoids lock
	// contention for this single-user local application.
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)

	for _, pragma := range []string{
		"PRAGMA busy_timeout = 5000",
		"PRAGMA journal_mode = WAL",
		"PRAGMA foreign_keys = ON",
	} {
		if _, err := db.Exec(pragma); err != nil {
			db.Close()
			return nil, fmt.Errorf("configure sqlite database: %w", err)
		}
	}

	st := &SQLiteStore{db: db}
	if err := st.migrate(context.Background()); err != nil {
		db.Close()
		return nil, err
	}
	return st, nil
}

func (s *SQLiteStore) migrate(ctx context.Context) error {
	if _, err := s.db.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version TEXT PRIMARY KEY,
			applied_at TEXT NOT NULL
		)
	`); err != nil {
		return fmt.Errorf("create migrations table: %w", err)
	}

	entries, err := fs.ReadDir(migrationFiles, "migrations")
	if err != nil {
		return fmt.Errorf("read migrations: %w", err)
	}
	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".sql") {
			names = append(names, entry.Name())
		}
	}
	sort.Strings(names)

	for _, name := range names {
		var exists int
		err := s.db.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM schema_migrations WHERE version = ?`, name,
		).Scan(&exists)
		if err != nil {
			return fmt.Errorf("check migration %s: %w", name, err)
		}
		if exists > 0 {
			continue
		}

		script, err := migrationFiles.ReadFile("migrations/" + name)
		if err != nil {
			return fmt.Errorf("read migration %s: %w", name, err)
		}
		tx, err := s.db.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("begin migration %s: %w", name, err)
		}
		if _, err := tx.ExecContext(ctx, string(script)); err != nil {
			tx.Rollback()
			return fmt.Errorf("apply migration %s: %w", name, err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
			name, time.Now().UTC().Format(time.RFC3339Nano),
		); err != nil {
			tx.Rollback()
			return fmt.Errorf("record migration %s: %w", name, err)
		}
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("commit migration %s: %w", name, err)
		}
	}
	return nil
}

// Ping checks that the database is reachable.
func (s *SQLiteStore) Ping(ctx context.Context) error {
	return s.db.PingContext(ctx)
}

// Close closes the database connection.
func (s *SQLiteStore) Close() error {
	return s.db.Close()
}

// CreateTask inserts a task and returns it with its generated ID.
func (s *SQLiteStore) CreateTask(ctx context.Context, task models.Task) (models.Task, error) {
	result, err := s.db.ExecContext(ctx, `
		INSERT INTO tasks (title, description, status, priority, due_date, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`,
		task.Title,
		task.Description,
		string(task.Status),
		string(task.Priority),
		nullableDate(task.DueDate),
		formatTime(task.CreatedAt),
		formatTime(task.UpdatedAt),
	)
	if err != nil {
		return models.Task{}, fmt.Errorf("insert task: %w", err)
	}
	id, err := result.LastInsertId()
	if err != nil {
		return models.Task{}, fmt.Errorf("read inserted task id: %w", err)
	}
	task.ID = id
	task.SyncCompleted()
	return task, nil
}

// GetTask fetches a task by ID.
func (s *SQLiteStore) GetTask(ctx context.Context, id int64) (models.Task, error) {
	row := s.db.QueryRowContext(ctx, `
		SELECT id, title, description, status, priority, due_date, created_at, updated_at
		FROM tasks WHERE id = ?
	`, id)
	task, err := scanTask(row)
	if errors.Is(err, sql.ErrNoRows) {
		return models.Task{}, ErrNotFound
	}
	if err != nil {
		return models.Task{}, fmt.Errorf("get task: %w", err)
	}
	return task, nil
}

// ListTasks returns tasks matching the filters with sorting and pagination.
func (s *SQLiteStore) ListTasks(ctx context.Context, filters ListFilters) (ListResult, error) {
	where := make([]string, 0, 3)
	args := make([]any, 0, 4)

	if search := strings.TrimSpace(filters.Search); search != "" {
		pattern := "%" + escapeLike(strings.ToLower(search)) + "%"
		where = append(where,
			`(LOWER(title) LIKE ? ESCAPE '\' OR LOWER(description) LIKE ? ESCAPE '\')`)
		args = append(args, pattern, pattern)
	}
	if filters.Status != "" {
		where = append(where, "status = ?")
		args = append(args, string(filters.Status))
	}
	if filters.Priority != "" {
		where = append(where, "priority = ?")
		args = append(args, string(filters.Priority))
	}

	whereClause := ""
	if len(where) > 0 {
		whereClause = " WHERE " + strings.Join(where, " AND ")
	}

	var total int
	if err := s.db.QueryRowContext(ctx,
		"SELECT COUNT(*) FROM tasks"+whereClause, args...,
	).Scan(&total); err != nil {
		return ListResult{}, fmt.Errorf("count tasks: %w", err)
	}

	query := `SELECT id, title, description, status, priority, due_date, created_at, updated_at
		FROM tasks` + whereClause + " ORDER BY " + orderClause(filters.Sort, filters.Order)

	listArgs := append([]any(nil), args...)
	if filters.PageSize > 0 {
		query += " LIMIT ? OFFSET ?"
		page := filters.Page
		if page < 1 {
			page = 1
		}
		listArgs = append(listArgs, filters.PageSize, (page-1)*filters.PageSize)
	}

	rows, err := s.db.QueryContext(ctx, query, listArgs...)
	if err != nil {
		return ListResult{}, fmt.Errorf("list tasks: %w", err)
	}
	defer rows.Close()

	tasks := make([]models.Task, 0)
	for rows.Next() {
		task, err := scanTask(rows)
		if err != nil {
			return ListResult{}, fmt.Errorf("scan task: %w", err)
		}
		tasks = append(tasks, task)
	}
	if err := rows.Err(); err != nil {
		return ListResult{}, fmt.Errorf("iterate tasks: %w", err)
	}

	result := ListResult{
		Tasks:    tasks,
		Total:    total,
		Page:     filters.Page,
		PageSize: filters.PageSize,
	}
	if filters.PageSize > 0 && total > 0 {
		result.TotalPages = int(math.Ceil(float64(total) / float64(filters.PageSize)))
	}
	return result, nil
}

// UpdateTask replaces a task's mutable fields.
func (s *SQLiteStore) UpdateTask(ctx context.Context, task models.Task) (models.Task, error) {
	result, err := s.db.ExecContext(ctx, `
		UPDATE tasks
		SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, updated_at = ?
		WHERE id = ?
	`,
		task.Title,
		task.Description,
		string(task.Status),
		string(task.Priority),
		nullableDate(task.DueDate),
		formatTime(task.UpdatedAt),
		task.ID,
	)
	if err != nil {
		return models.Task{}, fmt.Errorf("update task: %w", err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return models.Task{}, fmt.Errorf("check updated rows: %w", err)
	}
	if affected == 0 {
		return models.Task{}, ErrNotFound
	}
	task.SyncCompleted()
	return task, nil
}

// DeleteTask deletes a task by ID.
func (s *SQLiteStore) DeleteTask(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM tasks WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete task: %w", err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("check deleted rows: %w", err)
	}
	if affected == 0 {
		return ErrNotFound
	}
	return nil
}

// Stats computes dashboard aggregates for the current task set.
func (s *SQLiteStore) Stats(ctx context.Context, today time.Time, dueSoonDays int) (models.Stats, error) {
	now := today.UTC()
	todayDate := now.Format(models.DateLayout)
	cutoff := now.AddDate(0, 0, dueSoonDays).Format(models.DateLayout)

	var stats models.Stats
	err := s.db.QueryRowContext(ctx, `
		SELECT
			COUNT(*),
			COALESCE(SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN status != 'done' AND due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN status != 'done' AND due_date IS NOT NULL AND due_date >= ? AND due_date <= ? THEN 1 ELSE 0 END), 0)
		FROM tasks
	`, todayDate, todayDate, cutoff).Scan(&stats.Total, &stats.Completed, &stats.Overdue, &stats.DueSoon)
	if err != nil {
		return models.Stats{}, fmt.Errorf("compute task totals: %w", err)
	}
	stats.Active = stats.Total - stats.Completed
	if stats.Total > 0 {
		stats.CompletionRate = int(math.Round(float64(stats.Completed) * 100 / float64(stats.Total)))
	}

	rows, err := s.db.QueryContext(ctx, `SELECT status, COUNT(*) FROM tasks GROUP BY status`)
	if err != nil {
		return models.Stats{}, fmt.Errorf("count tasks by status: %w", err)
	}
	for rows.Next() {
		var status string
		var count int
		if err := rows.Scan(&status, &count); err != nil {
			rows.Close()
			return models.Stats{}, fmt.Errorf("scan status count: %w", err)
		}
		switch models.Status(status) {
		case models.StatusTodo:
			stats.ByStatus.Todo = count
		case models.StatusInProgress:
			stats.ByStatus.InProgress = count
		case models.StatusDone:
			stats.ByStatus.Done = count
		}
	}
	if err := rows.Close(); err != nil {
		return models.Stats{}, fmt.Errorf("close status rows: %w", err)
	}

	rows, err = s.db.QueryContext(ctx, `SELECT priority, COUNT(*) FROM tasks GROUP BY priority`)
	if err != nil {
		return models.Stats{}, fmt.Errorf("count tasks by priority: %w", err)
	}
	for rows.Next() {
		var priority string
		var count int
		if err := rows.Scan(&priority, &count); err != nil {
			rows.Close()
			return models.Stats{}, fmt.Errorf("scan priority count: %w", err)
		}
		switch models.Priority(priority) {
		case models.PriorityLow:
			stats.ByPriority.Low = count
		case models.PriorityMedium:
			stats.ByPriority.Medium = count
		case models.PriorityHigh:
			stats.ByPriority.High = count
		}
	}
	if err := rows.Close(); err != nil {
		return models.Stats{}, fmt.Errorf("close priority rows: %w", err)
	}
	return stats, nil
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanTask(scanner rowScanner) (models.Task, error) {
	var task models.Task
	var status, priority string
	var dueDate sql.NullString
	var createdAt, updatedAt string
	if err := scanner.Scan(
		&task.ID,
		&task.Title,
		&task.Description,
		&status,
		&priority,
		&dueDate,
		&createdAt,
		&updatedAt,
	); err != nil {
		return models.Task{}, err
	}
	task.Status = models.Status(status)
	task.Priority = models.Priority(priority)
	if dueDate.Valid {
		value := dueDate.String
		task.DueDate = &value
	}
	created, err := time.Parse(time.RFC3339Nano, createdAt)
	if err != nil {
		return models.Task{}, fmt.Errorf("parse created_at: %w", err)
	}
	updated, err := time.Parse(time.RFC3339Nano, updatedAt)
	if err != nil {
		return models.Task{}, fmt.Errorf("parse updated_at: %w", err)
	}
	task.CreatedAt = created
	task.UpdatedAt = updated
	task.SyncCompleted()
	return task, nil
}

func nullableDate(date *string) any {
	if date == nil {
		return nil
	}
	return *date
}

func formatTime(t time.Time) string {
	return t.UTC().Format(time.RFC3339Nano)
}

func escapeLike(value string) string {
	replacer := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return replacer.Replace(value)
}

func orderClause(sortField, order string) string {
	direction := "DESC"
	if strings.EqualFold(order, "asc") {
		direction = "ASC"
	}
	switch sortField {
	case SortUpdatedAt:
		return "updated_at " + direction + ", id " + direction
	case SortDueDate:
		return "CASE WHEN due_date IS NULL THEN 1 ELSE 0 END ASC, due_date " + direction + ", id " + direction
	case SortTitle:
		return "LOWER(title) " + direction + ", id " + direction
	case SortPriority:
		return "CASE priority WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END " + direction + ", id " + direction
	case SortStatus:
		return "CASE status WHEN 'todo' THEN 1 WHEN 'in_progress' THEN 2 ELSE 3 END " + direction + ", id " + direction
	case SortCreatedAt:
		return "created_at " + direction + ", id " + direction
	default:
		return "created_at DESC, id DESC"
	}
}
