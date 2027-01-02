# AGENTS.md

## Commands

```bash
# Quick commands (from project root)
make infra             # Start PostgreSQL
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
uv run pytest tests/test_api.py::test_health_endpoint  # Single test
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
- **Pipeline**: CelesTrak → sync loop in the backend → Postgres upsert → `GET /api/satellites` → Web Worker in the browser → three.js scene.
- **Orbital math**: The browser calculates every position. The page loads the orbit data (TLEs) once, and `workers/propagate.ts` runs SGP4 (`satellite.js`) for the full catalog each second. Shaders move the satellites between two results.
- **Coordinates**: Positions are Earth-fixed kilometres. The scene uses globe radii, with `(x, y, z)` stored as `(x, z, -y)`. `toScene` in `SkyScene.ts` converts them.
- **Overhead**: A satellite counts as "above" a place at 30 degrees of elevation or higher. `utils/survey.ts` applies this rule.
- **Sync**: `TLESyncService.run` checks each hour and downloads the catalog when the stored data is older than `TLE_SYNC_INTERVAL_HOURS`. Nothing guards against two backend processes that download at the same time, so run one process.
- **Demo**: `deploy-demo.yml` publishes the page to GitHub Pages with the catalog as a file. It runs once a day and on each push to `main`, and it uses no database. `NUXT_PUBLIC_CATALOG_URL` sets the address that the page loads the catalog from, and the default is the backend's API. `GOATCOUNTER_URL` adds the visitor counter at build time, and only this workflow sets it.
- **DB**: SQLAlchemy 2.0 async models in `models.py`. Migrations via Alembic in `migrations/`.

### Backend package structure

```text
backend/src/sky_radar/
├── main.py              # App factory and lifespan
├── export.py            # Writes the catalog to a JSON file for the demo
├── config.py            # Pydantic BaseSettings
├── logging.py           # Loguru configuration
├── models.py            # SQLAlchemy ORM models
├── api/                 # HTTP routes
│   ├── dependencies.py  # FastAPI Depends functions
│   ├── exceptions.py    # TLEFetchError
│   ├── health.py        # GET /health, GET /ready
│   └── satellites.py    # GET /api/satellites
├── schemas/             # Pydantic models
├── repositories/        # Data access layer (class-based)
└── services/            # celestrak (HTTP client), tle_sync (sync loop)
```

### Frontend structure

```text
frontend/
├── app.vue              # The page: text, controls, and state
├── app/                 # spa-loading-template.html: the loading screen, shown before and after the app starts
├── components/          # SkyCanvas (hosts the scene), LoadingScreen, SearchBox, TimeControl
├── composables/         # useCatalog (load and worker), useSkyClock (time travel)
├── scene/               # SkyScene (three.js), shaders, skyline
├── utils/               # orbit (math), catalog (names and groups), survey, places, cities, skyColor
├── workers/             # propagate (SGP4 for the full catalog)
├── assets/              # main.css, and land.png (land mask for the globe and the skyline)
└── tests/               # Vitest
```

## Conventions

- Python package layout: `src/sky_radar/` (src-layout).
- All DB access is async via `asyncpg`. Never use synchronous drivers.
- Pydantic v2 for config (`pydantic-settings`) and for the models in `schemas/`.
- Ruff for both linting and formatting. No Black or isort.
- Loguru for logging. No stdlib `logging`.
- `SkyScene` owns everything drawn on the canvas, the satellite labels, and the position of Earth's face. Vue owns the text and the controls.
- The page is as tall as the window, and it scrolls when the text and the controls don't fit. The lists on the left show only the rows that fit.
- `utils/` has no three.js and no DOM code, so Vitest can test it directly.

## Environment

- Required service: PostgreSQL. `make infra` starts it.
- The frontend needs pnpm 10 or later.
- The first backend start downloads the CelesTrak catalog. The page says that it's waiting for orbits until the catalog is in the database.
- City search calls the Open-Meteo geocoding API from the browser. Big cities in `utils/cities.ts` show before it answers. The rest of the page needs only the backend.
- If the integration tests fail with `container did not become running`, set `TESTCONTAINERS_RYUK_DISABLED=true`.

Docker stacks in `docker/`:

- `docker-compose.infra.yml`: Postgres (recommended for local dev)
- `docker-compose.backend.yml`: Backend service. Pass it together with the infra file, which defines Postgres.
- `docker-compose.frontend.yml`: Frontend service
- `docker-compose.full.yml`: All services

## Verification order

Run `make test` before you call any implementation done. For a change to the page, also run `make lint` and `make typecheck`, and look at the globe and ground views in a browser at desktop and phone size.
