# TaskFlow

TaskFlow is a focused, full-stack task manager for planning, prioritising, and finishing work. It pairs a Go REST API backed by SQLite with a responsive React + TypeScript web client built on Vite, Tailwind CSS, Radix primitives, and TanStack Query.

The original in-memory TaskFlow API has been preserved and extended: existing `/api/v1/tasks` payloads such as `{"title":"..."}` and legacy `completed` flags continue to work, while tasks now persist across restarts and gain descriptions, statuses, priorities, due dates, filtering, sorting, pagination, workspace statistics, and a polished web UI.

## Highlights

- **Go API** — standard-library `net/http` routing, layered handler/model/store packages, consistent JSON errors, request validation, status transition rules, request size limits, structured request logs, security headers, and graceful shutdown.
- **SQLite persistence** — pure-Go driver (`modernc.org/sqlite`, no CGO), embedded migration, WAL mode, configurable database path, and safe backup guidance.
- **Modern web app** — Dashboard with live stats, task list and Kanban board, create/edit dialogs, detail view, search, filters, sorting, pagination, destructive confirmation, toasts, responsive navigation, and a persisted light/dark/system theme.
- **Tested** — Go unit, persistence, handler, and middleware tests; Vitest + Testing Library component/form/page tests; Playwright end-to-end task lifecycle, theme persistence, and mobile navigation tests.
- **Deployable** — multi-stage Dockerfiles, Nginx SPA + API proxy, Docker Compose, environment examples, and GitHub Actions quality gates.

## Architecture

```text
web/ (React + Vite + Tailwind)                 Go API
┌────────────────────────────────────┐        ┌─────────────────────────────────────┐
│ Pages & components                 │        │ main.go — config, server, shutdown  │
│ TanStack Query ─ typed api client  │──/api──▶│ handlers — HTTP, validation, errors │
│ Preferences (theme, default view)  │        │ models  — domain types & rules      │
└────────────────────────────────────┘        │ store   — Store interface + SQLite  │
                                              └──────────────────┬──────────────────┘
                                                                 │
                                                           data/taskflow.db
```

In local development Vite proxies `/api` and `/health` to the Go API on port `8080`, so no CORS configuration is needed. In production the web container's Nginx serves the built SPA and proxies `/api` and `/health` to the API container. `CORS_ALLOWED_ORIGIN` is optional for setups that deliberately host the web app on a separate origin.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for design decisions and trade-offs.

## Tech Stack

| Layer | Technology |
| --- | --- |
| API | Go 1.26, `net/http`, `log/slog` |
| Persistence | SQLite via `modernc.org/sqlite`, embedded SQL migrations |
| Web | React 19, TypeScript, Vite, React Router, TanStack Query |
| UI | Tailwind CSS, shadcn/ui-style components on Radix primitives, Lucide icons, Inter |
| Tests | Go `testing` + `httptest`, Vitest, Testing Library, Playwright |
| Delivery | Docker multi-stage builds, Docker Compose, Nginx, GitHub Actions |

## Quick Start (local development)

Requirements: Go 1.26+, Node.js 24+ and npm.

```bash
# 1. Start the API (terminal 1)
cp .env.example .env  # optional; defaults work without it
go run .

# 2. Start the web client (terminal 2)
cd web
npm ci
npm run dev
```

Open <http://localhost:5173>. The API listens on <http://localhost:8080> with `GET /health` as a health check. The SQLite database is created automatically at `./data/taskflow.db`.

To use different API settings, export environment variables before starting the server (for example `PORT=9090 DATABASE_PATH=/var/lib/taskflow/tasks.db go run .`) and set `VITE_API_PROXY_TARGET=http://127.0.0.1:9090` for the Vite dev server. To point a production build at a separate API origin, set `VITE_API_BASE_URL`.

## Run with Docker Compose

```bash
docker compose up --build -d
```

- Web app: <http://localhost:8080> (override the host port with `TASKFLOW_PORT=3000 docker compose up --build -d`)
- The API is reachable internally at `api:8080`; Nginx proxies `/api/` and `/health` to it.
- Task data lives in the named volume `taskflow-data`, mounted at `/app/data` in the API container.

Stop the stack with `docker compose down`. Add `-v` only if you intend to delete stored tasks.

## Configuration

