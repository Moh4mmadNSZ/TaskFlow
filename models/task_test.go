package models

import (
	"errors"
	"strings"
	"testing"
)

func TestValidateTitle(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name    string
		title   string
		wantErr bool
	}{
		{name: "valid", title: "Write tests"},
		{name: "trims whitespace", title: "  Write tests  "},
		{name: "empty", title: "   ", wantErr: true},
		{name: "too long", title: strings.Repeat("a", MaxTitleLength+1), wantErr: true},
		{name: "unicode length", title: strings.Repeat("é", MaxTitleLength)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			err := ValidateTitle(tc.title)
			if tc.wantErr && err == nil {
				t.Fatal("expected an error, got nil")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if err != nil {
				var fieldErr *FieldError
				if !errors.As(err, &fieldErr) || fieldErr.Field != "title" {
					t.Fatalf("expected title FieldError, got %#v", err)
				}
			}
		})
	}
}

func TestParseStatusAndPriority(t *testing.T) {
	t.Parallel()
	status, err := ParseStatus(" In_Progress ")
	if err != nil || status != StatusInProgress {
		t.Fatalf("ParseStatus() = %q, %v", status, err)
	}
	if _, err := ParseStatus("blocked"); err == nil {
		t.Fatal("expected invalid status error")
	}

	priority, err := ParsePriority("HIGH")
	if err != nil || priority != PriorityHigh {
		t.Fatalf("ParsePriority() = %q, %v", priority, err)
	}
	if _, err := ParsePriority("critical"); err == nil {
		t.Fatal("expected invalid priority error")
	}
}

func TestParseDueDate(t *testing.T) {
	t.Parallel()
	valid := "2026-12-31"
	got, err := ParseDueDate(&valid)
	if err != nil || got == nil || *got != valid {
		t.Fatalf("ParseDueDate() = %v, %v", got, err)
	}

	empty := "   "
	got, err = ParseDueDate(&empty)
	if err != nil || got != nil {
		t.Fatalf("empty due date = %v, %v", got, err)
	}

	for _, invalid := range []string{"2026-02-30", "31-12-2026", "2026-1-1", "tomorrow"} {
		value := invalid
		if _, err := ParseDueDate(&value); err == nil {
			t.Fatalf("expected %q to be rejected", invalid)
		}
	}
}

func TestValidateTransition(t *testing.T) {
	t.Parallel()
	valid := []struct{ from, to Status }{
		{StatusTodo, StatusTodo},
		{StatusTodo, StatusInProgress},
		{StatusTodo, StatusDone},
		{StatusInProgress, StatusTodo},
		{StatusInProgress, StatusInProgress},
		{StatusInProgress, StatusDone},
		{StatusDone, StatusDone},
		{StatusDone, StatusTodo},
	}
	for _, tc := range valid {
		if err := ValidateTransition(tc.from, tc.to); err != nil {
			t.Errorf("ValidateTransition(%q, %q) = %v", tc.from, tc.to, err)
		}
	}

	invalid := []struct{ from, to Status }{
		{StatusDone, StatusInProgress},
	}
	for _, tc := range invalid {
		err := ValidateTransition(tc.from, tc.to)
		var transitionErr *TransitionError
		if !errors.As(err, &transitionErr) {
			t.Errorf("expected TransitionError for %q -> %q, got %v", tc.from, tc.to, err)
		}
	}
}

func TestSyncCompleted(t *testing.T) {
	t.Parallel()
	task := Task{Status: StatusDone}
	task.SyncCompleted()
	if !task.Completed {
		t.Fatal("done task should be completed")
	}
	task.Status = StatusInProgress
	task.SyncCompleted()
	if task.Completed {
		t.Fatal("in-progress task should not be completed")
	}
}
