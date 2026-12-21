# Architecture & Design Notes

## Goals

TaskFlow started as a small Go tutorial API with in-memory storage. This iteration turns it into a complete, production-minded single-user task manager while keeping existing API behavior intact:

- Keep the standard-library `net/http` stack instead of introducing a framework.
- Preserve `GET/POST/PUT/DELETE /api/v1/tasks`, `GET /health`, legacy `completed` payloads, array list responses, and plain-text health output.
- Add durable persistence, richer task fields, validation, search/filter/sort/pagination, stats, and a polished web client.
- Document the actual deployment model honestly rather than bolting on a fake authentication system.

## Backend layers

```text
main.go                 configuration, SQLite store, router, middleware, timeouts, graceful shutdown
internal/config         environment parsing and validation
handlers/               HTTP decoding, status codes, error envelopes, middleware, route registration
models/                 Task domain type, validation, status transitions, stats structures
store/                  Store interface, SQLite implementation, embedded migrations
```

- **`handler` depends on `store.Store`, not SQLite.** Handler tests run against a real temp SQLite database, and a different driver could be swapped in by implementing the interface.
- **`models` owns business rules** that are independent of HTTP or SQL: trimming/length limits, date parsing, allowed status transitions, and `completed` derivation.
- **Handlers own HTTP concerns:** decoding with size limits and unknown-field rejection, query parameter parsing, status codes, JSON error shape, and logging.
- **Timestamps** are generated in handlers with an injectable `now` function (used in tests) and stored as RFC 3339 UTC strings.

### Status transitions

`todo → in_progress | done`, `in_progress → todo | done`, `done → todo`; same-status updates are no-ops. Invalid changes return `409` with `code: "invalid_transition"` and `details.from`/`details.to`. The web form only offers allowed target statuses, and the board/list quick actions only expose valid transitions.

### Legacy `completed` compatibility

`completed` is kept as a derived response field (`status === "done"`). On input:

- When only `completed` is supplied, `true` means `done` and `false` means `todo` (create/replace) or reopens a `done` task (PATCH).
- When both `status` and `completed` are supplied they must agree, preventing contradictory state.

### Consistent errors

`{"error":"...","code":"...","details":{...}}` stays backward compatible with the original `{"error":"..."}` shape while giving clients machine-readable codes. Validation failures return per-field messages in `details`.

### Middleware and operations

- Request logging emits structured JSON via `log/slog` with request ID, method, path, status, response bytes, and duration.
- Panic recovery logs the stack and returns a JSON `500`.
- Security headers (`nosniff`, `DENY` framing, `no-referrer`) are applied globally.
- Optional exact-origin CORS is off unless `CORS_ALLOWED_ORIGIN` is configured.
- Graceful shutdown listens for `SIGINT`/`SIGTERM` and drains in-flight requests for up to 10 seconds.

## Persistence choice: SQLite

**Decision:** SQLite via `modernc.org/sqlite` (pure Go, no CGO toolchain needed), one database file, embedded SQL migrations.

**Why:** TaskFlow is a single-user/local or small self-hosted tool. SQLite gives durable storage, transactional writes, indexes, and zero external services while keeping Docker images simple and backups trivial. The single connection pool (`SetMaxOpenConns(1)`) plus WAL mode, a 5s busy timeout, and foreign keys matches this write-light workload and avoids lock contention.

**Trade-offs:** SQLite is not a fit for horizontally scaled API replicas or high write concurrency. If those become requirements, implement `store.Store` with PostgreSQL and a parallel migration set; handlers and models would not need to change.

Migrations live in `store/migrations/*.sql`, are embedded into the binary, tracked in `schema_migrations`, and applied in sorted order inside a transaction. Initialisation requires no manual step: the store creates missing parent directories, runs migrations, and seeds nothing.

## Frontend architecture

- **React 19 + TypeScript + Vite** with React Router routes for Dashboard (`/`), Tasks (`/tasks`), Settings (`/settings`), and a not-found fallback.
- **Tailwind CSS + shadcn/ui-style primitives** built on Radix Dialog, AlertDialog, Select, DropdownMenu, Slot, and Toast, plus Lucide icons and Inter variable font. Shared variants use `class-variance-authority` and `tailwind-merge`.
- **TanStack Query** owns server state and cache invalidation (`["tasks"]`, `["stats"]`, `["task", id]`). Mutations invalidate the affected queries and surface success/error toasts.
- **Typed API client (`src/lib/api.ts`)** centralises base URL configuration, JSON headers, timeouts/abort handling, error normalization (`ApiError` with `status`, `code`, `details`), and pagination helpers. List views fetch one page; the board view fetches all pages in batches of 100.
- **Real backend data only:** no mock data is bundled. Loading skeletons, empty states (no tasks vs. no matches), error alerts with retry buttons, and disabled pending states are implemented throughout.
- **Preferences (`src/providers/preferences.tsx`)** persist theme (`light | dark | system`) and the default task view (`list | board`) in `localStorage`. The theme is applied before React mounts to avoid a flash, and responds to system colour-scheme changes while in `system` mode.
- **URL state:** opening a task detail uses `?task=<id>`, so detail links from the dashboard are shareable and survive refresh.
- **Accessibility:** semantic landmarks, skip link, labelled form controls with `aria-invalid` and error associations, focus-visible rings, `aria-pressed` view/theme toggles, keyboard-operable Radix dialogs/menus, live regions for toasts, and reduced-motion support.

### Integration and routing

- **Development:** Vite proxies `/api` and `/health` to the Go API (`VITE_API_PROXY_TARGET`, default `http://127.0.0.1:8080`). No CORS is required.
- **Production (Docker):** Nginx serves the built SPA with `try_files ... /index.html` fallback for client-side routes and proxies `/api/` and `/health` to `http://api:8080`. No CORS is required.
- **Split hosting:** build with `VITE_API_BASE_URL` pointing at the API origin and set `CORS_ALLOWED_ORIGIN` on the API to that exact web origin.

## Authentication and security posture

There is no account system, login, or per-user isolation. Adding fake auth would provide false security; instead the limitation is documented in the README, API reference, and Settings screen. The app is designed for local or trusted-network use, optionally behind an authenticating reverse proxy. The API validates all inputs, limits body size, rejects unknown JSON fields, sets baseline security headers, and returns generic `500` messages while logging technical details server-side.

## Testing strategy

| Layer | Tooling | Coverage |
| --- | --- | --- |
| Models | `go test` | Title/description/status/priority/date validation, transitions, `completed` sync. |
| Store | `go test` + real SQLite | CRUD, not-found paths, search with escaped `%`, filters, sorting, pagination, stats, reopen persistence, concurrent creates. |
| Handlers/API | `go test` + `httptest` | Health, legacy + extended create, validation/error codes, list compatibility + pagination, PUT/PATCH/DELETE lifecycle, transitions, stats, method/route errors. |
| Middleware | `go test` | Security headers, request IDs/logging, panic recovery, CORS allow-list. |
| Config | `go test` | Defaults, overrides, invalid ports. |
| Frontend units | Vitest + Testing Library | API client serialization/errors/pagination, formatting helpers, task row/board card actions, form validation/server errors/edit/transitions, Tasks page loading/empty/error retry/search/board grouping. |
| End-to-end | Playwright | Full task lifecycle (create → search → filter → detail → transition → edit → board → complete → delete), theme/default-view persistence, mobile navigation and overflow checks. |

CI runs backend format/vet/tests/build, frontend lint/typecheck/tests/build, Playwright E2E against a real Go + SQLite backend, and Docker image builds.
