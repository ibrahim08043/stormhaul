# STORMHAUL Risk Engine

The risk engine is deterministic, dependency-free, and implemented in `backend/apps/risk_engine/`. It classifies one forecast observation, applies the mandated load rules, and exposes factor-level and combined risk. Aggregation and ranking live in `backend/services/`.

**Core principle:** a missing value is `UNKNOWN`, never `LOW`. There is no synthetic weather, no zero-filling, and no inference beyond the stored observation.

---

## 1. Input units and validation

| Input | Unit | Valid range |
| --- | --- | --- |
| Wind speed | miles per hour | finite, ≥ 0 |
| Rain rate | inches per hour | finite, ≥ 0 |
| Snow rate | inches per hour | finite, ≥ 0 |
| Gross load | pounds | finite, ≥ 0; API supports 1–80,000 |

Provider values are normalized before classification:

- wind: mph, km/h, m/s, knots → mph;
- precipitation/rain/snow: inches, mm, cm → inches;
- missing provider fields remain `None`.

Negative, NaN, or infinite weather values raise `ValueError` rather than being coerced. The API never passes fabricated values.

Risk levels ordered by severity:

```text
UNKNOWN < LOW < MODERATE < HIGH < SEVERE < NO_TRAVEL
```

`UNKNOWN` has no severity score and is excluded from numeric averages. `NO_TRAVEL` is the highest level, score 5. (The ordering map gives UNKNOWN 0, but it is never treated as "better weather"; it is missing data.)

---

## 2. Weather thresholds

### Wind

| Level | Exact condition |
| --- | --- |
| `LOW` | `0 ≤ wind < 25 mph` |
| `MODERATE` | `25 ≤ wind < 35 mph` |
| `HIGH` | `35 ≤ wind < 45 mph` |
| `SEVERE` | `45 ≤ wind < 55 mph` |
| `NO_TRAVEL` | `wind ≥ 55 mph` |
| `UNKNOWN` | value missing (`null`) |

Boundary examples: `24.999 → LOW`, `25.000 → MODERATE`, `34.999 → MODERATE`, `35.000 → HIGH`, `44.999 → HIGH`, `45.000 → SEVERE`, `54.999 → SEVERE`, `55.000 → NO_TRAVEL`.

### Rain

Rain uses inclusive upper boundaries where specified by the product rule.

| Level | Exact condition |
| --- | --- |
| `LOW` | `0 ≤ rain < 0.10 in/h` |
| `MODERATE` | `0.10 ≤ rain ≤ 0.25 in/h` |
| `HIGH` | `0.25 < rain ≤ 0.50 in/h` |
| `SEVERE` | `0.50 < rain ≤ 1.00 in/h` |
| `NO_TRAVEL` | `rain > 1.00 in/h` |
| `UNKNOWN` | value missing (`null`) |

Boundary examples: `0.0999 → LOW`, `0.10 → MODERATE`, `0.25 → MODERATE`, `0.2501 → HIGH`, `0.50 → HIGH`, `0.5001 → SEVERE`, `1.00 → SEVERE`, `1.0001 → NO_TRAVEL`.

### Snow

| Level | Exact condition |
| --- | --- |
| `LOW` | `0 ≤ snow < 0.5 in/h` |
| `MODERATE` | `0.5 ≤ snow ≤ 1.0 in/h` |
| `HIGH` | `1.0 < snow ≤ 2.0 in/h` |
| `SEVERE` | `2.0 < snow ≤ 3.0 in/h` |
| `NO_TRAVEL` | `snow > 3.0 in/h` |
| `UNKNOWN` | value missing (`null`) |

Boundary examples: `0.4999 → LOW`, `0.5 → MODERATE`, `1.0 → MODERATE`, `1.0001 → HIGH`, `2.0 → HIGH`, `2.0001 → SEVERE`, `3.0 → SEVERE`, `3.0001 → NO_TRAVEL`.

### Combined weather risk

```text
weather_risk = max(wind_risk, rain_risk, snow_risk)
```

- Known factors contribute even if another factor is missing.
- If all three are missing, the combined result is `UNKNOWN`.
- `missing_fields` records each absent input (`wind_mph`, `rain_in_hr`, `snow_in_hr`).
- A combined `HIGH` with one missing factor is still `HIGH`; it is not downgraded for incompleteness.
- No separate "confidence" score is invented.

---

## 3. Load-adjusted wind rules

Gross load applies **only to wind**. Rain and snow have no load modifiers.

Rules are evaluated in this order:

