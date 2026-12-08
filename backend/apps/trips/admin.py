from django.contrib import admin

from .models import RouteAnalysis, RouteOption, WeatherCheckpoint


class RouteOptionInline(admin.TabularInline):
    model = RouteOption
    extra = 0
    show_change_link = True


@admin.register(RouteAnalysis)
class RouteAnalysisAdmin(admin.ModelAdmin):
    list_display = (
        "origin_name",
        "destination_name",
        "departure_datetime",
        "load_weight_lbs",
        "routing_provider_label",
        "created_at",
    )
    list_filter = ("routing_provider", "checkpoint_interval_miles")
    search_fields = ("origin_name", "destination_name", "id")
    readonly_fields = ("id", "created_at")
    inlines = [RouteOptionInline]


@admin.register(RouteOption)
class RouteOptionAdmin(admin.ModelAdmin):
    list_display = (
        "label",
        "analysis",
        "distance_miles",
        "severe_miles",
        "average_risk_score",
        "recommendation_status",
    )
    list_filter = ("recommendation_status", "highest_risk")
    search_fields = ("analysis__origin_name", "analysis__destination_name", "label")
    readonly_fields = ("id", "created_at")


@admin.register(WeatherCheckpoint)
class WeatherCheckpointAdmin(admin.ModelAdmin):
    list_display = (
        "sequence",
        "route",
        "distance_miles",
        "eta",
        "wind_mph",
        "rain_in_hr",
        "snow_in_hr",
        "load_adjusted_risk",
    )
    list_filter = ("weather_risk", "load_adjusted_risk", "forecast_available")
    readonly_fields = ("id",)
