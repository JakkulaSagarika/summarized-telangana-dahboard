from django.urls import path
from .views import district_geojson, district_list, district_statistics, health, state_statistics

urlpatterns = [
    path('health/', health, name='api-health'),
    path('statistics/', state_statistics, name='state-statistics'),
    path('districts/geojson/', district_geojson, name='district-geojson'),
    path('districts/', district_list, name='district-list'),
    path('districts/<slug:slug>/statistics/', district_statistics, name='district-statistics'),
]
