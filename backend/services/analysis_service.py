"""Orchestrates routing, ETA-based weather sampling, risk, and persistence."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from django.conf import settings
from django.db import transaction

from apps.risk_engine.engine import RiskAssessment, evaluate_weather_risk
from apps.trips.models import RouteAnalysis, RouteOption, WeatherCheckpoint
from services import routing_service
from services.checkpoint_service import GeoCheckpoint, generate_checkpoints
from services.errors import AnalysisValidationError, WeatherError
from services.recommendation_service import RouteRankingInput, recommend_routes
from services.risk_aggregation import CheckpointRisk, aggregate_checkpoint_risks
from services.weather_service import WeatherRequest, WeatherSample, sample_weather_at_times

logger = logging.getLogger("stormhaul.analysis")


@dataclass(frozen=True)
class RouteAnalysisCommand:
    origin_name: str
    origin_lat: float
    origin_lon: float
    destination_name: str
    destination_lat: float
    destination_lon: float
    departure_datetime: datetime
    load_weight_lbs: int
    checkpoint_interval_miles: int


@dataclass
class _RouteBuild:
    route_id: uuid.UUID
    label: str
    sequence: int
    provider_route_id: str
    geometry: dict[str, Any]
    distance_miles: float
    duration_minutes: float
    arrival_at: datetime
    checkpoints: list[GeoCheckpoint]
    assessments: list[RiskAssessment]
    samples: list[WeatherSample]
    aggregate: Any


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def analyze_and_persist(command: RouteAnalysisCommand) -> RouteAnalysis:
    departure = _utc(command.departure_datetime)
    origin = {"lat": command.origin_lat, "lon": command.origin_lon}
    destination = {"lat": command.destination_lat, "lon": command.destination_lon}

    outcome = routing_service.get_alternative_routes(origin, destination)
    builds: list[_RouteBuild] = []
    weather_requests: list[WeatherRequest] = []
    checkpoint_lookup: dict[str, tuple[_RouteBuild, GeoCheckpoint]] = {}

    for route_index, candidate in enumerate(outcome.routes):
        estimated_count = int(candidate.distance_miles // command.checkpoint_interval_miles) + 2
        if estimated_count > settings.MAX_ROUTE_CHECKPOINTS:
            raise AnalysisValidationError(
                f"This route would generate {estimated_count} checkpoints, above the "
                f"{settings.MAX_ROUTE_CHECKPOINTS} safety limit. Choose a 25 or 50-mile interval.",
                details={"suggested_interval_miles": 50},
            )
        built_checkpoints = generate_checkpoints(
            geometry=candidate.geometry,
            total_distance_miles=candidate.distance_miles,
            duration_minutes=candidate.duration_minutes,
            departure=departure,
            interval_miles=command.checkpoint_interval_miles,
        )
        route_id = uuid.uuid4()
        arrival_at = departure + timedelta(minutes=candidate.duration_minutes)
        build = _RouteBuild(
            route_id=route_id,
            label=candidate.label,
            sequence=route_index + 1,
            provider_route_id=candidate.provider_route_id,
            geometry=candidate.geometry,
            distance_miles=candidate.distance_miles,
            duration_minutes=candidate.duration_minutes,
            arrival_at=arrival_at,
            checkpoints=built_checkpoints,
            assessments=[],
            samples=[],
            aggregate=None,
        )
        builds.append(build)
        for checkpoint in built_checkpoints:
            key = f"{route_index}:{checkpoint.sequence}"
            checkpoint_lookup[key] = (build, checkpoint)
            weather_requests.append(
                WeatherRequest(
                    key=key,
                    lat=checkpoint.lat,
                    lon=checkpoint.lon,
                    target_time=checkpoint.eta,
                )
            )

    # One batched weather service call for all checkpoints across all routes.
    samples = sample_weather_at_times(weather_requests)
    if not any(sample.available for sample in samples.values()):
        raise WeatherError(
            "No hourly forecast could be matched to any checkpoint ETA. "
            "The trip may be beyond the 16-day forecast horizon. The analysis was not saved.",
            provider="open-meteo",
            code="weather_unavailable",
            status_code=422,
            details={
                "departure": departure.isoformat(),
                "forecast_horizon_days": settings.WEATHER_FORECAST_DAYS,
            },
        )

    coverage_warnings: list[str] = []
    for build in builds:
        checkpoint_risks: list[CheckpointRisk] = []
        for checkpoint in build.checkpoints:
            key = f"{build.sequence - 1}:{checkpoint.sequence}"
            sample = samples.get(
                key,
                WeatherSample(
                    key=key,
                    requested_time=checkpoint.eta,
                    forecast_time=None,
                    wind_mph=None,
                    rain_in_hr=None,
                    snow_in_hr=None,
                    precipitation_in_hr=None,
                    available=False,
                ),
            )
            assessment = evaluate_weather_risk(
                wind_mph=sample.wind_mph if sample.available else None,
                rain_in_hr=sample.rain_in_hr if sample.available else None,
                snow_in_hr=sample.snow_in_hr if sample.available else None,
                load_weight_lbs=command.load_weight_lbs,
            )
            build.assessments.append(assessment)
            build.samples.append(sample)
            checkpoint_risks.append(
                CheckpointRisk(
                    represented_miles=checkpoint.represented_miles,
                    assessment=assessment,
                )
            )
        build.aggregate = aggregate_checkpoint_risks(checkpoint_risks)
        unavailable = sum(1 for sample in build.samples if not sample.available)
        if unavailable:
            coverage_warnings.append(
                f"{build.label}: forecast data was unavailable for {unavailable} of "
                f"{len(build.samples)} checkpoints. Those checkpoints remain UNKNOWN and are "
                "excluded from risk averages."
            )

    ranking_inputs = [
        RouteRankingInput(
            id=str(build.route_id),
            label=build.label,
            severe_miles=build.aggregate.severe_miles,
            high_miles=build.aggregate.high_miles,
            average_risk_score=build.aggregate.average_risk_score,
            duration_minutes=build.duration_minutes,
            low_miles=build.aggregate.low_miles,
            moderate_miles=build.aggregate.moderate_miles,
            no_travel_miles=build.aggregate.no_travel_miles,
            unknown_miles=build.aggregate.unknown_miles,
            forecast_coverage_pct=build.aggregate.forecast_coverage_pct,
            severe_checkpoint_count=build.aggregate.severe_checkpoint_count,
            no_travel_checkpoint_count=build.aggregate.no_travel_checkpoint_count,
            dangerous_checkpoint_count=build.aggregate.dangerous_checkpoint_count,
        )
        for build in builds
    ]
    recommendation = recommend_routes(ranking_inputs)
    route_by_id = {str(build.route_id): build for build in builds}
    recommended_build = route_by_id[recommendation.recommended_id]

    warnings = list(outcome.warnings)
    warnings.extend(coverage_warnings)
    if recommendation.forecast_warning:
        warnings.append(recommendation.forecast_warning)

    analysis_id = uuid.uuid4()
    with transaction.atomic():
        analysis = RouteAnalysis.objects.create(
            id=analysis_id,
            origin_name=command.origin_name,
            origin_lat=command.origin_lat,
            origin_lon=command.origin_lon,
            destination_name=command.destination_name,
            destination_lat=command.destination_lat,
            destination_lon=command.destination_lon,
            departure_datetime=departure,
            load_weight_lbs=command.load_weight_lbs,
            checkpoint_interval_miles=command.checkpoint_interval_miles,
            routing_provider=outcome.provider_key,
            routing_provider_label=outcome.provider_label,
            routing_fallback=outcome.is_fallback,
            weather_provider="Open-Meteo hourly forecast",
            ranking=recommendation.ranked_ids,
            recommendation_explanation=recommendation.explanation,
            no_travel_warning=recommendation.no_travel_warning,
            forecast_warning=recommendation.forecast_warning,
            warnings=warnings,
        )

        route_objects: list[RouteOption] = []
        checkpoints_to_create: list[WeatherCheckpoint] = []
        for build in builds:
            aggregate = build.aggregate
            route_object = RouteOption(
                id=build.route_id,
                analysis=analysis,
                label=build.label,
                sequence=build.sequence,
                provider_route_id=build.provider_route_id,
                geometry=build.geometry,
                distance_miles=round(build.distance_miles, 3),
                duration_minutes=round(build.duration_minutes, 3),
                arrival_at=build.arrival_at,
                low_miles=aggregate.low_miles,
                moderate_miles=aggregate.moderate_miles,
                high_miles=aggregate.high_miles,
                severe_miles=aggregate.severe_miles,
                no_travel_miles=aggregate.no_travel_miles,
                unknown_miles=aggregate.unknown_miles,
                average_risk_score=aggregate.average_risk_score,
                forecast_coverage_pct=aggregate.forecast_coverage_pct,
                highest_risk=aggregate.highest_risk,
                dangerous_checkpoint_count=aggregate.dangerous_checkpoint_count,
                severe_checkpoint_count=aggregate.severe_checkpoint_count,
                no_travel_checkpoint_count=aggregate.no_travel_checkpoint_count,
                checkpoint_count=len(build.checkpoints),
                recommendation_status=recommendation.statuses[str(build.route_id)],
                is_recommended=(str(build.route_id) == recommendation.recommended_id),
                recommendation_reason=recommendation.reasons[str(build.route_id)],
            )
            route_objects.append(route_object)
            for checkpoint, assessment, sample in zip(
                build.checkpoints, build.assessments, build.samples
            ):
                checkpoints_to_create.append(
                    WeatherCheckpoint(
                        route=route_object,
                        sequence=checkpoint.sequence,
                        lat=checkpoint.lat,
                        lon=checkpoint.lon,
                        distance_miles=round(checkpoint.distance_miles, 3),
                        represented_miles=round(checkpoint.represented_miles, 3),
                        eta=checkpoint.eta,
                        forecast_time=sample.forecast_time,
                        forecast_available=sample.available,
                        wind_mph=sample.wind_mph,
                        rain_in_hr=sample.rain_in_hr,
                        snow_in_hr=sample.snow_in_hr,
                        precipitation_in_hr=sample.precipitation_in_hr,
                        weather_risk=assessment.weather_risk,
                        load_adjusted_risk=assessment.load_adjusted_risk,
                        wind_risk=assessment.wind_risk,
                        rain_risk=assessment.rain_risk,
                        snow_risk=assessment.snow_risk,
                        load_adjustment=assessment.load_adjustment or "",
                        missing_fields=list(assessment.missing_fields),
                    )
                )

        RouteOption.objects.bulk_create(route_objects)
        WeatherCheckpoint.objects.bulk_create(checkpoints_to_create)
        recommended_object = next(
            route for route in route_objects if str(route.id) == recommendation.recommended_id
        )
        analysis.recommended_route = recommended_object
        analysis.save(update_fields=["recommended_route"])

    logger.info(
        "Analysis %s completed: %s routes, provider=%s, recommended=%s",
        analysis_id,
        len(builds),
        outcome.provider_key,
        recommended_build.label,
    )
    return analysis