| Variable | Default | Used by | Description |
| --- | --- | --- | --- |
| `PORT` | `8080` | API | HTTP port, must be an integer from 1 to 65535. |
| `DATABASE_PATH` | `./data/taskflow.db` | API | SQLite file path. Parent directories are created automatically. |
| `CORS_ALLOWED_ORIGIN` | empty | API | Optional exact origin to allow via CORS. Leave empty for the default same-origin proxy setup. |
| `VITE_API_BASE_URL` | empty | Web build | Base URL for API requests at build time. Empty means same origin (`/api/...`). |
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:8080` | Vite dev/preview | Backend target for the dev proxy only. |
| `TASKFLOW_PORT` | `8080` | Docker Compose | Host port published for the web container. |

Copy `.env.example` to `.env` for local API settings and `web/.env.example` to `web/.env` for frontend build settings. Never commit real `.env` files.

## API

See [docs/API.md](docs/API.md) for the readable endpoint reference and [docs/openapi.yaml](docs/openapi.yaml) for the OpenAPI 3.0 specification.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness + database connectivity check (plain text). |
| `GET` | `/api/v1/tasks` | List tasks; supports search, filters, sorting, and optional pagination. |
| `POST` | `/api/v1/tasks` | Create a task. |
| `GET` | `/api/v1/tasks/{id}` | Fetch one task. |
| `PUT` | `/api/v1/tasks/{id}` | Replace a task. |
| `PATCH` | `/api/v1/tasks/{id}` | Partially update a task, including status transitions. |
| `DELETE` | `/api/v1/tasks/{id}` | Delete a task (`204 No Content`). |
| `GET` | `/api/v1/stats` | Workspace totals, completion rate, overdue/due-soon counts, and breakdowns. |

### Compatibility notes

- `GET /api/v1/tasks` without `page` or `page_size` returns a JSON array, as the original API did. Supplying either parameter returns a paginated envelope (`items`, `total`, `page`, `page_size`, `total_pages`).
- Errors are JSON objects with a human-readable `error` message plus `code` and optional `details` for programmatic handling.
- Tasks accept both the modern `status` field (`todo`, `in_progress`, `done`) and the legacy `completed` boolean. `completed` is always derived from `status` in responses.
- Unknown JSON fields, trailing JSON, and oversized bodies (> 1 MiB) are rejected with `400`.

## Database, initialisation, and backups

- **Initialisation:** no manual step is required. On startup the API opens `DATABASE_PATH`, creates parent directories, and applies the embedded migration in `store/migrations/` (`schema_migrations` tracks applied versions). Schema changes happen transactionally with `PRAGMA foreign_keys=ON`, WAL journaling, a busy timeout, and a single pooled connection.
- **Reset locally:** stop the API and delete `./data/taskflow.db` (plus `-wal`/`-shm` files if present); the next start recreates an empty database.
- **Online backup (recommended):** use SQLite's backup-safe command while the API is running:

  ```bash
  sqlite3 ./data/taskflow.db ".backup './data/taskflow-backup-$(date +%F).db'"
  ```

- **Docker volume backup:** copy a consistent snapshot out of the running container:

  ```bash
  docker compose exec api sh -c "cp /app/data/taskflow.db /app/data/backup.db"
  docker compose cp api:/app/data/backup.db ./taskflow-backup.db
  docker compose exec api rm /app/data/backup.db
  ```

  Alternatively stop the API container before copying `/app/data/taskflow.db` from the volume.
- **Restore:** stop the API, replace the database file with the backup (removing stale `-wal`/`-shm` files), then start the API again.

## Testing and quality checks

Backend:

```bash
gofmt -l main.go handlers internal models store   # should print nothing after formatting
go vet . ./handlers/... ./internal/... ./models/... ./store/...
go test -race -count=1 . ./handlers/... ./internal/... ./models/... ./store/...
go build . ./handlers/... ./internal/... ./models/... ./store/...
```

The package paths are listed explicitly so the Go tooling ignores any nested files inside `web/node_modules`.

Frontend:

```bash
cd web
npm run lint
npm run typecheck
npm test
npm run build
```

End-to-end (starts a disposable SQLite database, the Go API on port `18080`, and Vite on port `4173`):

```bash
cd web
npx playwright install chromium   # once, unless using an existing Chrome
npm run e2e
# or use a system browser:
# PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/google-chrome npm run e2e
```

The GitHub Actions workflow in `.github/workflows/ci.yml` runs backend checks, frontend checks, Playwright E2E, and Docker image builds.

## Project Structure

```text
.
├── main.go                      # entrypoint: config, store, router, middleware, graceful shutdown
├── internal/config/             # environment configuration + tests
├── models/                      # task domain types, validation, transitions, stats + tests
├── store/                       # Store interface, SQLite implementation, embedded migrations + tests
├── handlers/                    # HTTP handlers, request/response helpers, middleware + tests
├── docs/                        # API reference, OpenAPI spec, architecture notes
├── web/                         # React + TypeScript client
│   ├── src/components/          # layout, task components, shadcn-style UI primitives
│   ├── src/pages/               # Dashboard, Tasks (list + board), Settings, Not Found
│   ├── src/hooks/, src/lib/     # queries, mutations, typed API client, formatting
│   ├── src/providers/           # theme + default view preferences
│   ├── e2e/                     # Playwright smoke tests
│   └── Dockerfile, nginx.conf   # production web image + SPA/API proxy
├── Dockerfile                   # production API image
├── docker-compose.yml           # API + web + persistent volume
└── .github/workflows/ci.yml     # CI quality gates
```

## Security and limitations

- **No authentication or multi-user support.** TaskFlow is intended for local use or a trusted network. It does not provide accounts, roles, or per-user task isolation. If exposed beyond your machine, place it behind an authenticating reverse proxy or VPN.
- Baseline hardening includes JSON body size limits, strict decoding, input validation, security headers, bounded server timeouts, and no secrets in source.
- **SQLite** fits this single-user, single-instance workload. It is not designed for horizontally scaled replicas; migrating to PostgreSQL would mean implementing the `store.Store` interface with a new driver and migration set.
- **CORS** is disabled by default and only responds for the exact `CORS_ALLOWED_ORIGIN` when configured.
- **Due dates** are calendar dates (`YYYY-MM-DD`). Overdue/due-soon statistics compare them against the current UTC date on the server, while per-row badges in the web client compare against the browser's local date. There is no timezone-aware scheduling.

## License

This project was created for educational and demonstration purposes.
