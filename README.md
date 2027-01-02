# SkyRadar: What's on My Head?

A globe that shows more than 15,000 active satellites, with the ones over your head as its hair. Pick a place, comb the hair by what the satellites do, speed up time, or stand on the ground and look up.

**[Open the live demo](https://npinkam.github.io/whats-on-my-head/)**

[![Earth with a face, and the 250 satellites over Tokyo drawn as its yellow hair](./.github/globe.png)](https://npinkam.github.io/whats-on-my-head/)

Orbit data comes from [CelesTrak](https://celestrak.org). City names come from [GeoNames](https://www.geonames.org), through the [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api) search. The browser calculates every position with [satellite.js](https://github.com/shashwatak/satellite-js) and draws them with [three.js](https://threejs.org).

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3.12+, FastAPI, SQLAlchemy 2.0, asyncpg |
| Database | PostgreSQL 16 |
| Frontend | Nuxt 3, Vue 3.5+, three.js, satellite.js, Tailwind CSS |
| Tooling | uv, Ruff, ty, pnpm, ESLint, Vitest |

## AI Stack

This project was built with AI-assisted development tools:

| Tool | Purpose |
|------|---------|
| [OpenCode](https://opencode.ai) | AI coding agent in the terminal |
| [OpenRouter](https://openrouter.ai) | Unified API for multiple LLM providers |
| DeepSeek V4 Flash | Primary model for code generation |
| Qwen | Secondary model for reasoning and planning |

## Architecture

```text
CelesTrak (every 12 hours)
    │
    ▼
FastAPI sync loop
    │
    ▼
PostgreSQL
    │  GET /api/satellites, once per visit
    ▼
Browser
    ├── Web Worker: SGP4 for the full catalog each second
    └── three.js: globe, hair, and the view from the ground
```

### Live demo

The demo is the same page on GitHub Pages. It has no API or database. Once a day, [a workflow](./.github/workflows/deploy-demo.yml) downloads the catalog with the backend's CelesTrak client and publishes it as a file next to the page.

The demo counts visits with [GoatCounter](https://www.goatcounter.com), without cookies. The local page and the Docker stacks don't. If you publish a copy, remove `GOATCOUNTER_URL` from the workflow or set it to your own account.

To run the full stack with FastAPI and PostgreSQL, run `make full-stack` and open `http://localhost:3000`.

## Project Structure

See [AGENTS.md](./AGENTS.md#architecture) for the layout of the backend and the frontend.

## Quick Start

### Prerequisites

- Python 3.12+
- Node.js 20+
- Docker, which runs Postgres
- `uv` (package manager: `curl -LsSf https://astral.sh/uv/install.sh | sh`)

### Setup

```bash
# 1. Clone and enter the repo
git clone <repo-url> && cd whats-on-my-head

# 2. Start infrastructure (Postgres)
make infra

# 3. Set up and start the backend
cp .env.example backend/.env
(cd backend && uv sync)
make migrate
make backend          # starts on http://localhost:8000

# 4. Set up and start the frontend, in a second terminal
(cd frontend && pnpm install)
make frontend         # starts on http://localhost:3000
```

Open `http://localhost:3000` and pick a place. On the first start, the page waits until the backend has the catalog.

## Makefile Commands

```bash
# Infrastructure
make infra                    # Start PostgreSQL
make infra-down               # Stop infrastructure

# Development
make backend                  # Start backend dev server (:8000)
make frontend                 # Start frontend dev server (:3000)
make dev                      # Start dev stack: infra + backend + frontend
make dev-stop                 # Stop all dev services

# Testing
make test                     # Run all tests (backend + frontend)
make test-backend             # Run backend tests only
make test-frontend            # Run frontend tests only

# Linting
make lint                     # Run all linters
make lint-backend             # Run backend linter (Ruff)
make lint-frontend            # Run frontend linter (ESLint)

# Type Checking
make typecheck                # Run all type checkers

# Formatting
make format                   # Format all code

# Database
make migrate                  # Apply database migrations
make migrate-create MSG="desc"  # Create new migration
make migrate-down              # Rollback last migration
make schema-check              # Verify models are in sync with migrations

# Docker
make full-stack               # Start full stack via Docker (--build)
make full-stack-down          # Stop full stack

# Utility
make clean                    # Clean build artifacts and caches
```

### Docker Stacks

```bash
# Infrastructure only (recommended for local dev)
docker compose -f docker/docker-compose.infra.yml up -d

# Full stack (everything)
docker compose -f docker/docker-compose.full.yml up -d --build

# Individual services
docker compose -f docker/docker-compose.backend.yml up -d
docker compose -f docker/docker-compose.frontend.yml up -d
```

## APIs

| Endpoint | Description |
|----------|-------------|
| `GET /health` | Health check |
| `GET /ready` | Readiness check |
| `GET /api/satellites` | Name, catalog number, and orbit data of every satellite. |

## TLE Sync

The **full active catalog** (~15,000 satellites) is fetched from CelesTrak as a single bulk query on a 12-hour cycle. The raw response is saved to a local artifact file for fallback if CelesTrak is unreachable.

## Development

See [AGENTS.md](./AGENTS.md) for detailed commands, conventions, and verification steps.

### Verification Order

```
ruff check . → ruff format --check . → ty check src/ → pytest
```

### Environment Variables

The backend reads `backend/.env`. Copy `.env.example` there and change the values that you need:

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql+asyncpg://postgres:postgres@localhost:5432/sky_radar` | Postgres DSN |
| `CORS_ORIGINS` | `["http://localhost:3000"]` | Allowed CORS origins |
| `LOG_LEVEL` | `INFO` | Log level |
| `TLE_SYNC_INTERVAL_HOURS` | `12` | Age at which the backend downloads the catalog again. It checks once an hour. |
| `CELES_TRAK_BASE_URL` | `https://celestrak.org` | CelesTrak API base URL |
