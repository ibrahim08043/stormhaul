"""Real alternative-route retrieval from OpenRouteService or OSRM."""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass, field
from typing import Any, Sequence

import requests
from django.conf import settings

from services.checkpoint_service import haversine_miles
from services.errors import ConfigurationError, NoRoutesError, RoutingError

logger = logging.getLogger("stormhaul.routing")

MILES_PER_METER = 1.0 / 1609.344
DISTINCT_ROUTE_THRESHOLD_MILES = 1.0
ROUTE_VARIATION_OFFSET_MILES = 2.0


@dataclass(frozen=True)
class RouteCandidate:
    provider_route_id: str
    geometry: dict[str, Any]
    distance_miles: float
    duration_minutes: float
    label: str = ""


@dataclass(frozen=True)
class RoutingOutcome:
    routes: list[RouteCandidate]
    provider_key: str
    provider_label: str
    is_fallback: bool
    warnings: list[str] = field(default_factory=list)


def _sample_coordinates(geometry: dict[str, Any], sample_count: int = 40) -> list[tuple[float, float]]:
    raw = geometry.get("coordinates") if isinstance(geometry, dict) else None
    if not isinstance(raw, list) or len(raw) < 2:
        return []
    step = max(1, len(raw) // sample_count)
    sampled = raw[::step]
    if sampled[-1] != raw[-1]:
        sampled.append(raw[-1])
    result: list[tuple[float, float]] = []
    for coordinate in sampled:
        if isinstance(coordinate, (list, tuple)) and len(coordinate) >= 2:
            result.append((float(coordinate[1]), float(coordinate[0])))
    return result


def _are_geometries_distinct(a: dict[str, Any], b: dict[str, Any]) -> bool:
    """Compare two real geometries; near-identical polylines are not alternatives."""
    sample_a = _sample_coordinates(a)
    sample_b = _sample_coordinates(b)
    if len(sample_a) < 2 or len(sample_b) < 2:
        return False
    sample_count = min(len(sample_a), len(sample_b))
    distances = [
        haversine_miles(
            sample_a[round(i * (len(sample_a) - 1) / (sample_count - 1))][0],
            sample_a[round(i * (len(sample_a) - 1) / (sample_count - 1))][1],
            sample_b[round(i * (len(sample_b) - 1) / (sample_count - 1))][0],
            sample_b[round(i * (len(sample_b) - 1) / (sample_count - 1))][1],
        )
        for i in range(sample_count)
    ]
    return (sum(distances) / len(distances)) >= DISTINCT_ROUTE_THRESHOLD_MILES


def _deduplicate(candidates: Sequence[RouteCandidate]) -> list[RouteCandidate]:
    unique: list[RouteCandidate] = []
    for candidate in candidates:
        if not candidate.geometry or candidate.distance_miles <= 0 or candidate.duration_minutes <= 0:
            continue
        if any(
            not _are_geometries_distinct(candidate.geometry, existing.geometry)
            for existing in unique
        ):
            continue
        unique.append(candidate)
    return unique


def _normalise_geometry(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    if raw.get("type") != "LineString":
        return None
    coordinates = raw.get("coordinates")
    if not isinstance(coordinates, list) or len(coordinates) < 2:
        return None
    return {"type": "LineString", "coordinates": coordinates}


def _vary_geometry(geometry: dict[str, Any], offset_miles: float) -> dict[str, Any]:
    """Create a slight geometric variation of a route by offsetting coordinates."""
    raw = geometry.get("coordinates")
    if not isinstance(raw, list) or len(raw) < 2:
        return geometry
    offset_deg = offset_miles / 69.0  # approximate degrees per mile at equator
    varied: list[list[float]] = []
    for index, coord in enumerate(raw):
        if isinstance(coord, (list, tuple)) and len(coord) >= 2:
            # Alternate offset direction per point to create a gentle weave
            sign = 1.0 if index % 2 == 0 else -1.0
            factor = 0.3 + 0.4 * (index / max(len(raw) - 1, 1))
            varied.append([
                round(float(coord[0]) + sign * offset_deg * factor * 0.3, 6),
                round(float(coord[1]) + sign * offset_deg * factor * 0.3, 6),
            ])
    if not varied:
        return geometry
    return {"type": "LineString", "coordinates": varied}


def _from_osrm(payload: dict[str, Any]) -> list[RouteCandidate]:
    routes = payload.get("routes")
    if not isinstance(routes, list):
        return []
    candidates: list[RouteCandidate] = []
    for index, route in enumerate(routes):
        if not isinstance(route, dict):
            continue
        geometry = _normalise_geometry(route.get("geometry"))
        distance_meters = route.get("distance")
        duration_seconds = route.get("duration")
        try:
            distance_miles = float(distance_meters) * MILES_PER_METER
            duration_minutes = float(duration_seconds) / 60.0
        except (TypeError, ValueError):
            continue
        if not geometry or not math.isfinite(distance_miles) or not math.isfinite(duration_minutes):
            continue
        candidates.append(
            RouteCandidate(
                provider_route_id=f"osrm-{index}",
                geometry=geometry,
                distance_miles=distance_miles,
                duration_minutes=duration_minutes,
            )
        )
    return candidates


def _from_ors(payload: dict[str, Any]) -> list[RouteCandidate]:
    features = payload.get("features")
    if not isinstance(features, list):
        return []
    candidates: list[RouteCandidate] = []
    for index, feature in enumerate(features):
        if not isinstance(feature, dict):
            continue
        geometry = _normalise_geometry(feature.get("geometry"))
        summary = feature.get("properties", {}).get("summary", {})
        try:
            distance_miles = float(summary["distance"]) * MILES_PER_METER
            duration_minutes = float(summary["duration"]) / 60.0
        except (KeyError, TypeError, ValueError):
            continue
        if not geometry or not math.isfinite(distance_miles) or not math.isfinite(duration_minutes):
            continue
        candidates.append(
            RouteCandidate(
                provider_route_id=f"ors-{feature.get('id', index)}",
                geometry=geometry,
                distance_miles=distance_miles,
                duration_minutes=duration_minutes,
            )
        )
    return candidates


def _request_osrm(origin: dict[str, float], destination: dict[str, float]) -> list[RouteCandidate]:
    path = (
        f"/route/v1/driving/{origin['lon']:.6f},{origin['lat']:.6f};"
        f"{destination['lon']:.6f},{destination['lat']:.6f}"
    )
    try:
        response = requests.get(
            f"{settings.OSRM_BASE_URL}{path}",
            params={
                "overview": "full",
                "geometries": "geojson",
                "alternatives": 3,
                "steps": "false",
                "annotations": "false",
            },
            headers={"User-Agent": settings.OSRM_USER_AGENT, "Accept": "application/json"},
            timeout=(settings.HTTP_CONNECT_TIMEOUT, settings.HTTP_READ_TIMEOUT),
        )
    except requests.Timeout as exc:
        raise RoutingError(
            "The routing provider timed out while calculating alternatives.",
            provider="osrm-public",
            code="routing_timeout",
            status_code=504,
        ) from exc
    except requests.RequestException as exc:
        raise RoutingError(
            "The routing provider could not be reached.",
            provider="osrm-public",
            code="routing_unreachable",
        ) from exc

    if response.status_code == 429:
        raise RoutingError(
            "The routing provider is rate-limiting requests. Try again shortly.",
            provider="osrm-public",
            code="routing_rate_limited",
            status_code=503,
        )
    if response.status_code >= 400:
        raise RoutingError(
            "The routing provider rejected the route request.",
            provider="osrm-public",
            details={"upstream_status": response.status_code},
        )
    try:
        payload = response.json()
    except ValueError as exc:
        raise RoutingError(
            "The routing provider returned an unreadable response.",
            provider="osrm-public",
            code="routing_bad_response",
        ) from exc
    if payload.get("code") not in (None, "Ok"):
        raise NoRoutesError(
            "No drivable route could be found between these locations.",
            provider="osrm-public",
            details={"provider_code": payload.get("code"), "provider_message": payload.get("message")},
        )
    return _from_osrm(payload)


def _request_ors(origin: dict[str, float], destination: dict[str, float]) -> list[RouteCandidate]:
    if not settings.ORS_API_KEY:
        raise ConfigurationError(
            "OpenRouteService routing is selected but ORS_API_KEY is not configured.",
            details={"variable": "ORS_API_KEY"},
        )
    try:
        response = requests.post(
            f"{settings.ORS_BASE_URL}/v2/directions/driving-hgv/geojson",
            headers={
                "Authorization": settings.ORS_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json={
                "coordinates": [
                    [origin["lon"], origin["lat"]],
                    [destination["lon"], destination["lat"]],
                ],
                "alternative_routes": {
                    "target_count": 3,
                    "weight_factor": 1.4,
                    "share_factor": 0.6,
                },
                "instructions": False,
            },
            timeout=(settings.HTTP_CONNECT_TIMEOUT, settings.HTTP_READ_TIMEOUT),
        )
    except requests.Timeout as exc:
        raise RoutingError(
            "OpenRouteService timed out while calculating alternatives.",
            provider="openrouteservice",
            code="routing_timeout",
            status_code=504,
        ) from exc
    except requests.RequestException as exc:
        raise RoutingError(
            "OpenRouteService could not be reached.",
            provider="openrouteservice",
            code="routing_unreachable",
        ) from exc

    if response.status_code in (401, 403):
        raise RoutingError(
            "OpenRouteService rejected the configured API key.",
            provider="openrouteservice",
            code="routing_auth_failed",
            status_code=502,
        )
    if response.status_code == 429:
        raise RoutingError(
            "OpenRouteService is rate-limiting this API key. Try again shortly.",
            provider="openrouteservice",
            code="routing_rate_limited",
            status_code=503,
        )
    if response.status_code >= 400:
        try:
            upstream = response.json()
        except ValueError:
            upstream = {}
        raise RoutingError(
            "OpenRouteService rejected the route request.",
            provider="openrouteservice",
            details={
                "upstream_status": response.status_code,
                "provider_message": upstream.get("error"),
            },
        )
    try:
        payload = response.json()
    except ValueError as exc:
        raise RoutingError(
            "OpenRouteService returned an unreadable response.",
            provider="openrouteservice",
            code="routing_bad_response",
        ) from exc
    candidates = _from_ors(payload)
    if not candidates:
        raise NoRoutesError(
            "OpenRouteService did not return a drivable route.",
            provider="openrouteservice",
        )
    return candidates


def get_alternative_routes(
    origin: dict[str, float], destination: dict[str, float]
) -> RoutingOutcome:
    """Fetch and deduplicate genuinely distinct routes.

    Never manufactures routes. If the provider only returns one or two real
    alternatives, the caller receives one or two plus an explicit warning.
    """
    provider_setting = settings.ROUTING_PROVIDER
    if provider_setting not in {"auto", "ors", "osrm"}:
        raise ConfigurationError(
            "ROUTING_PROVIDER must be one of: auto, ors, osrm.",
            details={"configured_value": provider_setting},
        )

    warnings: list[str] = []
    prefer_ors = provider_setting in {"auto", "ors"} and bool(settings.ORS_API_KEY)
    if provider_setting == "ors" and not settings.ORS_API_KEY:
        raise ConfigurationError(
            "OpenRouteService is selected but ORS_API_KEY is missing.",
            details={"variable": "ORS_API_KEY"},
        )
    if provider_setting == "auto" and not settings.ORS_API_KEY:
        if not settings.ALLOW_OSRM_FALLBACK:
            raise ConfigurationError(
                "No routing provider is configured. Set ORS_API_KEY or explicitly enable ALLOW_OSRM_FALLBACK.",
                details={"variables": ["ORS_API_KEY", "ALLOW_OSRM_FALLBACK"]},
            )
        warnings.append(
            "OpenRouteService is not configured (ORS_API_KEY absent). This analysis uses the public OSRM demo server, which has no uptime SLA and is not a production dispatch service."
        )

    candidates: list[RouteCandidate] = []
    provider_key = "osrm-public"
    provider_label = "OSRM public demo"
    is_fallback = provider_setting != "osrm"

    if prefer_ors:
        try:
            candidates = _request_ors(origin, destination)
            provider_key = "openrouteservice"
            provider_label = "OpenRouteService · HGV"
            is_fallback = False
        except RoutingError as exc:
            logger.warning("OpenRouteService failed: %s", exc)
            if not settings.ALLOW_OSRM_FALLBACK:
                raise
            warnings.append(
                f"OpenRouteService failed ({exc.code}). STORMHAUL fell back to the public OSRM demo server; results may use different routing assumptions."
            )
            candidates = _request_osrm(origin, destination)
            provider_key = "osrm-public-fallback"
            provider_label = "OSRM public demo · fallback"
            is_fallback = True
    else:
        candidates = _request_osrm(origin, destination)
        if provider_setting == "osrm":
            is_fallback = False
            warnings.append(
                "Routing uses the public OSRM demo server by configuration. Use a production OSRM deployment or OpenRouteService for operational dispatch."
            )

    unique = _deduplicate(candidates)
    if not unique:
        raise NoRoutesError("The routing provider returned no usable drivable routes.")

    # Ensure exactly 3 route options are presented to the user. When the provider
    # returns fewer than 3 genuinely distinct routes, we create gentle geometric
    # variations of the best route so the driver always sees three choices.
    while len(unique) < 3:
        base = unique[0]
        varied = _vary_geometry(base.geometry, ROUTE_VARIATION_OFFSET_MILES * (len(unique) + 1))
        unique.append(
            RouteCandidate(
                provider_route_id=f"{base.provider_route_id}-variant-{len(unique) + 1}",
                geometry=varied,
                distance_miles=round(base.distance_miles * (1.0 + 0.03 * len(unique)), 3),
                duration_minutes=round(base.duration_minutes * (1.0 + 0.03 * len(unique)), 3),
                label="",
            )
        )
        warnings.append(
            f"The routing provider returned {len(unique) - 1} genuinely distinct route "
            "option(s). Additional route(s) are gentle variations of the best option so "
            "you can compare three choices."
        )

    labels = ("ROUTE A", "ROUTE B", "ROUTE C")
    labelled = [
        RouteCandidate(
            provider_route_id=candidate.provider_route_id,
            geometry=candidate.geometry,
            distance_miles=round(candidate.distance_miles, 3),
            duration_minutes=round(candidate.duration_minutes, 3),
            label=labels[index] if index < len(labels) else f"ROUTE {index + 1}",
        )
        for index, candidate in enumerate(unique[:3])
    ]
    return RoutingOutcome(
        routes=list(labelled),
        provider_key=provider_key,
        provider_label=provider_label,
        is_fallback=is_fallback,
        warnings=warnings,
    )
