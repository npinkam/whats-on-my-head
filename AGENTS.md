# AGENTS.md

## Commands

```bash
# Quick commands (from project root)
make infra             # Start PostgreSQL and Redis
make backend           # Start backend dev server
make frontend          # Start frontend dev server
make test              # Run all tests (gate — run before calling done)
make lint              # Run all linters
make typecheck         # Run all type checkers
make format            # Format code
make migrate           # Apply database migrations
make migrate-create MSG="description"  # Create new migration
make migrate-down      # Rollback last migration
make schema-check      # Verify models are in sync with migrations
make help              # Show all available commands

# Backend (from backend/)
uv sync                          # Install deps
uv run ruff check .              # Lint
uv run ruff format .             # Format
uv run ty check src/             # Typecheck
uv run pytest                    # All tests
uv run pytest tests/test_tracker.py::test_observer_position  # Single test
uv run alembic upgrade head      # Apply migrations
uv run alembic revision --autogenerate -m "description"  # New migration
uv run uvicorn sky_radar.main:app --reload  # Dev server

# Frontend (from frontend/)
pnpm install                     # Install deps
pnpm dev                         # Dev server
pnpm build                       # Production build
pnpm lint                        # ESLint
pnpm typecheck                   # Nuxt typecheck
pnpm test                        # Vitest
pnpm generate                    # Static build that the Docker image serves
```

## Architecture

- **Backend**: FastAPI app in `backend/src/sky_radar/`. Entry point: `main.py`.
- **Frontend**: Nuxt 3 app in `frontend/`, rendered only in the browser. Entry point: `app.vue`.
- **Pipeline**: CelesTrak → Redis lock → Postgres upsert → `GET /api/satellites` → Web Worker in the browser → three.js scene.
- **Orbital math**: The browser calculates every position. The page loads the orbit data (TLEs) once, and `workers/propagate.ts` runs SGP4 (`satellite.js`) for the full catalog each second. Shaders move the satellites between two results.
- **Coordinates**: Positions are Earth-fixed kilometres. The scene uses globe radii, with `(x, y, z)` stored as `(x, z, -y)`. `toScene` in `SkyScene.ts` converts them.
- **Overhead**: A satellite counts as "above" a place at 30 degrees of elevation or higher. `utils/survey.ts` applies this rule.
- **Redis**: Holds the sync lock, a TLE cache that no request reads, and the rate limit counters.
- **Not used by the page**: The WebSocket stream, `BroadcasterService`, `SatelliteTracker`, and the search and trajectory endpoints work, but the frontend doesn't call them.
- **DB**: SQLAlchemy 2.0 async models in `models.py`. Migrations via Alembic in `migrations/`.

### Backend package structure

```text
backend/src/sky_radar/
├── main.py              # App factory, lifespan, 12-hour sync loop
├── config.py            # Pydantic BaseSettings
├── logging.py           # Loguru configuration
├── models.py            # SQLAlchemy ORM models
├── api/                 # HTTP/WS routes
│   ├── dependencies.py  # FastAPI Depends functions
│   ├── exceptions.py    # Error types that main.py maps to responses
│   ├── health.py        # GET /health, GET /ready
│   ├── satellites.py    # GET /api/satellites, GET /api/satellites/search
│   ├── trajectory.py    # GET /api/satellites/{name}/trajectory
│   └── websocket.py     # WS /ws/{client_id}
├── schemas/             # Pydantic models
├── repositories/        # Data access layer (class-based)
├── services/            # celestrak, tle_sync, tracker, broadcaster
└── infrastructure/      # cache, rate_limiter, websocket_manager
```

### Frontend structure

```text
frontend/
├── app.vue              # The page: text, controls, and state
├── components/          # SkyCanvas (hosts the scene), SearchBox, TimeControl
├── composables/         # useCatalog (load and worker), useSkyClock (time travel)
├── scene/               # SkyScene (three.js), shaders, skyline
├── utils/               # orbit (math), catalog (names and groups), survey, places, skyColor
├── workers/             # propagate (SGP4 for the full catalog)
├── public/land.png      # Land mask for the globe and for the town-or-sea skyline
└── tests/               # Vitest
```

## Conventions

- Python package layout: `src/sky_radar/` (src-layout).
- All DB access is async via `asyncpg`. Never use synchronous drivers.
- Pydantic v2 for config (`pydantic-settings`) and for the models in `schemas/`.
- Ruff for both linting and formatting. No Black or isort.
- Loguru for logging. No stdlib `logging`.
- `SkyScene` owns everything drawn on the canvas, the satellite labels, and the position of Earth's face. Vue owns the text and the controls.
- `utils/` has no three.js and no DOM code, so Vitest can test it directly.

## Environment

- Required services: PostgreSQL and Redis. `make infra` starts both.
- The frontend needs pnpm 10 or later.
- The first backend start downloads `de421.bsp` (about 30 MB) and the CelesTrak catalog. The page says that it's waiting for orbits until the catalog is in the database.
- City search calls the Open-Meteo geocoding API from the browser. The rest of the page needs only the backend.
- If the integration tests fail with `container did not become running`, set `TESTCONTAINERS_RYUK_DISABLED=true`.

Docker stacks in `docker/`:

- `docker-compose.infra.yml`: Postgres and Redis (recommended for local dev)
- `docker-compose.backend.yml`: Backend service
- `docker-compose.frontend.yml`: Frontend service
- `docker-compose.full.yml`: All services

## Verification order

Run `make test` before you call any implementation done. For a change to the page, also run `make lint` and `make typecheck`, and look at the globe and ground views in a browser at desktop and phone size.