| Priority | Condition | Result |
| --- | --- | --- |
| 1 | `wind ≥ 55 mph` | `NO_TRAVEL` at any load |
| 2 | `45 ≤ wind < 55 mph` **and** `load > 30,000 lb` | `NO_TRAVEL` |
| 3 | `35 ≤ wind < 45 mph` **and** `load > 40,000 lb` | `SEVERE` |
| 4 | otherwise | no load adjustment |

Then:

```text
load_adjusted_risk = max(weather_risk, load_adjustment)
```

The adjustment is a **floor**. It can raise risk but can never lower it.

### Strict load boundaries

- `30,000 lb` does **not** trigger the first uplift. `30,001 lb` does.
- `40,000 lb` does **not** trigger the heavy-load uplift. `40,001 lb` does.
- At `45 mph`, a load of `30,001 lb` already produces `NO_TRAVEL`, not just `SEVERE`.
- The heavy-load `SEVERE` uplift applies from `35 mph` through `44.999... mph`; at `45 mph` the heavier rule applies to any load above 30,000 lb.
- A load of `80,000 lb` does not change anything below `35 mph`.

### Boundary examples

All rows assume rain and snow are zero, so the reported result isolates wind/load behavior.

| Wind (mph) | Load (lb) | Weather wind risk | Load adjustment | Final risk |
| --- | --- | --- | --- | --- |
| 24.999 | 80,000 | LOW | none | LOW |
| 25 | 80,000 | MODERATE | none | MODERATE |
| 34.999 | 80,000 | MODERATE | none | MODERATE |
| 35 | 40,000 | HIGH | none | HIGH |
| 35 | 40,001 | HIGH | SEVERE | SEVERE |
| 44.999 | 40,000 | HIGH | none | HIGH |
| 44.999 | 40,001 | HIGH | SEVERE | SEVERE |
| 44.999 | 30,000 | HIGH | none | HIGH |
| 45 | 30,000 | SEVERE | none | SEVERE |
| 45 | 30,001 | SEVERE | NO_TRAVEL | NO_TRAVEL |
| 54.999 | 0 | SEVERE | none | SEVERE |
| 54.999 | 30,001 | SEVERE | NO_TRAVEL | NO_TRAVEL |
| 55 | 0 | NO_TRAVEL | NO_TRAVEL | NO_TRAVEL |
| 55 | 80,000 | NO_TRAVEL | NO_TRAVEL | NO_TRAVEL |

`load_adjustment` exposes the floor applied (or `null`). This is persisted per checkpoint.

---

## 4. Checkpoint mileage and route aggregation

### Represented mileage

Checkpoints are generated at the origin, every interval mile, and the destination. Each checkpoint represents the route mileage between segment midpoints:

```text
represented[0] = (target[0] + target[1]) / 2
represented[i] = (target[i+1] - target[i-1]) / 2
represented[last] = total_distance - (target[last-1] + target[last]) / 2
```

Consequences:

- represented mileage sums to total route distance;
- mileage is not counted twice;
- a checkpoint's risk applies to a mileage segment, not to a single point;
- short final segments are represented honestly rather than dropped.

### Buckets

For each checkpoint, the **load-adjusted risk** and `represented_miles` are added to one bucket:

`low_miles`, `moderate_miles`, `high_miles`, `severe_miles`, `no_travel_miles`, `unknown_miles`.

`total_miles` is the sum of represented miles.

### Weighted average risk

Scores:

| Level | Score |
| --- | --- |
| LOW | 1 |
| MODERATE | 2 |
| HIGH | 3 |
| SEVERE | 4 |
| NO_TRAVEL | 5 |
| UNKNOWN | excluded |

```text
average_risk_score =
    Σ(score × represented_miles for known checkpoints)
    / Σ(represented_miles for known checkpoints)
```

- Result is `null` when no checkpoint has known weather.
- UNKNOWN mileage is excluded from the denominator; it is not counted as safe mileage.
- Values are rounded to four decimals internally and two in API risk payloads.

### Forecast coverage

```text
forecast_coverage_pct = 100 × known_miles / total_miles
```

A route with partial coverage has warning text and a reduced coverage value. Missing checkpoints remain in the response as `UNKNOWN` with `forecast_available: false`.

### Highest risk and counts

- `highest_risk`: maximum load-adjusted checkpoints risk; `UNKNOWN` if none known.
- `dangerous_checkpoint_count`: checkpoints at `HIGH`, `SEVERE`, or `NO_TRAVEL`.
- `severe_checkpoint_count`: only `SEVERE`.
- `no_travel_checkpoint_count`: only `NO_TRAVEL`.
- `checkpoint_count`: total generated checkpoints.

---

## 5. Route ranking

### Mandated lexicographic key

Routes are sorted by this tuple, in order:

