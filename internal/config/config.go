package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config holds runtime configuration loaded from environment variables.
type Config struct {
	Port              string
	DatabasePath      string
	CORSAllowedOrigin string
	ShutdownTimeout   time.Duration
}

// Load reads configuration from the environment and validates it.
func Load() (Config, error) {
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}
	portNumber, err := strconv.Atoi(port)
	if err != nil || portNumber < 1 || portNumber > 65535 {
		return Config{}, fmt.Errorf("PORT must be a number between 1 and 65535")
	}

	databasePath := strings.TrimSpace(os.Getenv("DATABASE_PATH"))
	if databasePath == "" {
		databasePath = "./data/taskflow.db"
	}

	return Config{
		Port:              port,
		DatabasePath:      databasePath,
		CORSAllowedOrigin: strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGIN")),
		ShutdownTimeout:   10 * time.Second,
	}, nil
}
