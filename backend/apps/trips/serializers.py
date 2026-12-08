from __future__ import annotations

from datetime import timedelta, timezone as dt_timezone
from typing import Any

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from apps.risk_engine.constants import RISK_LEVELS, RISK_ORDER
from apps.trips.models import RouteAnalysis, RouteOption, WeatherCheckpoint
from services.checkpoint_service import haversine_miles


def _round(value: float | None, places: int = 1) -> float | None:
    if value is None:
        return None
    return round(float(value), places)


class GeoLocationInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=300, trim_whitespace=True)
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)

    def validate_name(self, value: str) -> str:
        normalized = " ".join(value.split())
        if len(normalized) < 2:
            raise serializers.ValidationError("Enter a valid place name.")
        return normalized

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if abs(attrs["lat"]) < 0.0001 and abs(attrs["lon"]) < 0.0001:
            raise serializers.ValidationError(
                "The location resolved to null island (0,0). Choose a real location."
            )
        return attrs


class RouteAnalyzeInputSerializer(serializers.Serializer):
    origin = GeoLocationInputSerializer()
    destination = GeoLocationInputSerializer()
    departure_datetime = serializers.DateTimeField()
    load_weight_lbs = serializers.IntegerField(min_value=1, max_value=settings.MAX_LOAD_WEIGHT_LBS)
    checkpoint_interval_miles = serializers.ChoiceField(choices=(10, 25, 50), default=25)

    def validate_departure_datetime(self, value):
        if timezone.is_naive(value):
            value = timezone.make_aware(value, dt_timezone.utc)
        if value < timezone.now() - timedelta(minutes=2):
            raise serializers.ValidationError(
                "Departure must be now or in the future. Forecasts cannot be evaluated for a trip that has already left."
            )
        return value.astimezone(dt_timezone.utc)

    def validate_load_weight_lbs(self, value: int) -> int:
        if value <= 0:
            raise serializers.ValidationError("Load weight must be greater than zero.")
        if value > settings.MAX_LOAD_WEIGHT_LBS:
            raise serializers.ValidationError(
                f"Load weight above {settings.MAX_LOAD_WEIGHT_LBS:,} lb is outside STORMHAUL's supported envelope."
            )
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        origin = attrs["origin"]
        destination = attrs["destination"]
        distance = haversine_miles(origin["lat"], origin["lon"], destination["lat"], destination["lon"])
        if distance < 1.0:
            raise serializers.ValidationError(
                {"destination": "Origin and destination must be at least 1 mile apart."}
            )
        if distance > 8_500:
            raise serializers.ValidationError(
                {"destination": "This route exceeds the 8,500-mile analysis limit."}
            )
        attrs["estimated_direct_miles"] = round(distance, 1)
        return attrs


class WeatherCheckpointSerializer(serializers.ModelSerializer):
    coordinates = serializers.SerializerMethodField()
    risk_factors = serializers.SerializerMethodField()

    class Meta:
        model = WeatherCheckpoint
        fields = (
            "id",
            "sequence",
            "coordinates",
            "distance_miles",
            "represented_miles",
            "eta",
            "forecast_available",
            "forecast_time",
            "wind_mph",
            "rain_in_hr",
            "snow_in_hr",
            "precipitation_in_hr",
            "weather_risk",
            "load_adjusted_risk",
            "risk_factors",
            "load_adjustment",
            "missing_fields",
        )

    def get_coordinates(self, obj: WeatherCheckpoint) -> dict[str, float]:
        return {"lat": round(obj.lat, 6), "lon": round(obj.lon, 6)}

    def get_risk_factors(self, obj: WeatherCheckpoint) -> dict[str, str]:
        return {
            "wind": obj.wind_risk,
            "rain": obj.rain_risk,
            "snow": obj.snow_risk,
        }


