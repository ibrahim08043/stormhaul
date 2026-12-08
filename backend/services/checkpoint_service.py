"""Route geometry sampling, checkpoint generation, and ETA interpolation."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Iterable, Sequence

from services.errors import AnalysisValidationError

EARTH_RADIUS_MILES = 3958.7613
EPSILON = 1e-9


@dataclass(frozen=True)
class GeometryPoint:
    lat: float
    lon: float


@dataclass(frozen=True)
class RoutePosition:
    lat: float
    lon: float
    distance_miles: float
    bearing_degrees: float


@dataclass(frozen=True)
class GeoCheckpoint:
    sequence: int
    lat: float
    lon: float
    distance_miles: float
    represented_miles: float
    eta: datetime


@dataclass(frozen=True)
class CorridorPoint:
    lat: float
    lon: float
    route_distance_miles: float
    cross_offset_miles: float


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in statute miles."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    return EARTH_RADIUS_MILES * 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def initial_bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_lambda = math.radians(lon2 - lon1)
    y = math.sin(d_lambda) * math.cos(phi2)
    x = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(d_lambda)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def destination_point(
    lat: float, lon: float, bearing_degrees: float, distance_miles: float
) -> tuple[float, float]:
    """Return a point offset from a coordinate along a bearing."""
    if abs(distance_miles) < EPSILON:
        return lat, lon
    angular = distance_miles / EARTH_RADIUS_MILES
    bearing = math.radians(bearing_degrees)
    phi1, lambda1 = math.radians(lat), math.radians(lon)
    sin_phi2 = math.sin(phi1) * math.cos(angular) + math.cos(phi1) * math.sin(
        angular
    ) * math.cos(bearing)
    phi2 = math.asin(max(-1.0, min(1.0, sin_phi2)))
    lambda2 = lambda1 + math.atan2(
        math.sin(bearing) * math.sin(angular) * math.cos(phi1),
        math.cos(angular) - math.sin(phi1) * sin_phi2,
    )
    lon2 = (math.degrees(lambda2) + 540.0) % 360.0 - 180.0
    return math.degrees(phi2), lon2


def geometry_coordinates(geometry: dict | None) -> list[tuple[float, float]]:
    """Extract and validate a GeoJSON line as (lat, lon) tuples."""
    if not geometry or geometry.get("type") not in {"LineString", "MultiLineString"}:
        raise AnalysisValidationError("Route geometry is missing or invalid.")
    raw: list = []
    if geometry.get("type") == "LineString":
        raw = list(geometry.get("coordinates") or [])
    else:
        for line in geometry.get("coordinates") or []:
            raw.extend(list(line or []))

    coordinates: list[tuple[float, float]] = []
    for item in raw:
        if not isinstance(item, (list, tuple)) or len(item) < 2:
            continue
        try:
            lon, lat = float(item[0]), float(item[1])
        except (TypeError, ValueError):
            continue
        if not (math.isfinite(lat) and math.isfinite(lon)):
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        if coordinates and haversine_miles(coordinates[-1][0], coordinates[-1][1], lat, lon) < 0.001:
            continue
        coordinates.append((lat, lon))
    if len(coordinates) < 2:
        raise AnalysisValidationError("Route geometry contains too few valid coordinates.")
    return coordinates


def geometry_length_miles(coordinates: Sequence[tuple[float, float]]) -> float:
    return sum(
        haversine_miles(coordinates[i][0], coordinates[i][1], coordinates[i + 1][0], coordinates[i + 1][1])
        for i in range(len(coordinates) - 1)
    )


def _locate_by_geometry_distance(
    coordinates: Sequence[tuple[float, float]], target_miles: float
) -> RoutePosition:
    if target_miles <= 0:
        start_bearing = initial_bearing(
            coordinates[0][0], coordinates[0][1], coordinates[1][0], coordinates[1][1]
        )
        return RoutePosition(coordinates[0][0], coordinates[0][1], 0.0, start_bearing)

    travelled = 0.0
    for index in range(len(coordinates) - 1):
        a_lat, a_lon = coordinates[index]
        b_lat, b_lon = coordinates[index + 1]
        segment = haversine_miles(a_lat, a_lon, b_lat, b_lon)
        if segment <= EPSILON:
            continue
        if travelled + segment >= target_miles or index == len(coordinates) - 2:
            remaining = max(0.0, min(segment, target_miles - travelled))
            fraction = remaining / segment
            lat = a_lat + (b_lat - a_lat) * fraction
            lon = a_lon + (b_lon - a_lon) * fraction
            # Dateline crossings are rare in road routes, but handle longitude
            # interpolation without wrapping through zero.
            if abs(b_lon - a_lon) > 180:
                adjusted_b = b_lon + (360 if b_lon < a_lon else -360)
                lon = a_lon + (adjusted_b - a_lon) * fraction
                lon = (lon + 540.0) % 360.0 - 180.0
            return RoutePosition(
                lat=lat,
                lon=lon,
                distance_miles=travelled + remaining,
                bearing_degrees=initial_bearing(a_lat, a_lon, b_lat, b_lon),
            )
        travelled += segment

    last = coordinates[-1]
    return RoutePosition(last[0], last[1], travelled, 0.0)


def _target_distances(total_miles: float, interval_miles: float) -> list[float]:
    if interval_miles <= 0:
        raise ValueError("interval_miles must be positive")
    targets = [0.0]
    cursor = float(interval_miles)
    while cursor < total_miles - EPSILON:
        targets.append(round(cursor, 6))
        cursor += interval_miles
    if abs(targets[-1] - total_miles) > EPSILON:
        targets.append(round(total_miles, 6))
    return targets


def _represented_miles(targets: Sequence[float], total_miles: float) -> list[float]:
    result: list[float] = []
    last = len(targets) - 1
    for index, target in enumerate(targets):
        lower = 0.0 if index == 0 else (targets[index - 1] + target) / 2.0
        upper = total_miles if index == last else (target + targets[index + 1]) / 2.0
        result.append(max(0.0, upper - lower))
    return result


def generate_checkpoints(
    *,
    geometry: dict,
    total_distance_miles: float,
    duration_minutes: float,
    departure: datetime,
    interval_miles: int | float,
) -> list[GeoCheckpoint]:
    """Generate checkpoints along a route and ETA them proportionally.

    Provider-specific segment travel times are not used because OSRM and ORS
    can return different annotation formats; instead STORMHAUL uses the
    documented proportional-distance approximation. This distributes total
    travel duration evenly by route mile and is transparent in the API/docs.
    """
    if total_distance_miles <= 0:
        raise AnalysisValidationError("Routing provider returned a zero-distance route.")
    if duration_minutes <= 0:
        raise AnalysisValidationError("Routing provider returned a zero-duration route.")

    coordinates = geometry_coordinates(geometry)
    geometry_miles = geometry_length_miles(coordinates)
    if geometry_miles <= 0.01:
        raise AnalysisValidationError("Route geometry has no usable length.")

    targets = _target_distances(total_distance_miles, float(interval_miles))
    represented = _represented_miles(targets, total_distance_miles)
    checkpoints: list[GeoCheckpoint] = []

    for sequence, (target, represented_miles) in enumerate(zip(targets, represented), start=1):
        fraction = min(1.0, max(0.0, target / total_distance_miles))
        position = _locate_by_geometry_distance(coordinates, fraction * geometry_miles)
        eta = departure + timedelta(minutes=duration_minutes * fraction)
        checkpoints.append(
            GeoCheckpoint(
                sequence=sequence,
                lat=position.lat,
                lon=position.lon,
                distance_miles=target,
                represented_miles=represented_miles,
                eta=eta,
            )
        )
    return checkpoints


def corridor_grid_points(
    *,
    geometry: dict,
    spacing_miles: float = 20.0,
    cross_offsets_miles: Iterable[float] = (-18.0, 0.0, 18.0),
    max_points: int = 180,
) -> tuple[list[CorridorPoint], float]:
    """Generate actual sample coordinates around the route corridor.

    These are query locations, not interpolated weather values. Each returned
    point is later assigned a real Open-Meteo forecast. The visual layer may
    interpolate between these samples; its resolution limitation is documented.
    """
    coordinates = geometry_coordinates(geometry)
    length = geometry_length_miles(coordinates)
    offsets = tuple(float(value) for value in cross_offsets_miles)
    if not offsets:
        offsets = (0.0,)

    safety_spacing = max(2.0, float(spacing_miles))
    estimated = math.ceil(length / safety_spacing) + 1
    if estimated * len(offsets) > max_points:
        safety_spacing = max(
            safety_spacing,
            length / max(1.0, max_points / len(offsets) - 1.0),
        )

    route_distances: list[float] = []
    cursor = 0.0
    while cursor < length - EPSILON:
        route_distances.append(cursor)
        cursor += safety_spacing
    route_distances.append(length)

    points: list[CorridorPoint] = []
    seen: set[tuple[float, float]] = set()
    for route_distance in route_distances:
        position = _locate_by_geometry_distance(coordinates, route_distance)
        for offset in offsets:
            lat, lon = destination_point(
                position.lat, position.lon, position.bearing_degrees + 90.0, offset
            )
            key = (round(lat, 4), round(lon, 4))
            if key in seen:
                continue
            seen.add(key)
            points.append(
                CorridorPoint(
                    lat=round(lat, 5),
                    lon=round(lon, 5),
                    route_distance_miles=round(route_distance, 2),
                    cross_offset_miles=offset,
                )
            )
            if len(points) >= max_points:
                return points, safety_spacing
    return points, safety_spacing
