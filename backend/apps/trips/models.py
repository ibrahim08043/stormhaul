from __future__ import annotations

import uuid

from django.db import models

from apps.risk_engine.constants import RiskLevel

RISK_CHOICES = [(level.value, level.value) for level in RiskLevel]


class RouteAnalysis(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    origin_name = models.CharField(max_length=300)
    origin_lat = models.FloatField()
    origin_lon = models.FloatField()
    destination_name = models.CharField(max_length=300)
    destination_lat = models.FloatField()
    destination_lon = models.FloatField()
    departure_datetime = models.DateTimeField()
    load_weight_lbs = models.PositiveIntegerField()
    checkpoint_interval_miles = models.PositiveSmallIntegerField(default=25)

    routing_provider = models.CharField(max_length=80)
    routing_provider_label = models.CharField(max_length=120)
    routing_fallback = models.BooleanField(default=False)
    weather_provider = models.CharField(max_length=80, default="open-meteo")

    recommended_route = models.ForeignKey(
        "RouteOption",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    ranking = models.JSONField(default=list)
    recommendation_explanation = models.TextField(blank=True)
    no_travel_warning = models.TextField(blank=True)
    forecast_warning = models.TextField(blank=True)
    warnings = models.JSONField(default=list)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["-created_at"], name="analysis_created_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.origin_name} → {self.destination_name} ({self.id})"


class RouteOption(models.Model):
    STATUS_RECOMMENDED = "RECOMMENDED"
    STATUS_ALTERNATIVE = "ALTERNATIVE"
    STATUS_NOT_RECOMMENDED = "NOT_RECOMMENDED"
    STATUS_CHOICES = [
        (STATUS_RECOMMENDED, STATUS_RECOMMENDED),
        (STATUS_ALTERNATIVE, STATUS_ALTERNATIVE),
        (STATUS_NOT_RECOMMENDED, STATUS_NOT_RECOMMENDED),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    analysis = models.ForeignKey(RouteAnalysis, on_delete=models.CASCADE, related_name="routes")
    label = models.CharField(max_length=24)
    sequence = models.PositiveSmallIntegerField()
    provider_route_id = models.CharField(max_length=120, blank=True)
    geometry = models.JSONField()

    distance_miles = models.FloatField()
    duration_minutes = models.FloatField()
    arrival_at = models.DateTimeField()

    low_miles = models.FloatField(default=0)
    moderate_miles = models.FloatField(default=0)
    high_miles = models.FloatField(default=0)
    severe_miles = models.FloatField(default=0)
    no_travel_miles = models.FloatField(default=0)
    unknown_miles = models.FloatField(default=0)
    average_risk_score = models.FloatField(null=True, blank=True)
    forecast_coverage_pct = models.FloatField(default=0)
    highest_risk = models.CharField(max_length=16, choices=RISK_CHOICES, default=RiskLevel.UNKNOWN)

    dangerous_checkpoint_count = models.PositiveIntegerField(default=0)
    severe_checkpoint_count = models.PositiveIntegerField(default=0)
    no_travel_checkpoint_count = models.PositiveIntegerField(default=0)
    checkpoint_count = models.PositiveIntegerField(default=0)

    recommendation_status = models.CharField(
        max_length=24, choices=STATUS_CHOICES, default=STATUS_ALTERNATIVE
    )
    is_recommended = models.BooleanField(default=False)
    recommendation_reason = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["sequence"]
        unique_together = [("analysis", "sequence")]
        indexes = [
            models.Index(fields=["analysis", "sequence"], name="route_analysis_seq_idx"),
            models.Index(fields=["is_recommended"], name="route_recommended_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.analysis_id} · {self.label}"


class WeatherCheckpoint(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    route = models.ForeignKey(
        RouteOption, on_delete=models.CASCADE, related_name="checkpoints"
    )
    sequence = models.PositiveIntegerField()
    lat = models.FloatField()
    lon = models.FloatField()
    distance_miles = models.FloatField()
    represented_miles = models.FloatField()
    eta = models.DateTimeField()

    forecast_time = models.DateTimeField(null=True, blank=True)
    forecast_available = models.BooleanField(default=False)
    wind_mph = models.FloatField(null=True, blank=True)
    rain_in_hr = models.FloatField(null=True, blank=True)
    snow_in_hr = models.FloatField(null=True, blank=True)
    precipitation_in_hr = models.FloatField(null=True, blank=True)

    weather_risk = models.CharField(max_length=16, choices=RISK_CHOICES, default=RiskLevel.UNKNOWN)
    load_adjusted_risk = models.CharField(
        max_length=16, choices=RISK_CHOICES, default=RiskLevel.UNKNOWN
    )
    wind_risk = models.CharField(max_length=16, choices=RISK_CHOICES, default=RiskLevel.UNKNOWN)
    rain_risk = models.CharField(max_length=16, choices=RISK_CHOICES, default=RiskLevel.UNKNOWN)
    snow_risk = models.CharField(max_length=16, choices=RISK_CHOICES, default=RiskLevel.UNKNOWN)
    load_adjustment = models.CharField(max_length=16, blank=True)
    missing_fields = models.JSONField(default=list)

    class Meta:
        ordering = ["sequence"]
        unique_together = [("route", "sequence")]
        indexes = [
            models.Index(fields=["route", "sequence"], name="checkpoint_route_seq_idx"),
            models.Index(fields=["load_adjusted_risk"], name="checkpoint_risk_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.route_id} · checkpoint {self.sequence}"
