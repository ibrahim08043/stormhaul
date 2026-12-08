# STORMHAUL Architecture

## 1. Purpose and boundaries

STORMHAUL is a single-tenant, map-centric dispatch analysis tool. Given a real origin, destination, departure time, gross load, and checkpoint interval, it:

1. retrieves genuinely distinct driving routes from an external provider;
2. places checkpoints along each route and assigns ETAs;
3. fetches hourly weather forecasts at each checkpoint coordinate;
4. classifies wind, rain, and snow exposure and applies load rules;
5. aggregates exposure by represented mileage;
6. ranks routes with a mandated lexicographic rule;
7. persists the complete result for review.

It is deliberately **not** a real-time fleet tracker, a traffic engine, a road-closure service, or a safety certification system. External data is represented as absent (`UNKNOWN`) rather than guessed.

## 2. System context

```text
┌────────────────────────────┐
│ Browser                    │
│ React + MapLibre + Recharts│
└─────────────┬──────────────┘
              │ HTTPS / JSON (same-origin in production)
┌─────────────▼──────────────┐        ┌──────────────────────────┐
│ nginx / Vite proxy          │        │ External providers        │
│ static SPA + /api proxy     │        │ • OpenRouteService (HGV)  │
└─────────────┬──────────────┘        │ • public OSRM (fallback)  │
              │                        │ • Nominatim geocoding     │
┌─────────────▼──────────────┐        │ • Open-Meteo forecast     │
│ Django + DRF API            │───────►│                          │
│ validation, orchestration,  │        └──────────────────────────┘
│ persistence, health         │
└──────┬──────────────┬───────┘
       │              │
┌──────▼──────┐  ┌────▼──────────┐
│ PostgreSQL  │  │ Redis (opt.)  │
│ or SQLite   │  │ provider cache│
└─────────────┘  └───────────────┘
```

The browser never calls a provider directly. Provider credentials (ORS) and user-agent configuration stay on the server. No API key is needed for Open-Meteo.

## 3. Analysis request lifecycle

`POST /api/v1/routes/analyze/` is synchronous:

```text
HTTP request
  │
  ▼
RouteAnalyzeInputSerializer
  │  name/lat/lon validation, null-island rejection,
  │  ≥1 mile and ≤8,500 mile separation, departure ≥ now-2 min,
  │  1..80,000 lb load, interval ∈ {10, 25, 50}
  ▼
analyze_and_persist(RouteAnalysisCommand)
  │
  ├─ routing_service.get_alternative_routes()
  │    ORS HGV or OSRM; remove near-identical geometries; max 3
  │
  ├─ checkpoint_service.generate_checkpoints() per route
  │    endpoints + every interval; proportional ETA and represented mileage
  │    reject a route exceeding MAX_ROUTE_CHECKPOINTS (700)
  │
  ├─ weather_service.sample_weather_at_times()
  │    one batched workflow for all coordinates across all routes
  │    nearest hour within ±30 min of each ETA
  │    any matched forecast required, otherwise HTTP 422 and no save
  │
  ├─ risk_engine.evaluate_weather_risk() per checkpoint
  │    wind/rain/snow classification; load uplift; UNKNOWN for missing values
  │
  ├─ risk_aggregation.aggregate_checkpoint_risks() per route
  │    mileage buckets, coverage, weighted average, highest risk
  │
  ├─ recommendation_service.recommend_routes()
  │    lexicographic ranking; statuses and safety language
  │
  └─ transaction.atomic()
       RouteAnalysis + RouteOptions + Checkpoints + recommended route FK
  ▼
RouteAnalysisDetailSerializer → 201 JSON
```

Key properties:

- **No partial persistence on failure.** Persistence begins only after routing, forecasts, assessment, and ranking all succeed. The transaction writes the analysis, routes, checkpoints, and recommended-route pointer together.
- **No wholly synthetic analysis.** If no checkpoint on any route has a matched forecast, the request fails with `422 weather_unavailable`. If a subset is missing, those checkpoints are saved as `UNKNOWN` and coverage warnings are included.
- **No route cloning.** Only provider-returned, geometrically distinct routes are scored.
- **Provider identity is persisted.** `routing_provider`, `routing_provider_label`, and `routing_fallback` indicate how the result was produced.

## 4. Backend structure

