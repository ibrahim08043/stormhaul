# STORMHAUL

**Weather-aware truck routing intelligence.** STORMHAUL fetches real driving alternatives, samples forecast conditions at each checkpoint's estimated arrival time, applies load-adjusted wind rules, and ranks the alternatives under a safety-first lexicographic policy. The interface is a dark, map-centric dispatch command center.

> STORMHAUL identifies the least-risk option among the routes a provider actually returns. It does **not** certify a route as safe, predict road closures, or replace a dispatcher's judgement. Missing provider data is shown as `UNKNOWN`; it is never replaced with fabricated weather or routes.

---

## Capabilities

- **Real alternative routing** through OpenRouteService's HGV profile when `ORS_API_KEY` is configured, with an explicitly labelled public OSRM development fallback. Duplicate or near-identical geometries are removed. STORMHAUL never clones a route to manufacture a third option.
- **Checkpoint sampling** every 10, 25, or 50 miles, including both endpoints. Each checkpoint receives a proportional ETA and a represented mileage segment.
- **Forecast matching at ETA** using keyless Open-Meteo hourly data. Weather is matched within 30 minutes of each checkpoint ETA and shown in mph and inches/hour.
- **Exact load-adjusted risk rules** for wind, rain, and snow, including heavy-load NO TRAVEL escalations. See [docs/RISK_ENGINE.md](docs/RISK_ENGINE.md).
- **Deterministic route ranking:** fewest SEVERE miles, then fewest HIGH miles, then lowest mileage-weighted average risk, then duration. NO TRAVEL exposure is surfaced prominently and is never described as safe.
- **Map command center** with route alternatives, checkpoint risk markers, corridor weather cells, route/checkpoint selection, hover detail, and a layer manager.
- **0–48 hour corridor preview** with an animated time scrubber. This preview is deliberately distinguished from the saved per-ETA safety assessment.
- **Persisted analyses** (UUID records), a dashboard built only from stored analysis data, paged history, checkpoint tables, charts, and a comparison matrix.
- **Responsive UI** with desktop rail navigation, mobile bottom navigation, and explicit loading, empty, error, and degraded-provider states.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 7, Tailwind CSS, Framer Motion, React Router, TanStack Query, Zustand, MapLibre GL, Recharts, Lucide, React Hook Form, Zod |
| Backend | Python 3.12, Django 5.2, Django REST Framework, requests, WhiteNoise, Gunicorn |
| Persistence | SQLite for local development; PostgreSQL through `DATABASE_URL` for deployment. Route geometry is validated GeoJSON stored in JSON columns, so PostGIS is not required. |
| Cache | Local-memory cache by default; optional Redis through `REDIS_URL`. |
| Providers | OpenRouteService or OSRM (routing), OpenStreetMap Nominatim (geocoding), Open-Meteo (hourly forecast). |

## Repository layout

```text
stormhaul/
├── backend/
│   ├── apps/
│   │   ├── risk_engine/       # Pure threshold classification and load rules
│   │   ├── routing/           # Geocoding/health HTTP endpoints
│   │   ├── trips/             # Persistence models, serializers, analysis endpoints
│   │   └── weather/           # Corridor forecast snapshot endpoint
│   ├── config/                # Django settings, URLs, uniform error handler
│   ├── services/              # Routing, weather, checkpoints, risk aggregation, ranking, orchestration
│   ├── tests/                 # 67 domain and API integration tests
│   ├── Dockerfile
│   ├── manage.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/        # Layout, analysis panels, MapLibre map, UI primitives
│   │   ├── features/planner/  # Geocoding autocomplete and validated planner
│   │   ├── hooks/             # Query and debounce hooks
│   │   ├── lib/               # API client, risk metadata, formatting, map style
│   │   ├── pages/             # Dashboard, planner, analysis, history, system, 404
│   │   ├── store/             # Persisted map-layer state
│   │   └── types/             # API response contracts
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   └── vite.config.ts
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API_DOCUMENTATION.md
│   └── RISK_ENGINE.md
├── docker-compose.yml
├── .env.example
└── README.md
```

## Local development

### Prerequisites

- Python **3.12+**
- Node.js **20+** and npm
- No paid provider key is required for a local development run. Without OpenRouteService, STORMHAUL uses the public OSRM demo server and clearly marks the analysis as a fallback. That server has no uptime SLA and is not suitable for production dispatch.
- Optional: an ORS API key, PostgreSQL, Redis.

### 1. Configure the environment

From the repository root:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and at minimum:

- Replace `DJANGO_SECRET_KEY`.
- Set `NOMINATIM_USER_AGENT` to include a real contact address before shared use.
- Optionally add `ORS_API_KEY` (recommended).
- Leave `DATABASE_URL` unset for SQLite, or point it at PostgreSQL.

