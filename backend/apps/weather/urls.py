from django.urls import path

from .views import RouteWeatherView

urlpatterns = [
    path(
        "routes/<uuid:analysis_id>/weather/",
        RouteWeatherView.as_view(),
        name="route-weather",
    ),
]