```text
config/                 Django project concerns
  settings.py           Environment, database, cache, providers, hardening
  urls.py               Root and API routing
  exceptions.py         Uniform JSON error envelope

apps/                   HTTP and persistence concerns
  routing/              Geocode + health endpoints
  weather/              Corridor forecast snapshot endpoint
  trips/                Models, serializers, analysis/history/dashboard endpoints
  risk_engine/          Pure risk constants and classification engine

services/               Application/domain services
  geocoding_service.py  Nominatim, caching, polite rate limit
  routing_service.py    ORS/OSRM clients, normalization, deduplication
  checkpoint_service.py Geometry sampling, ETA, corridor grid
  weather_service.py    Open-Meteo batching, caching, matching
  weather_map_service.py 0–48 h corridor preview
  risk_aggregation.py   Mileage-weighted route aggregation
  recommendation_service.py  Ranking and safety language
  analysis_service.py   Orchestration and atomic persistence
  errors.py             Typed provider/domain errors
```

### Layer rules

- **Views** validate transport input, call one service/domain operation, and serialize output. They do not contain risk thresholds or provider HTTP logic.
- **Models** persist already-computed values. They do not call providers.
- **Services** coordinate I/O and domain operations. They raise typed `StormhaulError` subclasses with stable HTTP status codes and codes.
- **`apps/risk_engine`** is dependency-free and deterministic, making every threshold directly testable.
- **`config/exceptions.py`** converts DRF validation errors and typed service errors into a single error envelope. Unexpected exceptions log and return `500 internal_error` without leaking internals.

## 5. Data model

```text
RouteAnalysis 1 ──── * RouteOption 1 ──── * WeatherCheckpoint
      │
      └── recommended_route ──► RouteOption (SET_NULL)
```

### `RouteAnalysis`

Persisted request identity plus outcome metadata:

- endpoints, departure, load, checkpoint interval;
- routing provider key/label/fallback flag and weather provider;
- ordered `ranking` (route UUID strings), recommendation explanation;
- `no_travel_warning`, `forecast_warning`, provider/coverage `warnings`;
- `recommended_route` foreign key;
- created timestamp and index on `-created_at`.

### `RouteOption`

One real provider alternative:

- label (`ROUTE A/B/C`), provider route id, sequence, GeoJSON `LineString` geometry;
- distance, duration, arrival time;
- mileage buckets: low, moderate, high, severe, no-travel, unknown;
- forecast coverage percent, mileage-weighted average score, highest risk;
- checkpoint counts (total, dangerous, severe, no-travel);
- recommendation status (`RECOMMENDED`, `ALTERNATIVE`, `NOT_RECOMMENDED`), reason, and `is_recommended`.

### `WeatherCheckpoint`

- sequence, coordinates, route distance, represented mileage, ETA;
- matched forecast time and availability;
- wind, rain, snow, total precipitation;
- factor risks, combined weather risk, load-adjusted risk, adjustment reason;
- missing-field list.

Weather values are nullable. A nullable field is **not** rendered or scored as zero; missing observations produce `UNKNOWN` and are excluded from weighted averages.

### Geometry and PostGIS

Route geometry is normalized to a GeoJSON `LineString` and stored in a JSON column after validation. Checkpoints store scalar latitude/longitude. This intentionally avoids a PostGIS dependency for a route-analysis workload. Spatial indexing/querying is not part of the current design.

## 6. Provider integration

### Routing selection

| Configuration | Behavior |
| --- | --- |
| `ROUTING_PROVIDER=auto`, key present | Try ORS HGV. On failure, fall back to OSRM only if allowed; analysis records the fallback warning. |
| `ROUTING_PROVIDER=auto`, no key, fallback allowed | Use public OSRM; warning states there is no SLA and it is not production dispatch. |
| `ROUTING_PROVIDER=auto`, no key, fallback disabled | Configuration error. |
| `ROUTING_PROVIDER=ors` | ORS requested. A missing key is a configuration error. Runtime ORS failure falls back to OSRM only when `ALLOW_OSRM_FALLBACK=true`; set it to `false` to enforce ORS-only. |
| `ROUTING_PROVIDER=osrm` | Use public/configured OSRM directly and record a configuration warning. |

Requests:

- ORS: `POST /v2/directions/driving-hgv/geojson` with `alternative_routes` (`target_count=3`, `weight_factor=1.4`, `share_factor=0.6`); bearer key.
- OSRM: `GET /route/v1/driving/{lon},{lat};{lon},{lat}?alternatives=3&overview=full&geometries=geojson`.

Normalization and deduplication:

- provider distance/duration units are converted to miles/minutes;
- invalid or non-finite routes are discarded;
- up to 40 evenly sampled points per geometry are compared by average great-circle separation;
- geometries with average separation below **1.0 mile** are treated as duplicates;
- at most three routes are kept and labelled A/B/C;
- if fewer than three remain, the API returns fewer and adds a warning. It never manufactures alternatives.

Timeouts are bounded by `HTTP_CONNECT_TIMEOUT_SECONDS` (8 s) and `HTTP_READ_TIMEOUT_SECONDS` (28 s).