class RouteOptionSerializer(serializers.ModelSerializer):
    risk = serializers.SerializerMethodField()
    status = serializers.CharField(source="recommendation_status", read_only=True)
    rank = serializers.SerializerMethodField()
    checkpoints = WeatherCheckpointSerializer(many=True, read_only=True)

    class Meta:
        model = RouteOption
        fields = (
            "id",
            "label",
            "sequence",
            "rank",
            "status",
            "is_recommended",
            "recommendation_reason",
            "distance_miles",
            "duration_minutes",
            "arrival_at",
            "geometry",
            "highest_risk",
            "risk",
            "checkpoint_count",
            "checkpoints",
        )

    def get_rank(self, obj: RouteOption) -> int | None:
        ranking = self.context.get("ranking") or []
        try:
            return ranking.index(str(obj.id)) + 1
        except ValueError:
            return obj.sequence

    def get_risk(self, obj: RouteOption) -> dict[str, Any]:
        return {
            "low_miles": _round(obj.low_miles, 2),
            "moderate_miles": _round(obj.moderate_miles, 2),
            "high_miles": _round(obj.high_miles, 2),
            "severe_miles": _round(obj.severe_miles, 2),
            "no_travel_miles": _round(obj.no_travel_miles, 2),
            "unknown_miles": _round(obj.unknown_miles, 2),
            "average_risk_score": _round(obj.average_risk_score, 2),
            "forecast_coverage_pct": _round(obj.forecast_coverage_pct, 1),
            "dangerous_checkpoint_count": obj.dangerous_checkpoint_count,
            "severe_checkpoint_count": obj.severe_checkpoint_count,
            "no_travel_checkpoint_count": obj.no_travel_checkpoint_count,
            "checkpoint_count": obj.checkpoint_count,
            "highest_risk": obj.highest_risk,
        }


class RouteAnalysisDetailSerializer(serializers.ModelSerializer):
    origin = serializers.SerializerMethodField()
    destination = serializers.SerializerMethodField()
    provider = serializers.SerializerMethodField()
    recommendation = serializers.SerializerMethodField()
    summary = serializers.SerializerMethodField()
    routes = serializers.SerializerMethodField()
    warnings = serializers.JSONField(read_only=True)

    class Meta:
        model = RouteAnalysis
        fields = (
            "id",
            "created_at",
            "origin",
            "destination",
            "departure_datetime",
            "load_weight_lbs",
            "checkpoint_interval_miles",
            "provider",
            "recommendation",
            "summary",
            "warnings",
            "routes",
        )

    def get_origin(self, obj: RouteAnalysis) -> dict[str, Any]:
        return {
            "name": obj.origin_name,
            "lat": obj.origin_lat,
            "lon": obj.origin_lon,
        }

    def get_destination(self, obj: RouteAnalysis) -> dict[str, Any]:
        return {
            "name": obj.destination_name,
            "lat": obj.destination_lat,
            "lon": obj.destination_lon,
        }

    def get_provider(self, obj: RouteAnalysis) -> dict[str, Any]:
        return {
            "routing": obj.routing_provider,
            "routing_label": obj.routing_provider_label,
            "routing_fallback": obj.routing_fallback,
            "weather": obj.weather_provider,
        }

    def _route_objects(self, obj: RouteAnalysis) -> list[RouteOption]:
        routes = list(obj.routes.all())
        ranking = obj.ranking or []
        order = {str(route_id): index for index, route_id in enumerate(ranking)}

        def key(route: RouteOption) -> tuple[float, int]:
            return (order.get(str(route.id), 99 + route.sequence), route.sequence)

        return sorted(routes, key=key)

    def get_routes(self, obj: RouteAnalysis) -> list[dict[str, Any]]:
        routes = self._route_objects(obj)
        serializer = RouteOptionSerializer(
            routes,
            many=True,
            context={**self.context, "ranking": obj.ranking or []},
        )
        return serializer.data

    def get_recommendation(self, obj: RouteAnalysis) -> dict[str, Any]:
        routes = {str(route.id): route for route in obj.routes.all()}
        ranking = list(obj.ranking or [])
        if not ranking:
            ranking = [str(route.id) for route in sorted(routes.values(), key=lambda route: route.sequence)]
        ranking_payload = [
            {
                "route_id": route_id,
                "label": routes.get(route_id).label if route_id in routes else None,
                "rank": index + 1,
            }
            for index, route_id in enumerate(ranking)
        ]
        return {
            "route_id": str(obj.recommended_route_id) if obj.recommended_route_id else None,
            "ranked_route_ids": ranking,
            "ranking": ranking_payload,
            "explanation": obj.recommendation_explanation,
            "no_travel_warning": obj.no_travel_warning,
            "forecast_warning": obj.forecast_warning,
        }

    def get_summary(self, obj: RouteAnalysis) -> dict[str, Any]:
        routes = list(obj.routes.all())
        recommended = next((route for route in routes if route.is_recommended), None)
        if recommended is None and obj.recommended_route_id:
            recommended = next(
                (route for route in routes if route.id == obj.recommended_route_id), None
            )
        highest = "UNKNOWN"
        for route in routes:
            if RISK_ORDER.get(route.highest_risk, 0) > RISK_ORDER.get(highest, 0):
                highest = route.highest_risk
        return {
            "route_count": len(routes),
            "recommended_route_id": str(recommended.id) if recommended else None,
            "recommended_label": recommended.label if recommended else None,
            "recommended_distance_miles": _round(recommended.distance_miles, 1) if recommended else None,
            "recommended_duration_minutes": round(recommended.duration_minutes, 0) if recommended else None,
            "highest_risk": highest,
            "dangerous_route_count": sum(
                1 for route in routes if route.dangerous_checkpoint_count > 0
            ),
            "no_travel_route_count": sum(
                1 for route in routes if route.no_travel_checkpoint_count > 0
            ),
            "total_checkpoints": sum(route.checkpoint_count for route in routes),
            "all_routes_have_no_travel": bool(routes)
            and all(route.no_travel_checkpoint_count > 0 for route in routes),
        }


