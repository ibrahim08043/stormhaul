"""Open-Meteo forecast integration with batching, unit normalization, and caching."""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Iterable, Sequence

import requests
from django.conf import settings
from django.core.cache import cache

from services.errors import WeatherError

logger = logging.getLogger("stormhaul.weather")

HOURLY_VARIABLES = ("wind_speed_10m", "precipitation", "rain", "snowfall")
BATCH_SIZE = 20
MILES_PER_KM = 0.621371
INCHES_PER_MM = 1.0 / 25.4
INCHES_PER_CM = 1.0 / 2.54


@dataclass(frozen=True)
class HourlyWeather:
    time: datetime
    wind_mph: float | None
    rain_in_hr: float | None
    snow_in_hr: float | None
    precipitation_in_hr: float | None


@dataclass(frozen=True)
class WeatherRequest:
    key: str
    lat: float
    lon: float
    target_time: datetime


@dataclass(frozen=True)
class WeatherSample:
    key: str
    requested_time: datetime
    forecast_time: datetime | None
    wind_mph: float | None
    rain_in_hr: float | None
    snow_in_hr: float | None
    precipitation_in_hr: float | None
    available: bool

    def as_dict(self) -> dict[str, Any]:
        return {
            "requested_time": self.requested_time.isoformat(),
            "forecast_time": self.forecast_time.isoformat() if self.forecast_time else None,
            "wind_mph": self.wind_mph,
            "rain_in_hr": self.rain_in_hr,
            "snow_in_hr": self.snow_in_hr,
            "precipitation_in_hr": self.precipitation_in_hr,
            "available": self.available,
        }


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _coordinate_key(lat: float, lon: float) -> str:
    return f"{lat:.4f},{lon:.4f}"


def _cache_key(lat: float, lon: float, start_date: date, end_date: date) -> str:
    return f"stormhaul:weather:v2:{lat:.4f}:{lon:.4f}:{start_date}:{end_date}"


def _safe_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(numeric):
        return None
    return max(0.0, numeric)


def _wind_to_mph(value: Any, unit: str) -> float | None:
    numeric = _safe_float(value)
    if numeric is None:
        return None
    normalized = unit.strip().lower()
    if normalized in {"mp/h", "mph"}:
        return round(numeric, 2)
    if normalized in {"km/h", "kph"}:
        return round(numeric * MILES_PER_KM, 2)
    if normalized in {"m/s", "ms"}:
        return round(numeric * 2.236936, 2)
    if normalized in {"kn", "knots"}:
        return round(numeric * 1.150779, 2)
    raise ValueError(f"Unsupported wind speed unit: {unit}")


def _depth_to_inches(value: Any, unit: str) -> float | None:
    numeric = _safe_float(value)
    if numeric is None:
        return None
    normalized = unit.strip().lower()
    if normalized in {"inch", "inches", "in"}:
        return round(numeric, 4)
    if normalized in {"mm", "millimeter"}:
        return round(numeric * INCHES_PER_MM, 4)
    if normalized in {"cm", "centimeter"}:
        return round(numeric * INCHES_PER_CM, 4)
    raise ValueError(f"Unsupported precipitation unit: {unit}")


def _parse_utc_hour(value: str) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    return _utc(parsed)


def _parse_location_hourly(location: dict[str, Any]) -> list[HourlyWeather]:
    hourly = location.get("hourly")
    units = location.get("hourly_units") or {}
    if not isinstance(hourly, dict):
        return []
    times = hourly.get("time") or []
    if not isinstance(times, list):
        return []

    wind_unit = str(units.get("wind_speed_10m") or "km/h")
    precip_unit = str(units.get("precipitation") or "mm")
    rain_unit = str(units.get("rain") or precip_unit)
    snow_unit = str(units.get("snowfall") or precip_unit)

    def value_at(variable: str, index: int) -> Any:
        values = hourly.get(variable)
        if not isinstance(values, list) or index >= len(values):
            return None
        return values[index]

    result: list[HourlyWeather] = []
    for index, raw_time in enumerate(times):
        parsed_time = _parse_utc_hour(raw_time)
        if parsed_time is None:
            continue
        try:
            wind = _wind_to_mph(value_at("wind_speed_10m", index), wind_unit)
            precipitation = _depth_to_inches(value_at("precipitation", index), precip_unit)
            rain = _depth_to_inches(value_at("rain", index), rain_unit)
            snow = _depth_to_inches(value_at("snowfall", index), snow_unit)
        except ValueError as exc:
            raise WeatherError(
                "The weather provider returned unsupported measurement units.",
                provider="open-meteo",
                code="weather_unit_error",
                details={"message": str(exc)},
            ) from exc
        result.append(
            HourlyWeather(
                time=parsed_time,
                wind_mph=wind,
                rain_in_hr=rain,
                snow_in_hr=snow,
                precipitation_in_hr=precipitation,
            )
        )
    result.sort(key=lambda item: item.time)
    return result


