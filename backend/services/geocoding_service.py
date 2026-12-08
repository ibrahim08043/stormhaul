"""OpenStreetMap Nominatim geocoding with caching and polite rate limiting."""

from __future__ import annotations

import hashlib
import logging
import threading
import time
from dataclasses import asdict, dataclass
from typing import Any

import requests
from django.conf import settings
from django.core.cache import cache

from services.errors import GeocodingError

logger = logging.getLogger("stormhaul.geocoding")
_rate_lock = threading.Lock()
_last_request_at = 0.0


@dataclass(frozen=True)
class GeocodeResult:
    place_id: str
    display_name: str
    primary_name: str
    secondary_name: str
    lat: float
    lon: float
    category: str
    place_type: str
    country_code: str

    def as_dict(self) -> dict[str, Any]:
        return asdict(self)


def _wait_for_nominatim_slot() -> None:
    global _last_request_at
    minimum = max(0.0, settings.NOMINATIM_MIN_INTERVAL_SECONDS)
    with _rate_lock:
        elapsed = time.monotonic() - _last_request_at
        if elapsed < minimum:
            time.sleep(minimum - elapsed)
        _last_request_at = time.monotonic()


def _cache_key(query: str, limit: int) -> str:
    digest = hashlib.sha256(f"{query.lower().strip()}|{limit}".encode()).hexdigest()
    return f"stormhaul:geocode:v1:{digest}"


def _split_display_name(display_name: str) -> tuple[str, str]:
    parts = [part.strip() for part in display_name.split(",") if part.strip()]
    if not parts:
        return display_name, ""
    if len(parts) == 1:
        return parts[0], ""
    return parts[0], ", ".join(parts[1:])


def _parse_result(item: dict[str, Any]) -> GeocodeResult | None:
    try:
        lat = float(item["lat"])
        lon = float(item["lon"])
    except (KeyError, TypeError, ValueError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    display_name = str(item.get("display_name") or "").strip()
    if not display_name:
        return None
    primary, secondary = _split_display_name(display_name)
    address = item.get("address") if isinstance(item.get("address"), dict) else {}
    return GeocodeResult(
        place_id=str(item.get("place_id") or f"{lat:.5f},{lon:.5f}"),
        display_name=display_name,
        primary_name=str(address.get("name") or primary),
        secondary_name=secondary,
        lat=lat,
        lon=lon,
        category=str(item.get("category") or "place"),
        place_type=str(item.get("type") or "location"),
        country_code=str(item.get("country_code") or "").upper(),
    )


def search_locations(query: str, *, limit: int = 5) -> list[GeocodeResult]:
    normalized = " ".join(query.strip().split())
    if len(normalized) < 2:
        return []
    limit = max(1, min(int(limit), 8))
    cache_key = _cache_key(normalized, limit)
    cached = cache.get(cache_key)
    if cached is not None:
        return [GeocodeResult(**item) for item in cached]

    params: dict[str, Any] = {
        "format": "jsonv2",
        "q": normalized,
        "limit": limit,
        "addressdetails": 1,
        "dedupe": 1,
        "accept-language": "en",
    }
    if settings.GEOCODING_COUNTRY_CODES:
        params["countrycodes"] = settings.GEOCODING_COUNTRY_CODES

    _wait_for_nominatim_slot()
    try:
        response = requests.get(
            f"{settings.NOMINATIM_BASE_URL}/search",
            params=params,
            headers={
                "User-Agent": settings.NOMINATIM_USER_AGENT,
                "Accept": "application/json",
            },
            timeout=(settings.HTTP_CONNECT_TIMEOUT, settings.HTTP_READ_TIMEOUT),
        )
    except requests.Timeout as exc:
        raise GeocodingError(
            "Location search timed out. Check your connection and try again.",
            provider="nominatim",
            code="geocoding_timeout",
            status_code=504,
        ) from exc
    except requests.RequestException as exc:
        raise GeocodingError(
            "Location search could not reach OpenStreetMap Nominatim.",
            provider="nominatim",
            code="geocoding_unreachable",
        ) from exc

    if response.status_code == 429:
        raise GeocodingError(
            "Location search is rate-limited by the provider. Wait a moment and retry.",
            provider="nominatim",
            code="geocoding_rate_limited",
            status_code=503,
        )
    if response.status_code >= 400:
        logger.warning("Nominatim returned HTTP %s", response.status_code)
        raise GeocodingError(
            "Location search is temporarily unavailable.",
            provider="nominatim",
            details={"upstream_status": response.status_code},
        )

    try:
        payload = response.json()
    except ValueError as exc:
        raise GeocodingError(
            "Location search returned an unreadable response.",
            provider="nominatim",
            code="geocoding_bad_response",
        ) from exc

    if not isinstance(payload, list):
        raise GeocodingError(
            "Location search returned an unexpected response.",
            provider="nominatim",
            code="geocoding_bad_response",
        )

    results = [parsed for item in payload if isinstance(item, dict) if (parsed := _parse_result(item))]
    cache.set(
        cache_key,
        [result.as_dict() for result in results],
        timeout=settings.GEOCODING_CACHE_SECONDS,
    )
    return results
