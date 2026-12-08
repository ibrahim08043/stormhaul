from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def root(_request):
    return JsonResponse(
        {
            "name": "STORMHAUL API",
            "version": "1.0.0",
            "api": "/api/v1/",
            "health": "/api/v1/health/",
        }
    )


urlpatterns = [
    path("", root, name="root"),
    path("admin/", admin.site.urls),
    path("api/v1/", include("apps.routing.urls")),
    path("api/v1/", include("apps.trips.urls")),
    path("api/v1/", include("apps.weather.urls")),
]