def _request_forecast_chunk(
    coordinates: Sequence[tuple[float, float]], start_date: date, end_date: date
) -> dict[str, list[HourlyWeather]]:
    latitudes = ",".join(f"{lat:.4f}" for lat, _ in coordinates)
    longitudes = ",".join(f"{lon:.4f}" for _, lon in coordinates)
    params = {
        "latitude": latitudes,
        "longitude": longitudes,
        "hourly": ",".join(HOURLY_VARIABLES),
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timezone": "GMT",
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
    }
    try:
        response = requests.get(
            f"{settings.OPEN_METEO_BASE_URL}/v1/forecast",
            params=params,
            headers={
                "Accept": "application/json",
                "User-Agent": "STORMHAUL/1.0 (weather intelligence; open-meteo.com)",
            },
            timeout=(settings.HTTP_CONNECT_TIMEOUT, settings.HTTP_READ_TIMEOUT),
        )
    except requests.Timeout as exc:
        raise WeatherError(
            "The weather forecast service timed out.",
            provider="open-meteo",
            code="weather_timeout",
            status_code=504,
        ) from exc
    except requests.RequestException as exc:
        raise WeatherError(
            "The weather forecast service could not be reached.",
            provider="open-meteo",
            code="weather_unreachable",
        ) from exc

    if response.status_code == 429:
        raise WeatherError(
            "The weather forecast service is rate-limiting requests. Try again shortly.",
            provider="open-meteo",
            code="weather_rate_limited",
            status_code=503,
        )
    if response.status_code >= 400:
        raise WeatherError(
            "The weather forecast service rejected the request.",
            provider="open-meteo",
            details={"upstream_status": response.status_code},
        )
    try:
        payload = response.json()
    except ValueError as exc:
        raise WeatherError(
            "The weather forecast service returned an unreadable response.",
            provider="open-meteo",
            code="weather_bad_response",
        ) from exc

    locations = payload if isinstance(payload, list) else [payload]
    if len(locations) != len(coordinates):
        logger.warning(
            "Open-Meteo returned %s locations for %s requested coordinates",
            len(locations),
            len(coordinates),
        )
    series: dict[str, list[HourlyWeather]] = {}
    for index, coordinate in enumerate(coordinates):
        if index >= len(locations) or not isinstance(locations[index], dict):
            series[_coordinate_key(*coordinate)] = []
            continue
        parsed = _parse_location_hourly(locations[index])
        key = _coordinate_key(*coordinate)
        series[key] = parsed
        cache.set(
            _cache_key(coordinate[0], coordinate[1], start_date, end_date),
            [
                {
                    "time": item.time.isoformat(),
                    "wind_mph": item.wind_mph,
                    "rain_in_hr": item.rain_in_hr,
                    "snow_in_hr": item.snow_in_hr,
                    "precipitation_in_hr": item.precipitation_in_hr,
                }
                for item in parsed
            ],
            timeout=settings.WEATHER_CACHE_SECONDS,
        )
    return series


