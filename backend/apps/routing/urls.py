from django.urls import path

from .views import GeocodeSearchView, HealthView

urlpatterns = [
    path("geocode/", GeocodeSearchView.as_view(), name="geocode"),
    path("health/", HealthView.as_view(), name="health"),
]
