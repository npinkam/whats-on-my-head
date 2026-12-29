# SkyRadar: What's on My Head?

A globe that shows more than 15,000 active satellites, with the ones over your head as its hair. Pick a place, comb the hair by what the satellites do, speed up time, or stand on the ground and look up.

Orbit data comes from [CelesTrak](https://celestrak.org). The browser calculates every position with [satellite.js](https://github.com/shashwatak/satellite-js) and draws them with [three.js](https://threejs.org).

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3.12+, FastAPI, Skyfield, SQLAlchemy 2.0, asyncpg |
| State | Redis (distributed lock + TLE cache + rate limiter) |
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
FastAPI sync task, guarded by a Redis lock
    │
    ▼
PostgreSQL
    │  GET /api/satellites, once per visit
    ▼
Browser
    ├── Web Worker: SGP4 for the full catalog each second
    └── three.js: globe, hair, and the view from the ground
```

## Project Structure

See [AGENTS.md](./AGENTS.md#architecture) for the layout of the backend and the frontend.

## Quick Start

### Prerequisites

- Python 3.12+
- Node.js 20+
- Docker (for Postgres + Redis)
- `uv` (package manager: `curl -LsSf https://astral.sh/uv/install.sh | sh`)

### Setup

```bash
# 1. Clone and enter the repo
git clone <repo-url> && cd whats-on-my-head

# 2. Start infrastructure (Postgres + Redis)
make infra

# 3. Backend setup (separate terminal)
cd backend
uv sync
cp .env.example .env
make migrate
make backend          # starts on http://localhost:8000

# 4. Frontend setup (separate terminal)
cd frontend
pnpm install
make frontend         # starts on http://localhost:3000
```

Open `http://localhost:3000` and pick a place. The first start takes a few minutes, because the backend downloads its data.

## Makefile Commands

```bash
# Infrastructure
make infra                    # Start PostgreSQL and Redis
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
| `GET /api/satellites` | Name, catalog number, and orbit data of every satellite. The page uses this endpoint. |
| `GET /api/satellites/search?q={query}` | Search satellites by name (case-insensitive) |
| `GET /api/satellites/{name}/trajectory` | Positions along the orbit of one satellite |
| `WS /ws/{client_id}` | Positions of the satellites over a location, every few seconds |

### WebSocket Protocol

**Client → Server:**
```json
{"latitude": 40.7128, "longitude": -74.0060}
```

**Server → Client:**
```json
{
  "timestamp": "2026-12-29T15:00:00+00:00",
  "observer": {"latitude": 51.4, "longitude": -120.2},
  "satellites": [
    {"name": "ISS (ZARYA)", "latitude": 51.4, "longitude": -120.2, "altitude_deg": 45.2, "azimuth_deg": 180.5, "range_km": 580.0, "is_visible": true}
  ]
}
```

## TLE Sync

The **full active catalog** (~15,000 satellites) is fetched from CelesTrak as a single bulk query on a 12-hour cycle. The raw response is saved to a local artifact file for fallback if CelesTrak is unreachable.

## Development

See [AGENTS.md](./AGENTS.md) for detailed commands, conventions, and verification steps.

### Verification Order

```
ruff check . → ruff format --check . → ty check src/ → pytest
```

### Environment Variables

Copy `.env.example` to `.env` and configure:

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql+asyncpg://postgres:postgres@localhost:5432/sky_radar` | Postgres DSN |
| `REDIS_URL` | `redis://localhost:6379` | Redis DSN |
| `CORS_ORIGINS` | `["http://localhost:3000"]` | Allowed CORS origins |
| `LOG_LEVEL` | `INFO` | Log level |
| `CELES_TRAK_BASE_URL` | `https://celestrak.org` | CelesTrak API base URL |