### Checkpoints and ETAs

`generate_checkpoints` includes origin, every interval mile, and destination. Each checkpoint represents the mileage from the midpoint of the previous segment to the midpoint of the next segment; the first and last encompass the ends. This makes bucket mileage sum to total route distance without double counting.

ETAs assume **uniform speed over the provider's total duration**: `departure + duration × (checkpoint_distance / total_distance)`. This is intentional because ORS and OSRM expose different segment annotation formats. It is transparent in the API (`represented_miles`, `distance_miles`) and listed as a limitation. It does not model traffic, stops, or terrain.

If estimated checkpoints exceed `MAX_ROUTE_CHECKPOINTS`, analysis fails with `422` and suggests a larger interval.

### Weather

- Open-Meteo hourly variables: `wind_speed_10m`, `precipitation`, `rain`, `snowfall`.
- Requested units: mph and inches, timezone GMT; parser also converts km/h, m/s, knots, mm, and cm defensively.
- Coordinates are deduplicated at 4 decimal places.
- Requests are batched in groups of 20 coordinates.
- Cached per coordinate and date window; default 20 minutes.
- Forecast horizon is capped by `WEATHER_FORECAST_DAYS` (16).
- ETAs after the horizon have no forecast and remain `UNKNOWN`.
- Matching selects the nearest hour; default tolerance is 30 minutes.
- Forecast-only values are never converted into zeroes, and no interpolation between hours is used for the saved per-ETA assessment.
- If every checkpoint lacks a match, no analysis is persisted.

### Weather snapshot (map/time scrubber)

`GET /routes/{id}/weather/?hour=0..48` is a **separate view** of the corridor:

- one absolute target time = analysis departure + `hour`;
- actual Open-Meteo samples at route points roughly every 20 miles across three lateral lanes (±18 miles);
- samples are cached and batched like checkpoint weather;
- each sample is classified with the same risk engine and analysis load;
- response includes raw wind/rain/snow/precipitation, normalized visual intensities, risk, and coverage;
- response explicitly returns both `forecast` (time-slice conditions) and `eta_assessment` (saved per-checkpoint ETA result);
- unavailable times return `available: false` plus a reason; no synthetic values.

Map cells are interpolated for display, not a claim of model resolution.

### Geocoding

Nominatim search with:

- 24-hour cache keyed by normalized query and limit;
- process-wide 1.05 s minimum interval between uncached calls;
- bounded timeout;
- optional `GEOCODING_COUNTRY_CODES`;
- explicit attribution in the response.

## 7. Risk, aggregation, and ranking

The risk engine is pure and deterministic. Its full specification is in [RISK_ENGINE.md](RISK_ENGINE.md).

Summary:

1. classify each weather factor independently;
2. take the maximum factor as weather risk;
3. apply load-driven wind floors (never downgrade);
4. bucket checkpoint `represented_miles` by load-adjusted risk;
5. compute average score only over known-mile checkpoints (LOW=1 … NO_TRAVEL=5);
6. rank by severe miles → high miles → average score → duration → route id.

NO TRAVEL is not silently folded into "safe". Each analysis can carry a prominent no-travel warning; routes lacking complete coverage carry a forecast warning.

## 8. Frontend architecture

```text
main.tsx
  ErrorBoundary → QueryClientProvider → BrowserRouter
    App (lazy route modules)
      AppShell
        NavRail / MobileNav / TopStrip
        <Outlet/>
```

### Page structure

- `/` dashboard: persisted stats, risk mileage, alerts, recent analyses.
- `/plan`: validated planner form and geocoding autocomplete.
- `/analysis/:analysisId`: map, recommendation, forecast timeline, route cards, charts, comparison, checkpoint table/inspector.
- `/history`: paged analysis log.
- `/system`: provider/health configuration status.
- `*`: not-found state.

### State boundaries

- **Server state:** TanStack Query caches analyses, lists, dashboard, health, geocoding, and weather snapshots. Mutations seed the detail cache and invalidate list/dashboard queries.
- **URL state:** selected route and checkpoint live in `?route=` and `?checkpoint=`, so views are shareable and reload-safe.
- **UI state:** Zustand with `persist` stores map layer visibility only. No server data is duplicated there.
- **Form state:** React Hook Form plus a Zod schema, including geocoded endpoint requirement, load ceiling, forward departure, and allowed checkpoint intervals.

### Map

`RouteMap.tsx` owns a MapLibre instance and creates:

- GeoJSON sources for all route lines, checkpoint points, and weather cells;
- risk-colour expressions shared with the legend;
- selected-route emphasis and atmospheric styling;
- checkpoint and route click/hover handlers tied to page state;
- attribution and navigation/scale controls;
- cleanup of map resources on unmount.

