from __future__ import annotations

from datetime import datetime, timezone

from django.conf import settings
from django.db.models import F, Q, Sum
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.risk_engine.constants import RiskLevel
from services.analysis_service import RouteAnalysisCommand, analyze_and_persist

from .models import RouteAnalysis, RouteOption, WeatherCheckpoint
from .serializers import (
    RouteAnalysisDetailSerializer,
    RouteAnalyzeInputSerializer,
    RecentRouteAnalysisSerializer,
    WeatherCheckpointSerializer,
)


class _PaginationSerializer(serializers.Serializer):
    limit = serializers.IntegerField(min_value=1, max_value=50, required=False)
    offset = serializers.IntegerField(min_value=0, required=False)


def _analysis_queryset():
    return RouteAnalysis.objects.select_related("recommended_route").prefetch_related(
        "routes__checkpoints"
    )


def _detail_analysis(analysis_id) -> RouteAnalysis:
    return get_object_or_404(_analysis_queryset(), pk=analysis_id)


class RouteAnalyzeView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "analyze"

    def post(self, request):
        input_serializer = RouteAnalyzeInputSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)
        data = input_serializer.validated_data
        origin = data["origin"]
        destination = data["destination"]
        analysis = analyze_and_persist(
            RouteAnalysisCommand(
                origin_name=origin["name"],
                origin_lat=origin["lat"],
                origin_lon=origin["lon"],
                destination_name=destination["name"],
                destination_lat=destination["lat"],
                destination_lon=destination["lon"],
                departure_datetime=data["departure_datetime"],
                load_weight_lbs=data["load_weight_lbs"],
                checkpoint_interval_miles=data["checkpoint_interval_miles"],
            )
        )
        fresh = _detail_analysis(analysis.id)
        return Response(
            RouteAnalysisDetailSerializer(fresh, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class RouteAnalysisDetailView(APIView):
    def get(self, request, analysis_id):
        analysis = _detail_analysis(analysis_id)
        return Response(
            RouteAnalysisDetailSerializer(analysis, context={"request": request}).data
        )


class RouteAnalysisListView(APIView):
    def get(self, request):
        pagination = _PaginationSerializer(data=request.query_params)
        pagination.is_valid(raise_exception=True)
        limit = pagination.validated_data.get("limit", settings.API_PAGE_SIZE)
        offset = pagination.validated_data.get("offset", 0)
        queryset = RouteAnalysis.objects.prefetch_related("routes").order_by("-created_at")
        total = queryset.count()
        items = queryset[offset : offset + limit]
        return Response(
            {
                "count": total,
                "limit": limit,
                "offset": offset,
                "results": RecentRouteAnalysisSerializer(items, many=True).data,
            }
        )


class RouteCheckpointsView(APIView):
    def get(self, request, analysis_id):
        analysis = _detail_analysis(analysis_id)
        route_id = request.query_params.get("route_id")
        routes = list(analysis.routes.all())
        if route_id:
            routes = [
                route
                for route in routes
                if str(route.id) == str(route_id)
            ]
            if not routes:
                get_object_or_404(RouteOption, analysis=analysis, pk=route_id)
        payload = []
        for route in routes:
            payload.append(
                {
                    "route_id": str(route.id),
                    "route_label": route.label,
                    "checkpoint_count": route.checkpoint_count,
                    "checkpoints": WeatherCheckpointSerializer(
                        route.checkpoints.all(), many=True
                    ).data,
                }
            )
        return Response(
            {
                "analysis_id": str(analysis.id),
                "routes": payload,
                "total_checkpoints": sum(item["checkpoint_count"] for item in payload),
            }
        )


class DashboardView(APIView):
    """Operational stats are computed from persisted analyses only."""

    def get(self, _request):
        total_analyses = RouteAnalysis.objects.count()
        total_routes = RouteOption.objects.count()
        severe_routes = RouteOption.objects.filter(
            Q(severe_miles__gt=0.001) | Q(no_travel_miles__gt=0.001)
        ).count()
        no_travel_routes = RouteOption.objects.filter(no_travel_miles__gt=0.001).count()

        weighted = RouteOption.objects.filter(average_risk_score__isnull=False).aggregate(
            weighted_score=Sum(F("average_risk_score") * F("distance_miles")),
            weighted_miles=Sum("distance_miles"),
        )
        weighted_score = weighted["weighted_score"]
        weighted_miles = weighted["weighted_miles"]
        average_route_risk = (
            round(float(weighted_score) / float(weighted_miles), 2)
            if weighted_score is not None and weighted_miles
            else None
        )

        recent_analysis_ids = list(
            RouteAnalysis.objects.order_by("-created_at").values_list("id", flat=True)[:20]
        )
        alert_queryset = (
            WeatherCheckpoint.objects.filter(
                route__analysis_id__in=recent_analysis_ids,
                load_adjusted_risk__in=[RiskLevel.SEVERE, RiskLevel.NO_TRAVEL],
            )
            .select_related("route", "route__analysis")
            .order_by("-route__analysis__created_at", "route__sequence", "sequence")
        )
        active_alert_count = alert_queryset.count()
        alerts = [
            {
                "checkpoint_id": str(checkpoint.id),
                "analysis_id": str(checkpoint.route.analysis_id),
                "route_id": str(checkpoint.route_id),
                "route_label": checkpoint.route.label,
                "origin_name": checkpoint.route.analysis.origin_name,
                "destination_name": checkpoint.route.analysis.destination_name,
                "sequence": checkpoint.sequence,
                "distance_miles": round(checkpoint.distance_miles, 1),
                "eta": checkpoint.eta,
                "risk": checkpoint.load_adjusted_risk,
                "wind_mph": checkpoint.wind_mph,
                "rain_in_hr": checkpoint.rain_in_hr,
                "snow_in_hr": checkpoint.snow_in_hr,
            }
            for checkpoint in alert_queryset[:6]
        ]

        recent_analyses = _analysis_queryset().order_by("-created_at")[:6]
        risk_totals = RouteOption.objects.filter(
            analysis_id__in=recent_analysis_ids
        ).aggregate(
            low=Sum("low_miles"),
            moderate=Sum("moderate_miles"),
            high=Sum("high_miles"),
            severe=Sum("severe_miles"),
            no_travel=Sum("no_travel_miles"),
            unknown=Sum("unknown_miles"),
        )
        recent_count = min(20, total_analyses)

        return Response(
            {
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "stats": {
                    "total_analyses": total_analyses,
                    "total_routes_scored": total_routes,
                    "severe_weather_routes": severe_routes,
                    "no_travel_routes": no_travel_routes,
                    "average_route_risk": average_route_risk,
                    "active_weather_alerts": active_alert_count,
                },
                "risk_mileage": {
                    "scope": f"Latest {recent_count} analyses" if recent_count else "No analyses yet",
                    "low": round(float(risk_totals["low"] or 0), 1),
                    "moderate": round(float(risk_totals["moderate"] or 0), 1),
                    "high": round(float(risk_totals["high"] or 0), 1),
                    "severe": round(float(risk_totals["severe"] or 0), 1),
                    "no_travel": round(float(risk_totals["no_travel"] or 0), 1),
                    "unknown": round(float(risk_totals["unknown"] or 0), 1),
                },
                "alerts_scope": "Severe or no-travel checkpoints within the latest 20 analyses",
                "alerts": alerts,
                "recent_analyses": RecentRouteAnalysisSerializer(recent_analyses, many=True).data,
            }
        )