Both Django and Vite read the root `.env`; do not create a second copy in `frontend/`.

### 2. Backend

Windows PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

macOS / Linux:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

Service info: <http://127.0.0.1:8000/>  
Health: <http://127.0.0.1:8000/api/v1/health/>

### 3. Frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to `http://127.0.0.1:8000` using `VITE_DEV_API_PROXY`.

### OpenRouteService setup (recommended)

1. Create an account at <https://openrouteservice.org/dev/#/signup>.
2. Create an API key for the directions service.
3. Put it in `.env` as `ORS_API_KEY=...`.
4. Keep `ROUTING_PROVIDER=auto`. To make ORS mandatory, set `ALLOW_OSRM_FALLBACK=false`; `ROUTING_PROVIDER=ors` alone still permits a runtime fallback when that flag is true.

STORMHAUL requests the `driving-hgv` profile with up to three genuine alternatives. ORS quotas, profile availability, and road-data coverage still apply. If ORS fails and `ALLOW_OSRM_FALLBACK=true`, the saved analysis records that the fallback provider was used and includes a warning in the API response.

### PostgreSQL

Use any PostgreSQL 14+ instance and set:

```dotenv
DATABASE_URL=postgresql://stormhaul:stormhaul@127.0.0.1:5432/stormhaul
```

Then run `python manage.py migrate`. No PostGIS extension is required.

### Redis (optional)

Leave `REDIS_URL` empty for the in-process cache. To use Redis locally:

```powershell
docker run --rm -p 6379:6379 redis:7-alpine
```

and set `REDIS_URL=redis://127.0.0.1:6379/1`.

## Docker Compose

Compose starts PostgreSQL, Redis, the Gunicorn API, and an nginx-served frontend.

```powershell
Copy-Item .env.example .env
# Edit DJANGO_SECRET_KEY, POSTGRES_PASSWORD, NOMINATIM_USER_AGENT, and optionally ORS_API_KEY.
docker compose up --build
```

- Frontend: <http://localhost:8080>
- API service info: <http://localhost:8000/>
- Health: <http://localhost:8000/api/v1/health/>

The backend container runs migrations and `collectstatic` on startup. PostgreSQL data is retained in the `postgres_data` volume. `docker compose down` keeps data; `docker compose down -v` deletes it.

For a production-like Compose run, set `DJANGO_DEBUG=false`, use a strong `DJANGO_SECRET_KEY` and database password, restrict `DJANGO_ALLOWED_HOSTS`, and configure TLS at an upstream proxy. `SECURE_SSL_REDIRECT` defaults to `false` so a plain-HTTP local stack still works.

## Environment variables

The complete annotated template is [`.env.example`](.env.example). The important groups are:

| Variable | Purpose | Default / requirement |
| --- | --- | --- |
| `DJANGO_SECRET_KEY` | Django signing secret | Must be replaced outside local development |
| `DJANGO_DEBUG` | Debug mode and production hardening switch | `true` locally; set `false` for deployment |
| `DATABASE_URL` | Database connection | Unset → `backend/db.sqlite3`; Compose injects PostgreSQL |
| `REDIS_URL` | Shared cache | Empty → local-memory cache |
| `ORS_API_KEY` | OpenRouteService key | Recommended; absent → public OSRM fallback if enabled |
| `ROUTING_PROVIDER` | `auto`, `ors`, or `osrm` | `auto` |
| `ALLOW_OSRM_FALLBACK` | Permit the public OSRM demo server | `true` for development |
| `NOMINATIM_USER_AGENT` | Polite identification for geocoding | Set a real contact before shared use |
| `VITE_API_BASE_URL` | Browser API base | `/api/v1` (same-origin/proxy) |
| `VITE_DEV_API_PROXY` | Vite dev-server proxy target | `http://127.0.0.1:8000` |
| `VITE_MAP_STYLE_URL` | Optional MapLibre style JSON URL | Empty → built-in CARTO dark raster style |
| `POSTGRES_*` | Compose database credentials | Development defaults in template; change for deployment |

`VITE_*` values are compiled into the browser bundle. Never place a secret in a `VITE_*` variable.

When the frontend is hosted on a different origin from the API, set `VITE_API_BASE_URL` to the full API URL and add the frontend origin to `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`.

## Tests and quality checks

