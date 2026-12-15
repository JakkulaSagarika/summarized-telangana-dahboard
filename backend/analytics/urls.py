from django.urls import path
from .views import (
    administrative_summary,
    administrative_units,
    api_not_found,
    district_geojson,
    district_list,
    district_statistics,
    district_visualizations,
    health,
    sector_catalog,
    state_statistics,
)

urlpatterns = [
    path('health/', health, name='api-health'),
    path('sectors/', sector_catalog, name='sector-catalog'),
    path('statistics/', state_statistics, name='state-statistics'),
    path('administrative/summary/', administrative_summary, name='administrative-summary'),
    path('administrative/units/', administrative_units, name='administrative-units'),
    path('districts/geojson/', district_geojson, name='district-geojson'),
    path('districts/', district_list, name='district-list'),
    path('districts/<slug:slug>/statistics/', district_statistics, name='district-statistics'),
    path('districts/<slug:slug>/visualizations/', district_visualizations, name='district-visualizations'),
    path('', api_not_found, name='api-root-not-found'),
    path('<path:unmatched>', api_not_found, name='api-not-found'),
]