def fetch_forecast_series(
    *,
    coordinates: Iterable[tuple[float, float]],
    start: datetime,
    end: datetime,
) -> tuple[dict[str, list[HourlyWeather]], date | None]:
    """Fetch hourly forecast series for many coordinates using batched requests.

    Returns a mapping keyed by rounded coordinate and the last date for which
    the provider can supply data. Targets after that horizon are intentionally
    reported as unavailable; no synthetic forecast is generated.
    """
    start = _utc(start)
    end = _utc(end)
    if end < start:
        start, end = end, start

    today = datetime.now(timezone.utc).date()
    horizon = today + timedelta(days=max(1, settings.WEATHER_FORECAST_DAYS) - 1)
    requested_start = start.date()
    requested_end = end.date()
    if requested_start > horizon:
        return {}, horizon
    effective_end = min(requested_end, horizon)
    # Include a small forward pad when an ETA is close to midnight so nearest
    # hour matching can select the first hour of the following day.
    if effective_end < horizon and (
        requested_end > effective_end or end.timetz().replace(tzinfo=None) >= time(23, 1)
    ):
        effective_end = min(horizon, effective_end + timedelta(days=1))

    unique_coordinates: list[tuple[float, float]] = []
    seen: set[str] = set()
    for lat, lon in coordinates:
        key = _coordinate_key(float(lat), float(lon))
        if key not in seen:
            seen.add(key)
            unique_coordinates.append((float(lat), float(lon)))
    if not unique_coordinates:
        return {}, horizon

    result: dict[str, list[HourlyWeather]] = {}
    missing: list[tuple[float, float]] = []
    for lat, lon in unique_coordinates:
        cached = cache.get(_cache_key(lat, lon, requested_start, effective_end))
        if cached is None:
            missing.append((lat, lon))
            continue
        result[_coordinate_key(lat, lon)] = [
            HourlyWeather(
                time=datetime.fromisoformat(item["time"]).astimezone(timezone.utc),
                wind_mph=item["wind_mph"],
                rain_in_hr=item["rain_in_hr"],
                snow_in_hr=item["snow_in_hr"],
                precipitation_in_hr=item["precipitation_in_hr"],
            )
            for item in cached
        ]

    for offset in range(0, len(missing), BATCH_SIZE):
        chunk = missing[offset : offset + BATCH_SIZE]
        # Reuse per-coordinate caching under the exact request window.
        fresh = _request_forecast_chunk(chunk, requested_start, effective_end)
        result.update(fresh)

    return result, horizon


def select_nearest_forecast(
    series: Sequence[HourlyWeather],
    target_time: datetime,
    *,
    tolerance_minutes: int | None = None,
) -> HourlyWeather | None:
    if not series:
        return None
    target = _utc(target_time)
    tolerance = (
        settings.WEATHER_MATCH_TOLERANCE_MINUTES
        if tolerance_minutes is None
        else tolerance_minutes
    )
    nearest = min(series, key=lambda item: abs((item.time - target).total_seconds()))
    if abs((nearest.time - target).total_seconds()) > tolerance * 60:
        return None
    return nearest


def sample_weather_at_times(requests_list: Sequence[WeatherRequest]) -> dict[str, WeatherSample]:
    """Batch-sample forecasts at specific times for arbitrary coordinates.

    Used by the safety analysis: target times are checkpoint ETAs, not the
    request submission time.
    """
    if not requests_list:
        return {}
    start = min(item.target_time for item in requests_list) - timedelta(hours=1)
    end = max(item.target_time for item in requests_list) + timedelta(hours=1)
    series_by_coordinate, _ = fetch_forecast_series(
        coordinates=[(item.lat, item.lon) for item in requests_list],
        start=start,
        end=end,
    )
    samples: dict[str, WeatherSample] = {}
    for request in requests_list:
        series = series_by_coordinate.get(
            _coordinate_key(request.lat, request.lon), []
        )
        nearest = select_nearest_forecast(series, request.target_time)
        if nearest is None:
            samples[request.key] = WeatherSample(
                key=request.key,
                requested_time=_utc(request.target_time),
                forecast_time=None,
                wind_mph=None,
                rain_in_hr=None,
                snow_in_hr=None,
                precipitation_in_hr=None,
                available=False,
            )
            continue
        samples[request.key] = WeatherSample(
            key=request.key,
            requested_time=_utc(request.target_time),
            forecast_time=nearest.time,
            wind_mph=nearest.wind_mph,
            rain_in_hr=nearest.rain_in_hr,
            snow_in_hr=nearest.snow_in_hr,
            precipitation_in_hr=nearest.precipitation_in_hr,
            available=True,
        )
    return samples


def sample_series_at_absolute_time(
    series: Sequence[HourlyWeather], target: datetime
) -> WeatherSample:
    target = _utc(target)
    nearest = select_nearest_forecast(series, target)
    if nearest is None:
        return WeatherSample(
            key="",
            requested_time=target,
            forecast_time=None,
            wind_mph=None,
            rain_in_hr=None,
            snow_in_hr=None,
            precipitation_in_hr=None,
            available=False,
        )
    return WeatherSample(
        key="",
        requested_time=target,
        forecast_time=nearest.time,
        wind_mph=nearest.wind_mph,
        rain_in_hr=nearest.rain_in_hr,
        snow_in_hr=nearest.snow_in_hr,
        precipitation_in_hr=nearest.precipitation_in_hr,
        available=True,
    )