Backend (67 tests; providers mocked, risk boundaries and API behavior covered):

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test tests
```

Frontend (19 tests plus type, lint, and production build checks):

```powershell
cd frontend
npm test
npm run typecheck
npm run lint
npm run build
```

The final production build code-splits pages and isolates MapLibre into a lazy 1.05 MB chunk. The initial application chunk is approximately 250 kB minified. MapLibre's vendor size is why the build prints a chunk-size warning.

## API summary

All endpoints are under `/api/v1`. There is no authentication layer in this version. The API is read/write only for analyses; no user accounts are stored.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health/` | Configuration-aware health and provider mode |
| `GET` | `/geocode/?q=...&limit=...` | Nominatim search with cache and rate limiting |
| `POST` | `/routes/analyze/` | Route, score, rank, and persist an analysis |
| `GET` | `/routes/` | Paged analysis history |
| `GET` | `/routes/{id}/` | Full analysis, routes, checkpoints, recommendation |
| `GET` | `/routes/{id}/checkpoints/?route_id=...` | Checkpoints, optionally one route |
| `GET` | `/routes/{id}/weather/?hour=0..48&route_id=...` | Corridor time-slice preview |
| `GET` | `/dashboard/` | Aggregates and alerts from persisted analyses |

Complete request/response contracts and error codes: [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md).

## How an analysis is produced

1. Validate endpoints, departure, load, and checkpoint interval.
2. Request real alternative routes from ORS HGV or OSRM; deduplicate near-identical geometries.
3. Generate checkpoints and proportional ETAs along each route.
4. Batch-request hourly Open-Meteo forecasts for all checkpoint coordinates.
5. Match each checkpoint ETA to the nearest forecast hour, within 30 minutes.
6. Classify wind, rain, and snow; apply load rules; keep missing values `UNKNOWN`.
7. Aggregate risk by represented mileage and rank routes lexicographically.
8. Persist the analysis, routes, checkpoints, and recommendation in one transaction.
9. Return the saved record. If **no** checkpoint anywhere has a matching forecast, the analysis fails with `422` and is not saved.

Detailed flow and design decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Risk and ranking

The exact classification boundaries, load uplifts, mileage aggregation, `UNKNOWN` semantics, and lexicographic ranking policy are documented in [docs/RISK_ENGINE.md](docs/RISK_ENGINE.md). Every threshold boundary is covered by backend tests.

In short:

- Missing forecasts are `UNKNOWN`, never `LOW`.
- Load rules never downgrade weather risk.
- NO TRAVEL exposure produces an explicit warning, even when the top-ranked route includes it.
- Duration is the last safety-relevant tie-breaker, never a reason to prefer a more hazardous route.

## Honest limitations

- **Not a safety certification.** Forecasts are model output, not observations. STORMHAUL does not know about closures, chain controls, flooding, bridge restrictions, traffic, construction, hours-of-service, or driver experience.
- **ETA interpolation is proportional.** Checkpoint ETAs distribute the provider's total duration evenly by route distance. Segment-specific travel times and live traffic are not used.
- **Forecast horizon is finite.** Open-Meteo currently supplies up to 16 days in this configuration. No forecast, no assessment; the analysis fails if no checkpoint can be matched at all.
- **Weather maps are visual samples, not a high-resolution model.** Corridor cells are sampled roughly every 20 miles across three lateral lanes and interpolated for display. The map's 0–48 h scrubber is a separate time-slice preview; the saved ranking uses each checkpoint's own ETA.
- **Real alternatives only.** The public OSRM server often returns only one or two genuinely distinct routes. STORMHAUL reports that count and warns rather than cloning routes.
- **Provider availability is external.** The OSRM demo server has no SLA. Nominatim has a public usage policy and is rate-limited to roughly one request per second per process (cached). Open-Meteo has usage limits and a finite forecast horizon. ORS quotas and HGV coverage vary by account and region.
- **No authentication, tenancy, or authorization.** Do not expose an unrestricted instance to the public internet. Per-IP throttles are the only request control.
- **Synchronous analysis.** Work runs inside the request; long routes with many checkpoints and provider latency can take tens of seconds. Celery/background jobs are not implemented.
- **No browser E2E suite.** Automated coverage is backend domain/API tests plus frontend unit tests, type checking, linting, and a production build. Provider calls are mocked in tests; live behavior depends on external services.
- **Live ORS behavior was not exercised in this development environment** because no key was configured. The ORS request/response path is covered by tests, but not against the live service.

## Data attribution

- Route and place data: © OpenStreetMap contributors, available under the Open Database License (ODbL).
- Geocoding: OpenStreetMap Nominatim.
- Weather: Open-Meteo.
- Basemap: © CARTO, © OpenStreetMap contributors.
- OpenRouteService terms and quotas apply when used.

No production dataset is bundled. The database starts empty by design; dashboard and history pages show real empty states until an analysis succeeds.
