package config

import "testing"

func TestLoadDefaults(t *testing.T) {
	t.Setenv("PORT", "")
	t.Setenv("DATABASE_PATH", "")
	t.Setenv("CORS_ALLOWED_ORIGIN", "")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.Port != "8080" || cfg.DatabasePath != "./data/taskflow.db" || cfg.CORSAllowedOrigin != "" {
		t.Fatalf("defaults = %#v", cfg)
	}
}

func TestLoadOverrides(t *testing.T) {
	t.Setenv("PORT", "9090")
	t.Setenv("DATABASE_PATH", "/tmp/taskflow-test.db")
	t.Setenv("CORS_ALLOWED_ORIGIN", "https://example.test")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.Port != "9090" || cfg.DatabasePath != "/tmp/taskflow-test.db" ||
		cfg.CORSAllowedOrigin != "https://example.test" {
		t.Fatalf("overrides = %#v", cfg)
	}
}

func TestLoadRejectsInvalidPort(t *testing.T) {
	for _, value := range []string{"abc", "0", "65536", "-1"} {
		t.Run(value, func(t *testing.T) {
			t.Setenv("PORT", value)
			if _, err := Load(); err == nil {
				t.Fatalf("expected PORT=%q to fail", value)
			}
		})
	}
}