class RecentRouteAnalysisSerializer(serializers.ModelSerializer):
    origin = serializers.SerializerMethodField()
    destination = serializers.SerializerMethodField()
    route_count = serializers.SerializerMethodField()
    recommended_label = serializers.SerializerMethodField()
    recommended_route_id = serializers.SerializerMethodField()
    highest_risk = serializers.SerializerMethodField()
    average_risk_score = serializers.SerializerMethodField()
    no_travel_route_count = serializers.SerializerMethodField()
    forecast_coverage_pct = serializers.SerializerMethodField()

    class Meta:
        model = RouteAnalysis
        fields = (
            "id",
            "created_at",
            "origin",
            "destination",
            "departure_datetime",
            "load_weight_lbs",
            "checkpoint_interval_miles",
            "route_count",
            "recommended_label",
            "recommended_route_id",
            "highest_risk",
            "average_risk_score",
            "no_travel_route_count",
            "forecast_coverage_pct",
            "routing_provider_label",
        )

    def _routes(self, obj: RouteAnalysis) -> list[RouteOption]:
        return list(obj.routes.all())

    def get_origin(self, obj: RouteAnalysis) -> dict[str, Any]:
        return {"name": obj.origin_name, "lat": obj.origin_lat, "lon": obj.origin_lon}

    def get_destination(self, obj: RouteAnalysis) -> dict[str, Any]:
        return {
            "name": obj.destination_name,
            "lat": obj.destination_lat,
            "lon": obj.destination_lon,
        }

    def get_route_count(self, obj: RouteAnalysis) -> int:
        return len(self._routes(obj))

    def get_recommended_label(self, obj: RouteAnalysis) -> str | None:
        route = next((route for route in self._routes(obj) if route.is_recommended), None)
        return route.label if route else None

    def get_recommended_route_id(self, obj: RouteAnalysis) -> str | None:
        return str(obj.recommended_route_id) if obj.recommended_route_id else None

    def get_highest_risk(self, obj: RouteAnalysis) -> str:
        highest = "UNKNOWN"
        for route in self._routes(obj):
            if RISK_ORDER.get(route.highest_risk, 0) > RISK_ORDER.get(highest, 0):
                highest = route.highest_risk
        return highest

    def get_average_risk_score(self, obj: RouteAnalysis) -> float | None:
        routes = self._routes(obj)
        scored = [route.average_risk_score for route in routes if route.average_risk_score is not None]
        return round(sum(scored) / len(scored), 2) if scored else None

    def get_no_travel_route_count(self, obj: RouteAnalysis) -> int:
        return sum(1 for route in self._routes(obj) if route.no_travel_checkpoint_count > 0)

    def get_forecast_coverage_pct(self, obj: RouteAnalysis) -> float | None:
        routes = self._routes(obj)
        if not routes:
            return None
        return round(sum(route.forecast_coverage_pct for route in routes) / len(routes), 1)


class ForecastPreviewCheckpointSerializer(serializers.Serializer):
    """Output is assembled by the weather view from real forecast observations."""

    checkpoint_id = serializers.UUIDField()
    sequence = serializers.IntegerField()
    coordinates = serializers.DictField()
    eta = serializers.DateTimeField()
    forecast_time = serializers.DateTimeField(allow_null=True)
    available = serializers.BooleanField()
    wind_mph = serializers.FloatField(allow_null=True)
    rain_in_hr = serializers.FloatField(allow_null=True)
    snow_in_hr = serializers.FloatField(allow_null=True)
    weather_risk = serializers.CharField()
    load_adjusted_risk = serializers.CharField()
    wind_risk = serializers.CharField()
    rain_risk = serializers.CharField()
    snow_risk = serializers.CharField()
    missing_fields = serializers.ListField(child=serializers.CharField())


RISK_LEVEL_CHOICES = [level.value for level in RISK_LEVELS]
