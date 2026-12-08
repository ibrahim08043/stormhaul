from __future__ import annotations

import logging
from datetime import datetime, timezone

from django.conf import settings
from django.db import connection
from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from services.geocoding_service import search_locations

from .serializers import GeocodeQuerySerializer

logger = logging.getLogger("stormhaul.health")


class GeocodeSearchView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "geocode"

    def get(self, request):
        query = GeocodeQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        results = search_locations(
            query.validated_data["q"], limit=query.validated_data["limit"]
        )
        return Response(
            {
                "results": [result.as_dict() for result in results],
                "count": len(results),
                "provider": "OpenStreetMap Nominatim",
                "attribution": "© OpenStreetMap contributors, ODbL",
            }
        )


class HealthView(APIView):
    """Configuration-aware health endpoint. Never returns secret values."""

    def get(self, _request):
        db_ok = True
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except Exception:  # noqa: BLE001 - health must report, not raise
            db_ok = False
            logger.exception("Database health check failed")

        ors_configured = bool(settings.ORS_API_KEY)
        provider_setting = settings.ROUTING_PROVIDER
        if provider_setting == "osrm":
            # Explicit OSRM selection does not depend on the ORS fallback flag.
            routing_ready = True
            routing_mode = "osrm-public"
        elif provider_setting == "ors":
            routing_ready = ors_configured
            routing_mode = "openrouteservice" if ors_configured else "unconfigured"
        elif provider_setting == "auto":
            if ors_configured:
                routing_ready = True
                routing_mode = "openrouteservice"
            elif settings.ALLOW_OSRM_FALLBACK:
                routing_ready = True
                routing_mode = "osrm-public"
            else:
                routing_ready = False
                routing_mode = "unconfigured"
        else:
            routing_ready = False
            routing_mode = "unconfigured"

        geocoding_ready = bool(settings.NOMINATIM_USER_AGENT)

        overall = "ready"
        if not db_ok or not routing_ready or not geocoding_ready:
            overall = "not_ready"
        elif routing_mode == "osrm-public":
            overall = "degraded"

        payload = {
            "status": overall,
            "service": "stormhaul-api",
            "version": "1.0.0",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "checks": {
                "database": {
                    "status": "up" if db_ok else "down",
                    "engine": connection.vendor,
                },
                "routing": {
                    "status": "up" if routing_ready else "unconfigured",
                    "mode": routing_mode,
                    "openrouteservice_key_configured": ors_configured,
                    "public_fallback_allowed": settings.ALLOW_OSRM_FALLBACK,
                },
                "weather": {
                    "status": "up",
                    "provider": "Open-Meteo",
                    "forecast_days": settings.WEATHER_FORECAST_DAYS,
                    "api_key_required": False,
                },
                "geocoding": {
                    "status": "up" if geocoding_ready else "unconfigured",
                    "provider": "OpenStreetMap Nominatim",
                },
                "cache": {
                    "backend": "redis" if settings.REDIS_URL else "locmem",
                    "status": "up" if settings.REDIS_URL or settings.DEBUG else "local",
                },
            },
            "notes": [
                "The public OSRM demonstration server is suitable for development, not production dispatch.",
                "Open-Meteo forecasts are hourly and limited to a finite forecast horizon.",
            ],
        }
        http_status = (
            status.HTTP_503_SERVICE_UNAVAILABLE
            if overall == "not_ready"
            else status.HTTP_200_OK
        )
        return Response(payload, status=http_status)
