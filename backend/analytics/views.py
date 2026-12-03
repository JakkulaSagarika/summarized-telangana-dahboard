from django.db.models import Count
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import DatasetRecord, District, SourceDataset


def _coverage_for_district(district):
    results = []
    sources = SourceDataset.objects.filter(
        scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    ).order_by('sector', 'relative_path')
    for source in sources:
        count = source.coverage.get('mapped_district_records', {}).get(district.name, 0)
        if count:
            results.append({
                'source_file': source.relative_path,
                'sector': source.sector,
                'period': source.period_label or None,
                'years': source.data_years,
                'record_count': count,
            })
    return results


def _record_json(record):
    return {
        'sector': record.source_dataset.sector,
        'source_file': record.source_dataset.relative_path,
        'source_row': record.source_row,
        'source_sheet': record.source_sheet or None,
        'record_type': record.record_type,
        'period': record.observation_period,
        'source_district_name': record.source_district_name,
        'district': record.district.name if record.district_id else None,
        'raw_values': record.raw_values,
        'values': record.values,
    }


@api_view(['GET'])
def health(request):
    return Response({'status': 'ok', 'service': 'telangana-analytics-api'})


@api_view(['GET'])
def state_statistics(request):
    """Return source-aware aggregates; national data and unresolved districts are excluded."""
    sector_filter = request.query_params.get('sector')
    sources = SourceDataset.objects.filter(
        scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    )
    if sector_filter:
        sources = sources.filter(sector=sector_filter)
    sources = sources.order_by('sector', 'relative_path')
    sectors = {}
    for source in sources:
        mapped = source.coverage.get('mapped_district_records', {})
        unmapped = source.coverage.get('unmapped_source_district_records', {})
        detail = {
            'source_file': source.relative_path,
            'period': source.period_label or None,
            'years': source.data_years,
            'source_rows': source.source_row_count,
            'imported_records': source.imported_record_count,
            'mapped_districts': len(mapped),
            'mapped_records': sum(mapped.values()),
            'unresolved_source_district_records': sum(unmapped.values()),
            'unresolved_labels': unmapped,
            'aggregates': source.state_aggregates,
            'issues': source.issues,
        }
        sectors.setdefault(source.sector, []).append(detail)
    return Response({
        'scope': 'Telangana only; national sources are excluded.',
        'districts_in_current_boundary': District.objects.count(),
        'sectors': sectors,
    })


@api_view(['GET'])
def district_list(request):
    sources = SourceDataset.objects.filter(
        scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    ).order_by('sector', 'relative_path')
    by_district = {}
    for source in sources:
        for district_name, count in source.coverage.get('mapped_district_records', {}).items():
            if count:
                by_district.setdefault(district_name, []).append({
                    'source_file': source.relative_path,
                    'sector': source.sector,
                    'period': source.period_label or None,
                    'years': source.data_years,
                    'record_count': count,
                })
    results = []
    for district in District.objects.all():
        coverage = by_district.get(district.name, [])
        results.append({
            'name': district.name,
            'slug': district.slug,
            'has_geometry': bool(district.geometry_geojson),
            'coverage': coverage,
            'sectors': sorted({item['sector'] for item in coverage}),
        })
    return Response({'count': len(results), 'results': results})


@api_view(['GET'])
def district_geojson(request):
    features = []
    for district in District.objects.exclude(geometry_geojson__isnull=True):
        properties = dict(district.boundary_properties)
        properties.update({'name': district.name, 'slug': district.slug})
        features.append({
            'type': 'Feature',
            'id': district.slug,
            'properties': properties,
            'geometry': district.geometry_geojson,
        })
    return Response({'type': 'FeatureCollection', 'features': features})


@api_view(['GET'])
def district_statistics(request, slug):
    district = get_object_or_404(District, slug=slug)
    try:
        limit = max(1, min(int(request.query_params.get('limit', '100')), 500))
        offset = max(0, int(request.query_params.get('offset', '0')))
    except ValueError:
        return Response({'detail': 'limit and offset must be integers.'}, status=400)
    records = DatasetRecord.objects.filter(
        district=district,
        source_dataset__scope=SourceDataset.Scope.TELANGANA,
        source_dataset__status=SourceDataset.Status.IMPORTED,
    ).select_related('source_dataset').order_by('source_dataset__sector', 'source_dataset__relative_path', 'source_sheet', 'source_row', 'record_key')
    sector_filter = request.query_params.get('sector')
    if sector_filter:
        records = records.filter(source_dataset__sector=sector_filter)
    total = records.count()
    page = records[offset:offset + limit]
    return Response({
        'district': {'name': district.name, 'slug': district.slug},
        'coverage': _coverage_for_district(district),
        'pagination': {'total_records': total, 'limit': limit, 'offset': offset},
        'records': [_record_json(record) for record in page],
    })
