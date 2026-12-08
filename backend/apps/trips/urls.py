from django.urls import path

from .views import (
    DashboardView,
    RouteAnalysisDetailView,
    RouteAnalysisListView,
    RouteAnalyzeView,
    RouteCheckpointsView,
)

urlpatterns = [
    path("routes/analyze/", RouteAnalyzeView.as_view(), name="route-analyze"),
    path("routes/", RouteAnalysisListView.as_view(), name="route-list"),
    path("routes/<uuid:analysis_id>/", RouteAnalysisDetailView.as_view(), name="route-detail"),
    path(
        "routes/<uuid:analysis_id>/checkpoints/",
        RouteCheckpointsView.as_view(),
        name="route-checkpoints",
    ),
    path("dashboard/", DashboardView.as_view(), name="dashboard"),
]