1. **fewest SEVERE miles** (`severe_miles`, rounded 4 dp)
2. **fewest HIGH miles** (`high_miles`, rounded 4 dp)
3. **lowest mileage-weighted average risk score** (rounded 4 dp)
4. **shortest duration** (`duration_minutes`, rounded 4 dp)
5. **route UUID** as a deterministic final tie-breaker

Duration can never override a worse safety bucket. A faster route with more SEVERE or HIGH mileage loses.

Ranking statuses:

- rank 1 → `RECOMMENDED`
- rank 2 → `ALTERNATIVE`
- rank 3+ → `NOT_RECOMMENDED`

The full ordered list is persisted in `ranking`, and rank/reason are exposed on each route.

### Missing average

If a route has no known-mile average, ranking uses a sentinel of `99` only to sort it after scored routes. The API reports `average_risk_score: null`; the sentinel is never returned as a measurement. A no-data route is not rewarded as low risk.

### NO TRAVEL and ranking honesty

The mandated key is based on **SEVERE miles**, with NO TRAVEL tracked as its own bucket. NO TRAVEL is therefore not silently merged into `severe_miles`. It is still:

- included in the weighted average at score 5;
- counted in `no_travel_miles` and `no_travel_checkpoint_count`;
- surfaced through explicit `no_travel_warning` text;
- never described as safe.

Warning cases:

- recommended route contains NO TRAVEL;
- every route contains NO TRAVEL (stronger "must not be dispatched as a safe route" warning);
- a non-recommended alternative contains NO TRAVEL while the recommended route does not.

A recommendation is a **least-risk ordering among returned options**, not a clearance. This language is generated and tested.

### Forecast warnings

If the recommended route's coverage is below 99.95%, or an alternative has incomplete coverage, the recommendation includes a warning that missing checkpoints remain UNKNOWN, were not synthesized, and are excluded from averages.

---

## 6. Analysis-level persistence semantics

- Every route's risk buckets, coverage, average, counts, and highest risk are persisted.
- Every checkpoint persists raw weather, factor risks, combined risk, load adjustment, and missing fields.
- If **no** checkpoint across all routes matches a forecast, analysis raises `422 weather_unavailable` and nothing is persisted.
- If some checkpoints match, the analysis is valid; unmatched checkpoints are `UNKNOWN`.
- No route ranking, high-risk count, or average is generated from values that were not actually received.

---

## 7. Weather-map preview vs saved assessment

The 0–48 hour scrubber uses the same classifier but a different time model:

- **Saved assessment:** each checkpoint uses its own ETA.
- **Map preview:** all corridor samples use `departure + selected hour`.

The weather endpoint returns both `forecast` and `eta_assessment` for every checkpoint. The interface labels the scrubber as a preview; it must not be read as replacing the saved per-ETA ranking.

Map wind/precipitation intensities are normalized visual weights, not risk classifications. Risk always comes from raw values through this engine.

---

## 8. Test coverage

Backend tests assert every boundary and load rule, including:

- wind `0`, `24.999`, `25`, `34.999`, `35`, `44.999`, `45`, `54.999`, `55`, `100`;
- rain `0`, `0.0999`, `0.10`, `0.25`, `0.2501`, `0.50`, `0.5001`, `1.00`, `1.0001`, `2.0`;
- snow `0`, `0.4999`, `0.5`, `1.0`, `1.0001`, `2.0`, `2.0001`, `3.0`, `3.0001`;
- loads at `0`, `30,000`, `30,001`, `40,000`, `40,001`, `80,000` across relevant wind boundaries;
- missing/invalid values and no-downgrade behavior;
- aggregation coverage, UNKNOWN exclusion, bucket mileage;
- every ranking key, duration tie, deterministic ordering, no-travel warnings, missing coverage.

Run them with:

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test tests
```

The backend suite currently contains 67 tests. Live provider values are not part of these deterministic tests.

---

## 9. Known limits of the risk model

- It evaluates wind, rain, and snow rates only. It does not model gusts, visibility, ice accumulation, flooding, temperature, lightning, or road surface state.
- It applies a single gross-load threshold pair, not axle weights, trailer type, or commodity-specific rules.
- A checkpoint covers a mileage band but represents one forecast hour and one coordinate. Weather between sample points and between hours is not interpolated for the saved assessment.
- Forecast model resolution is coarser than the map's interpolated cells.
- Risk levels are exposure indicators, not regulatory or insurance determinations.
- The mandated ranking key does not add a separate NO TRAVEL priority; read the warnings and checkpoint detail, not only the rank.

These limits are intentional and visible rather than hidden behind a "safe route" claim.
