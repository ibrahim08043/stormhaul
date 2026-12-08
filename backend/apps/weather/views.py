from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.trips.models import RouteAnalysis, RouteOption
from services.weather_map_service import SNAPSHOT_MAX_HOURS, build_forecast_snapshot


class WeatherSnapshotQuerySerializer(serializers.Serializer):
    hour = serializers.IntegerField(
        min_value=0, max_value=SNAPSHOT_MAX_HOURS, required=False, default=0
    )
    route_id = serializers.UUIDField(required=False)


class RouteWeatherView(APIView):
    def get(self, request, analysis_id):
        query = WeatherSnapshotQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        analysis = get_object_or_404(RouteAnalysis, pk=analysis_id)
        route_id = query.validated_data.get("route_id")
        if route_id:
            route = get_object_or_404(
                RouteOption.objects.prefetch_related("checkpoints"),
                analysis=analysis,
                pk=route_id,
            )
        else:
            if not analysis.recommended_route_id:
                get_object_or_404(RouteOption, analysis=analysis)
            route = get_object_or_404(
                RouteOption.objects.prefetch_related("checkpoints"),
                analysis=analysis,
                pk=analysis.recommended_route_id,
            )
        payload = build_forecast_snapshot(
            analysis=analysis,
            route=route,
            hour=query.validated_data["hour"],
        )
        return Response(payload)
