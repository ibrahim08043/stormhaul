# STORMHAUL API Documentation

Base path: `/api/v1`  
Default local API: `http://127.0.0.1:8000/api/v1`  
Content type: `application/json`  
Authentication: **none in this version**  
Time zone: timestamps are ISO 8601 UTC (`...Z` or `+00:00`)

> The JSON snippets below describe field shape only. Angle-bracket identifiers and zero-valued measurements are placeholders, not captured provider results. STORMHAUL never invents a successful analysis.

---

## Conventions

### Errors

Errors produced by API views use one envelope:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Request validation failed.",
    "details": {
      "load_weight_lbs": ["Ensure this value is less than or equal to 80000."]
    }
  }
}
```

`details` is omitted when empty. Validation details usually mirror DRF field errors. Unmatched URLs outside the Django view layer may be handled by Django itself; use the documented endpoints and UUID formats.

### Rate limits

Anonymous throttles are configured per client/process (shared when Redis is configured):

| Scope | Default |
| --- | --- |
| General API | 240 requests/min |
| Geocoding | 40 requests/min |
| Analysis | 20 requests/min |

A throttled request returns `429` with `error.code = "rate_limited"`.

### Common risk values

`LOW`, `MODERATE`, `HIGH`, `SEVERE`, `NO_TRAVEL`, `UNKNOWN`. Missing forecast data is always `UNKNOWN`. See [RISK_ENGINE.md](RISK_ENGINE.md) for exact thresholds.

### Pagination

List endpoints accept `limit` and `offset`. The analysis list allows `limit` 1–50, default 20; `offset` must be ≥ 0.

---

## 1. Health

### `GET /health/`

Configuration-aware health. Never returns secret values.

**Status codes:** `200` when the database and routing configuration are usable; `503` when not. A public-OSRM configuration reports `"degraded"` but still returns `200`, because routing is usable.

**Response**

```json
{
  "status": "ready | degraded | not_ready",
  "service": "stormhaul-api",
  "version": "1.0.0",
  "timestamp": "<ISO-8601>",
  "checks": {
    "database": {
      "status": "up | down",
      "engine": "sqlite | postgresql"
    },
    "routing": {
      "status": "up | unconfigured",
      "mode": "openrouteservice | osrm-public | unconfigured",
      "openrouteservice_key_configured": true,
      "public_fallback_allowed": false
    },
    "weather": {
      "status": "up",
      "provider": "Open-Meteo",
      "forecast_days": 16,
      "api_key_required": false
    },
    "geocoding": {
      "status": "up | unconfigured",
      "provider": "OpenStreetMap Nominatim"
    },
    "cache": {
      "backend": "redis | locmem",
      "status": "up | local"
    }
  },
  "notes": ["..."]
}
```

---

## 2. Geocoding search

### `GET /geocode/`

Nominatim-backed place search with caching and a process-wide request interval of at least 1.05 seconds for uncached queries.

**Query parameters**

| Name | Type | Required | Rules |
| --- | --- | --- | --- |
| `q` | string | yes | 2–160 characters after trimming |
| `limit` | integer | no | 1–8, default 5 |

**`200` response**

```json
{
  "results": [
    {
      "place_id": "<provider id>",
      "display_name": "Chicago, Cook County, Illinois, United States",
      "primary_name": "Chicago",
      "secondary_name": "Cook County, Illinois, United States",
      "lat": 41.8781,
      "lon": -87.6298,
      "category": "place",
      "place_type": "city",
      "country_code": "US"
    }
  ],
  "count": 1,
  "provider": "OpenStreetMap Nominatim",
  "attribution": "© OpenStreetMap contributors, ODbL"
}
```

An empty result set is valid (`results: []`, `count: 0`).

**Errors:** `400 validation_error`; `502 geocoding_unreachable` / `geocoding_bad_response`; `503 geocoding_rate_limited`; `504 geocoding_timeout`.

---

## 3. Analyze a route

### `POST /routes/analyze/`

Routes the corridor, matches forecasts to every checkpoint ETA, applies risk and load rules, ranks alternatives, persists, and returns the saved analysis.

This is a synchronous request and can take tens of seconds depending on provider latency and checkpoint count.

**Request body**

```json
{
  "origin": {
    "name": "Chicago, Illinois, United States",
    "lat": 41.8781,
    "lon": -87.6298
  },
  "destination": {
    "name": "Detroit, Michigan, United States",
    "lat": 42.3314,
    "lon": -83.0458
  },
  "departure_datetime": "2026-12-07T14:30:00Z",
  "load_weight_lbs": 42000,
  "checkpoint_interval_miles": 25
}
```

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `origin.name` | string | yes | 2–300 chars after whitespace normalization |
| `origin.lat` / `lon` | number | yes | WGS84 bounds; `(0,0)` rejected |
| `destination` | object | yes | Same shape and rules |
| `departure_datetime` | ISO 8601 datetime | yes | Now or future, with a 2-minute grace window; naive values are treated as UTC |
| `load_weight_lbs` | integer | yes | 1–80,000 (configurable ceiling is validated server-side) |
| `checkpoint_interval_miles` | integer | no | `10`, `25`, or `50`; default `25` |

Additional validation: endpoints must be at least **1 mile** apart and no more than **8,500 direct miles** apart.

**`201` response**

Annotated shape (values abbreviated; not a captured provider response):

```json
{
  "id": "<analysis-uuid>",
  "created_at": "<ISO-8601>",
  "origin": { "name": "...", "lat": 0.0, "lon": 0.0 },
  "destination": { "name": "...", "lat": 0.0, "lon": 0.0 },
  "departure_datetime": "<ISO-8601>",
  "load_weight_lbs": 42000,
  "checkpoint_interval_miles": 25,
  "provider": {
    "routing": "openrouteservice | osrm-public | osrm-public-fallback",
    "routing_label": "...",
    "routing_fallback": false,
    "weather": "Open-Meteo hourly forecast"
  },
  "recommendation": {
    "route_id": "<recommended-route-uuid>",
    "ranked_route_ids": ["<uuid>", "<uuid>"],
    "ranking": [
      { "route_id": "<uuid>", "label": "ROUTE A", "rank": 1 }
    ],
    "explanation": "<deterministic ranking explanation>",
    "no_travel_warning": "<warning or empty string>",
    "forecast_warning": "<warning or empty string>"
  },
  "summary": {
    "route_count": 2,
    "recommended_route_id": "<uuid>",
    "recommended_label": "ROUTE A",
    "recommended_distance_miles": 0.0,
    "recommended_duration_minutes": 0,
    "highest_risk": "LOW",
    "dangerous_route_count": 0,
    "no_travel_route_count": 0,
    "total_checkpoints": 0,
    "all_routes_have_no_travel": false
  },
  "warnings": ["<provider, coverage, or alternative-count warning>"],
  "routes": [
    {
      "id": "<route-uuid>",
      "label": "ROUTE A",
      "sequence": 1,
      "rank": 1,
      "status": "RECOMMENDED | ALTERNATIVE | NOT_RECOMMENDED",
      "is_recommended": true,
      "recommendation_reason": "...",
      "distance_miles": 0.0,
      "duration_minutes": 0.0,
      "arrival_at": "<ISO-8601>",
      "geometry": {
        "type": "LineString",
        "coordinates": [[0.0, 0.0], [0.0, 0.0]]
      },
      "highest_risk": "LOW",
      "risk": {
        "low_miles": 0.0,
        "moderate_miles": 0.0,
        "high_miles": 0.0,
        "severe_miles": 0.0,
        "no_travel_miles": 0.0,
        "unknown_miles": 0.0,
        "average_risk_score": 1.0,
        "forecast_coverage_pct": 100.0,
        "dangerous_checkpoint_count": 0,
        "severe_checkpoint_count": 0,
        "no_travel_checkpoint_count": 0,
        "checkpoint_count": 0,
        "highest_risk": "LOW"
      },
      "checkpoint_count": 0,
      "checkpoints": [
        {
          "id": "<checkpoint-uuid>",
          "sequence": 1,
          "coordinates": { "lat": 0.0, "lon": 0.0 },
          "distance_miles": 0.0,
          "represented_miles": 0.0,
          "eta": "<ISO-8601>",
          "forecast_available": true,
          "forecast_time": "<ISO-8601>",
          "wind_mph": 0.0,
          "rain_in_hr": 0.0,
          "snow_in_hr": 0.0,
          "precipitation_in_hr": 0.0,
          "weather_risk": "LOW",
          "load_adjusted_risk": "LOW",
          "risk_factors": {
            "wind": "LOW",
            "rain": "LOW",
            "snow": "LOW"
          },
          "load_adjustment": null,
          "missing_fields": []
        }
      ]
    }
  ]
}
```

Geometries are `[longitude, latitude]` per GeoJSON. `checkpoints` can be large; use the dedicated checkpoint endpoint for lighter retrieval.

**Notes**

- Alternative count is honest. Providers may supply only one or two distinct routes; warnings state this.
- A subset of checkpoints may be `UNKNOWN` if forecasts are unavailable. `forecast_coverage_pct` and warnings expose this.
- If no checkpoint gets a matched forecast, the request fails and nothing is saved.
- `NO_TRAVEL` exposure does not make a route safe; inspect `no_travel_warning` and the checkpoint values.

**Errors**

| Status | Code | Cause |
| --- | --- | --- |
| `400` | `validation_error` | Body/field validation |
| `422` | `analysis_validation_error` | Too many checkpoints, unusable geometry, zero-distance result |
| `422` | `no_routes` | Provider found no usable drivable route |
| `422` | `weather_unavailable` | No checkpoint ETA had a matching forecast |
| `502` | `routing_unreachable`, `routing_bad_response`, `routing_auth_failed`, `weather_unreachable`, `weather_bad_response`, `weather_unit_error` | Upstream provider failure |
| `503` | `configuration_error` | Missing/invalid routing configuration |
| `503` | `routing_rate_limited`, `weather_rate_limited` | Upstream quota/rate limit |
| `504` | `routing_timeout`, `weather_timeout` | Upstream timeout |
| `429` | `rate_limited` | Local analyze throttle |

---

## 4. Analysis history

### `GET /routes/`

Returns persisted analyses, newest first.

**Query parameters**

| Name | Type | Default | Rules |
| --- | --- | --- | --- |
| `limit` | integer | 20 | 1–50 |
| `offset` | integer | 0 | ≥ 0 |

**`200` response**

```json
{
  "count": 0,
  "limit": 20,
  "offset": 0,
  "results": [
    {
      "id": "<uuid>",
      "created_at": "<ISO-8601>",
      "origin": { "name": "...", "lat": 0.0, "lon": 0.0 },
      "destination": { "name": "...", "lat": 0.0, "lon": 0.0 },
      "departure_datetime": "<ISO-8601>",
      "load_weight_lbs": 42000,
      "checkpoint_interval_miles": 25,
      "route_count": 2,
      "recommended_label": "ROUTE A | null",
      "recommended_route_id": "<uuid> | null",
      "highest_risk": "LOW",
      "average_risk_score": 1.2,
      "no_travel_route_count": 0,
      "forecast_coverage_pct": 100.0,
      "routing_provider_label": "..."
    }
  ]
}
```

`average_risk_score` and `forecast_coverage_pct` are `null` when no route could be scored/derived.

**Errors:** `400 validation_error`.

---

## 5. Analysis detail

### `GET /routes/{analysis_id}/`

Returns the complete persisted analysis, including routes and embedded checkpoints.

`{analysis_id}` must be a UUID. Response is the same shape as the `201` analyze response.

**Errors:** `404 not_found` for an unknown analysis or malformed/unsupported path.

---

## 6. Checkpoints

### `GET /routes/{analysis_id}/checkpoints/`

Returns checkpoints for all routes, or one route when `route_id` is supplied.

**Query parameters**

| Name | Type | Required | Rules |
| --- | --- | --- | --- |
| `route_id` | UUID | no | Must belong to the analysis |

**`200` response**

```json
{
  "analysis_id": "<uuid>",
  "routes": [
    {
      "route_id": "<uuid>",
      "route_label": "ROUTE A",
      "checkpoint_count": 0,
      "checkpoints": ["<WeatherCheckpoint objects, same shape as analyze response>"]
    }
  ],
  "total_checkpoints": 0
}
```

**Errors:** `400 validation_error` for malformed UUID query; `404 not_found` if the analysis or route is absent.

---

## 7. Corridor weather snapshot

### `GET /routes/{analysis_id}/weather/?hour=0&route_id=<uuid>`

Returns a real forecast time slice across the route corridor for the map and 0–48 h scrubber.

This is **not** the saved safety assessment:

- `forecast` is the corridor state at `departure + hour`.
- `eta_assessment` is the saved checkpoint assessment at that checkpoint's own ETA.

**Query parameters**

| Name | Type | Default | Rules |
| --- | --- | --- | --- |
| `hour` | integer | 0 | 0–48 inclusive |
| `route_id` | UUID | recommended route | Must belong to the analysis |

**`200` response (abbreviated shape)**

```json
{
  "analysis_id": "<uuid>",
  "route_id": "<uuid>",
  "route_label": "ROUTE A",
  "forecast_hour": 0,
  "requested_forecast_time": "<ISO-8601>",
  "forecast_time": "<ISO-8601>",
  "forecast_horizon_through": "<date>",
  "available": true,
  "reason": "",
  "interpretation": "<time-slice vs ETA-assessment explanation>",
  "provider": "Open-Meteo",
  "corridor": {
    "grid_points_returned": 0,
    "grid_points_requested": 0,
    "checkpoint_count": 0,
    "checkpoint_coverage_pct": 0.0,
    "spacing_miles": 20.0,
    "cross_offsets_miles": [-18.0, 0.0, 18.0],
    "spatial_resolution_note": "..."
  },
  "preview": {
    "highest_risk": "UNKNOWN",
    "severe_checkpoint_count": 0,
    "no_travel_checkpoint_count": 0,
    "hazard_checkpoint_count": 0,
    "average_wind_mph": null,
    "max_wind_mph": null,
    "max_rain_in_hr": null,
    "max_snow_in_hr": null,
    "checkpoint_coverage_pct": 0.0,
    "grid_coverage_pct": 0.0
  },
  "grid": [
    {
      "lat": 0.0,
      "lon": 0.0,
      "distance_miles": 0.0,
      "cross_offset_miles": 0.0,
      "forecast_time": "<ISO-8601>",
      "wind_mph": null,
      "rain_in_hr": null,
      "snow_in_hr": null,
      "precipitation_in_hr": null,
      "wind_intensity": 0.0,
      "precip_intensity": 0.0,
      "risk": "UNKNOWN"
    }
  ],
  "checkpoints": [
    {
      "checkpoint_id": "<uuid>",
      "sequence": 1,
      "coordinates": { "lat": 0.0, "lon": 0.0 },
      "distance_miles": 0.0,
      "represented_miles": 0.0,
      "eta": "<ISO-8601>",
      "forecast": {
        "available": true,
        "forecast_time": "<ISO-8601>",
        "wind_mph": 0.0,
        "rain_in_hr": 0.0,
        "snow_in_hr": 0.0,
        "precipitation_in_hr": 0.0,
        "weather_risk": "LOW",
        "load_adjusted_risk": "LOW",
        "wind_risk": "LOW",
        "rain_risk": "LOW",
        "snow_risk": "LOW",
        "load_adjustment": null,
        "missing_fields": []
      },
      "eta_assessment": {
        "available": true,
        "forecast_time": "<ISO-8601>",
        "eta": "<ISO-8601>",
        "wind_mph": 0.0,
        "rain_in_hr": 0.0,
        "snow_in_hr": 0.0,
        "precipitation_in_hr": 0.0,
        "weather_risk": "LOW",
        "load_adjusted_risk": "LOW",
        "wind_risk": "LOW",
        "rain_risk": "LOW",
        "snow_risk": "LOW",
        "load_adjustment": null,
        "missing_fields": []
      }
    }
  ]
}
```

If the target time is outside the available forecast horizon or no sample can be matched:

- `available = false`, `reason` explains why, and `grid` is empty;
- values remain `null`, never zero-filled;
- HTTP status is still `200`, because the analysis itself is valid.

`wind_intensity` / `precip_intensity` are normalized **visual** weights (wind/55 mph, precipitation/1 in), not risk values. Classification always uses raw provider values.

**Errors:** `400 validation_error` for hour/route UUID; `404 not_found`; `502/504` if the provider request itself fails.

---

## 8. Dashboard

### `GET /dashboard/`

Aggregates persisted analyses. It never returns demo data.

**`200` response**

```json
{
  "generated_at": "<ISO-8601>",
  "stats": {
    "total_analyses": 0,
    "total_routes_scored": 0,
    "severe_weather_routes": 0,
    "no_travel_routes": 0,
    "average_route_risk": null,
    "active_weather_alerts": 0
  },
  "risk_mileage": {
    "scope": "No analyses yet",
    "low": 0.0,
    "moderate": 0.0,
    "high": 0.0,
    "severe": 0.0,
    "no_travel": 0.0,
    "unknown": 0.0
  },
  "alerts_scope": "Severe or no-travel checkpoints within the latest 20 analyses",
  "alerts": [
    {
      "checkpoint_id": "<uuid>",
      "analysis_id": "<uuid>",
      "route_id": "<uuid>",
      "route_label": "ROUTE B",
      "origin_name": "...",
      "destination_name": "...",
      "sequence": 1,
      "distance_miles": 0.0,
      "eta": "<ISO-8601>",
      "risk": "SEVERE",
      "wind_mph": null,
      "rain_in_hr": null,
      "snow_in_hr": null
    }
  ],
  "recent_analyses": ["<RecentRouteAnalysis objects>"]
}
```

Definitions:

- `risk_mileage` covers the latest up to 20 analyses; `scope` states the actual scope.
- `active_weather_alerts` counts checkpoints in those analyses with `SEVERE` or `NO_TRAVEL`.
- `average_route_risk` is mileage-weighted across all scored routes, regardless of the latest-20 scope.
- `no_travel_routes` counts routes with any NO_TRAVEL mileage.

---

## Error code index

| Code | Typical status | Meaning |
| --- | --- | --- |
| `validation_error` | 400 | Request/field validation |
| `not_found` | 404 | Missing analysis/route or handled path |
| `method_not_allowed` | 405 | Wrong HTTP method |
| `rate_limited` | 429 | Throttle exceeded |
| `internal_error` | 500 | Unhandled server exception |
| `analysis_validation_error` | 422 | Route/checkpoint domain rejection |
| `no_routes` | 422 | No usable drivable route |
| `weather_unavailable` | 422 | No checkpoint forecast matched; nothing saved |
| `configuration_error` | 503 | Missing/invalid provider configuration |
| `routing_timeout` | 504 | Routing provider timeout |
| `routing_unreachable` | 502 | Routing provider unreachable |
| `routing_rate_limited` | 503 | Routing provider rate limit |
| `routing_auth_failed` | 502 | ORS rejected key |
| `routing_bad_response` | 502 | Unparseable/invalid routing response |
| `weather_timeout` | 504 | Weather provider timeout |
| `weather_unreachable` | 502 | Weather provider unreachable |
| `weather_rate_limited` | 503 | Weather provider rate limit |
| `weather_bad_response` | 502 | Unparseable weather response |
| `weather_unit_error` | 502 | Unsupported provider units |
| `geocoding_timeout` | 504 | Geocoding timeout |
| `geocoding_unreachable` | 502 | Geocoding provider unreachable |
| `geocoding_rate_limited` | 503 | Geocoding provider rate limit |
| `geocoding_bad_response` | 502 | Unparseable geocoding response |
| `api_error` / `provider_error` | varies | Generic API/provider failure fallback |

Provider failures do not create partial analysis records. Partial weather coverage within a valid analysis is a `200` result with `UNKNOWN` checkpoints and warnings.

## Attribution

Nominatim/OSM data: © OpenStreetMap contributors, ODbL. Weather: Open-Meteo. Basemap: © CARTO, © OpenStreetMap contributors. OpenRouteService terms apply when used.