Basemap: CARTO dark raster tiles, or a MapLibre style URL via `VITE_MAP_STYLE_URL`. Weather cells are rendered only when the snapshot has real samples.

### Performance and UX

- All pages are lazy-loaded; MapLibre, Recharts, and Framer Motion are split into separate vendor chunks.
- Loading skeletons, empty states, provider-error panels, and degraded health are explicit.
- The design uses a narrow desktop rail, mobile bottom navigation, dark instrument-panel surfaces, acid-lime selection, and risk-colour overlays.
- Reduced-motion preferences are respected by the main motion components.

## 9. Failure handling

| Failure | Status / code | Persistence |
| --- | --- | --- |
| Invalid request body / limits | `400 validation_error` | None |
| Route/checkpoint domain rejection, no provider route, no forecast | `422` (`analysis_validation_error`, `no_routes`, `weather_unavailable`) | None |
| Provider timeout | `504` (`routing_timeout`, `weather_timeout`, `geocoding_timeout`) | None |
| Provider unavailable/rejected/unreadable | `502` provider-specific code | None |
| Missing configuration | `503 configuration_error` | None |
| Rate limit | `429 rate_limited` | None |
| Unknown exception | `500 internal_error` | Depends on transaction; analysis transaction is atomic |

Partial weather coverage is not a request failure. It is represented by `UNKNOWN` checkpoints, reduced `forecast_coverage_pct`, and warning text. Health reports `degraded` when using the public OSRM demo mode, and `not_ready` when the database or routing configuration is unusable.

## 10. Security and operations

- No authentication/authorization is implemented. Deploy behind an authenticated gateway or restrict network access.
- Anonymous DRF throttles: default 240/min, geocoding 40/min, analysis 20/min. These are per-process/in-memory unless a shared cache is configured.
- CORS and CSRF trusted origins are environment-configured; credentials are disabled.
- Secrets are read server-side from `.env`/environment. Only `VITE_*` values enter the browser bundle.
- With `DEBUG=false`: secure cookies/HSTS options, proxy SSL header support, and optional HTTPS redirect.
- nginx adds content-type, frame, and referrer protections; API proxy timeouts accommodate synchronous analysis.
- Docker backend runs as a non-root user and applies migrations/collectstatic on startup.
- Health never returns secret values.

## 11. Deployment

Compose topology:

- `db`: PostgreSQL 16, persistent volume, `pg_isready` health.
- `redis`: optional shared cache, health-checked.
- `backend`: Gunicorn, migrations and collectstatic on start, health check.
- `frontend`: multi-stage Node build, nginx static hosting, `/api` proxy.

For a real deployment: use managed PostgreSQL, TLS at the edge, strong secrets, restricted hosts/origins, `ALLOW_OSRM_FALLBACK=false` with an ORS key (or a privately operated OSRM), Redis, multiple Gunicorn workers, request/body logging appropriate to policy, and monitoring of provider quotas.

CORS is irrelevant when nginx serves the SPA and API on one origin; it matters for split hosting.

## 12. Scaling and future work

The API process is stateless apart from cache and database, so horizontal scaling is possible if a shared cache is used. Current constraints:

- analysis is synchronous and provider-bound;
- provider quotas dominate throughput;
- weather snapshot requests fan out to many corridor coordinates;
- no background job system, retry queue, or websocket progress feed;
- no spatial index because route geometry is displayed as GeoJSON rather than spatially queried.

Natural next steps (not implemented): Celery/Redis background analyses with progress, segment-level travel times from provider annotations, PostGIS, authentication/tenancy, browser E2E tests, and live provider contract tests.

## 13. Testing strategy

- **Risk engine:** every wind/rain/snow boundary, invalid/missing values, load thresholds, no-downgrade behavior.
- **Aggregation:** represented-mile weighting, coverage, average exclusion of UNKNOWN, bucket consistency.
- **Ranking:** each lexicographic key, complete tie behavior, no-travel warnings, missing-coverage behavior.
- **Checkpoints:** interval endpoints, represented mileage, ETA interpolation.
- **Routing:** ORS/OSRM parsing, deduplication, provider selection/fallback, no fabrication.
- **Weather:** unit conversion, matching tolerance, batching/caching behavior, snapshot semantics.
- **API:** validation, persistence, detail/list/dashboard/checkpoint/weather endpoints, errors, health.
- **Frontend:** risk metadata, formatting, planner schema; TypeScript, Oxlint, production build.

Provider HTTP is mocked in tests. Live provider connectivity is environmental and is not asserted by the automated suite.
