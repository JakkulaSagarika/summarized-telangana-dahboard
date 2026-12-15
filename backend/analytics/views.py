import re

from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .models import DatasetRecord, District, SourceDataset
from .dashboard_visualizations import build_dashboard_visualizations
from .serializers import (
    AdministrativeSummarySerializer,
    AdministrativeUnitSerializer,
    DatasetRecordSerializer,
    DistrictListSerializer,
    SectorCatalogSerializer,
    SourceSummarySerializer,
)


PLANNED_SECTORS = (
    ('birth_death', 'Birth & Death', 'births_deaths'),
    ('education', 'Education', 'education'),
    ('ev_stations', 'EV Stations', 'mobility'),
    ('health', 'Health', 'health'),
    ('rainfall', 'Rainfall', 'rainfall'),
    ('agriculture', 'Agriculture', 'agriculture'),
    ('literacy', 'Literacy', 'literacy'),
    ('crop_analytics', 'Crop Analytics', 'crops_district'),
    ('construction_workers_welfare', 'Construction Workers Welfare', 'construction_workers_welfare'),
)
SECTOR_ALIASES = {key: dataset_sector for key, _, dataset_sector in PLANNED_SECTORS}
SECTOR_ALIASES.update({'births_deaths': 'births_deaths', 'mobility': 'mobility', 'crops_district': 'crops_district', 'crops': 'crops_district'})
ADMIN_UNIT_SOURCES = {
    'municipality': ('MUNICIPALITY', 'municipality'),
    'gram_panchayat': ('GRAM PANCHAYAT', 'gram_panchayat'),
    'municipal_corporation': ('MUNICIPAL CORPORATIN', 'municipal_corporation'),
}


def _query_year(request):
    value = request.query_params.get('year')
    if value is None or value == '':
        return None
    value = value.strip()
    if not re.fullmatch(r'20\d{2}(?:-\d{2})?', value):
        raise ValidationError({'year': 'Use a four-digit year (YYYY) or fiscal year (YYYY-YY).'})
    if '-' in value:
        start, end = map(int, value.split('-'))
        if end != (start + 1) % 100:
            raise ValidationError({'year': 'Fiscal year must span consecutive years, for example 2019-20.'})
    return value


def _period_matches_year(period, year):
    text = str(period or '')
    if '-' in year:
        return text == year or text.startswith(f'{year}-')
    if text.startswith(year):
        return True
    fiscal = re.match(r'^(20\d{2})-(\d{2})(?:$|-)', text)
    return bool(fiscal and int(fiscal.group(1)) + 1 == int(year) and fiscal.group(2) == year[-2:])


def _record_year_query(year):
    if '-' in year:
        return Q(observation_period=year) | Q(observation_period__startswith=f'{year}-')
    previous_fiscal = f'{int(year) - 1}-{year[-2:]}'
    return Q(observation_period__startswith=year) | Q(observation_period=previous_fiscal)


def _source_periods(source):
    periods = [str(value) for value in source.data_years if value is not None]
    if periods:
        return periods
    if source.sector == 'health':
        observed = source.records.exclude(observation_period__isnull=True).exclude(observation_period='').values_list('observation_period', flat=True).distinct().order_by('observation_period')
        periods = list(observed)
        if periods:
            return periods
    april_period = re.search(r'April[_ -](20\d{2})', f'{source.period_label} {source.filename}', re.IGNORECASE)
    if april_period:
        return [april_period.group(1)]
    return re.findall(r'20\d{2}-\d{2}', source.period_label or '')


def _source_period_label(source):
    if source.period_label:
        return source.period_label
    april_period = re.search(r'April[_ -](20\d{2})', f'{source.period_label} {source.filename}', re.IGNORECASE)
    return f'April {april_period.group(1)}' if april_period else None


def _sector_filter(request):
    raw = request.query_params.get('sector')
    if not raw:
        return None, None
    key = raw.strip().lower()
    dataset_sector = SECTOR_ALIASES.get(key)
    if not dataset_sector:
        raise ValidationError({'sector': f"Unsupported sector. Use one of: {', '.join(key for key, _, _ in PLANNED_SECTORS)}."})
    return key, dataset_sector


def _source_year_match(source, year):
    declared = _source_periods(source)
    if declared:
        return any(_period_matches_year(item, year) for item in declared)
    periods = source.records.exclude(observation_period__isnull=True).exclude(observation_period='')
    if not periods.exists():
        return None
    return periods.filter(_record_year_query(year)).exists()


def _source_record_counts(source, year):
    if not year:
        return source.source_row_count, source.imported_record_count
    records = source.records.filter(_record_year_query(year))
    if source.sector == 'construction_workers_welfare':
        matching = list(records.values_list('values', flat=True))
        return sum(int(item.get('source_row_count') or 0) for item in matching), len(matching)
    count = records.count()
    if source.sector == 'health':
        source_rows = sum(int(item.get('source_row_count') or 0) for item in records.values_list('values', flat=True))
        return source_rows, count
    has_periods = source.records.exclude(observation_period__isnull=True).exclude(observation_period='').exists()
    if not has_periods and count == 0 and _source_year_match(source, year) is True:
        count = source.records.count()
    return count, count


def _year_aggregates(source, year):
    aggregates = dict(source.state_aggregates or {})
    if not aggregates:
        return aggregates
    if 'source_records_by_registration_year' in aggregates:
        aggregates['source_records_by_registration_year'] = [
            item for item in aggregates['source_records_by_registration_year']
            if _period_matches_year(item.get('year'), year)
        ]
    for key in ('metrics', 'monthly_observation_counts', 'district_totals'):
        items = aggregates.get(key)
        if not isinstance(items, list):
            continue
        periods = [item.get('period') or item.get('year') or item.get('month') for item in items if isinstance(item, dict)]
        if any(period is not None for period in periods):
            aggregates[key] = [item for item in items if isinstance(item, dict) and _period_matches_year(item.get('period') or item.get('year') or item.get('month'), year)]
        elif len(source.data_years) > 1:
            aggregates[key] = []
    return aggregates


def _coverage_for_district(district, sector=None, year=None):
    results = []
    sources = SourceDataset.objects.filter(scope=SourceDataset.Scope.TELANGANA, status=SourceDataset.Status.IMPORTED).order_by('sector', 'relative_path')
    if sector:
        sources = sources.filter(sector=sector)
    for source in sources:
        count = source.coverage.get('mapped_district_records', {}).get(district.name, 0)
        if year:
            year_match = _source_year_match(source, year)
            if year_match is not True:
                continue
            source_records = source.records.filter(district=district)
            if source.sector in ('health', 'construction_workers_welfare') or source_records.exclude(observation_period__isnull=True).exists():
                count = source_records.filter(_record_year_query(year)).count()
        if count:
            results.append({'source_file': source.relative_path, 'sector': source.sector, 'period': _source_period_label(source), 'years': _source_periods(source), 'record_count': count})
    return results


@api_view(['GET'])
def health(request):
    return Response({'status': 'ok', 'service': 'telangana-analytics-api'})


@api_view(['GET'])
def api_not_found(request, unmatched=''):
    return Response({'error': {'code': 'not_found', 'message': 'API endpoint not found.'}}, status=404)


@api_view(['GET'])
def sector_catalog(request):
    results = []
    for key, _, dataset_sector in PLANNED_SECTORS:
        sources = SourceDataset.objects.filter(sector=dataset_sector, scope=SourceDataset.Scope.TELANGANA, status=SourceDataset.Status.IMPORTED)
        years = set()
        for source in sources:
            for period in _source_periods(source):
                month_period = re.fullmatch(r'(20\d{2})-(\d{2})', period)
                if month_period and 1 <= int(month_period.group(2)) <= 12:
                    years.add(month_period.group(1))
                else:
                    years.add(period)
        years = sorted(years)
        results.append({
            'key': key,
            'dataset_sector': dataset_sector,
            'status': 'available' if sources.exists() else 'unavailable',
            'source_count': sources.count(),
            'available_years': years,
            'retrieval': {'state': f'/api/statistics/?sector={key}', 'district': f'/api/districts/<slug>/statistics/?sector={key}'},
        })
    return Response({'status': 'ok', 'count': len(results), 'results': SectorCatalogSerializer(results, many=True).data})


@api_view(['GET'])
def state_statistics(request):
    sector_key, sector = _sector_filter(request)
    year = _query_year(request)
    if (request.query_params.get('include_visualizations') == 'true'
            and request.query_params.get('visualizations_only') == 'true'):
        return Response({'status': 'available', 'visualizations': build_dashboard_visualizations()})
    sources = SourceDataset.objects.filter(scope=SourceDataset.Scope.TELANGANA, status=SourceDataset.Status.IMPORTED)
    if sector:
        sources = sources.filter(sector=sector)
    sectors = {}
    unavailable_sources = []
    matching_sources = []
    for source in sources.order_by('sector', 'relative_path'):
        year_match = _source_year_match(source, year) if year else True
        if year_match is False:
            continue
        if year_match is None:
            unavailable_sources.append({'source_file': source.relative_path, 'sector': source.sector, 'reason': 'reporting_period_unavailable'})
            continue
        matching_sources.append(source)
        mapped = source.coverage.get('mapped_district_records', {})
        unmapped = source.coverage.get('unmapped_source_district_records', {})
        source_rows, imported_records = _source_record_counts(source, year)
        aggregates = _year_aggregates(source, year) if year else source.state_aggregates
        aggregate_not_separable = bool(year and len(_source_periods(source)) > 1 and any(
            isinstance(source.state_aggregates.get(key), list)
            and source.state_aggregates.get(key)
            and not any(item.get('period') or item.get('year') or item.get('month') for item in source.state_aggregates[key] if isinstance(item, dict))
            for key in ('metrics', 'monthly_observation_counts', 'district_totals')
        ))
        detail = {
            'source_file': source.relative_path,
            'period': _source_period_label(source),
            'years': _source_periods(source),
            'source_rows': source_rows,
            'imported_records': imported_records,
            'mapped_districts': len(mapped),
            'mapped_records': sum(mapped.values()),
            'unresolved_source_district_records': sum(unmapped.values()),
            'unresolved_labels': unmapped,
            'aggregates': aggregates,
            'issues': source.issues,
            'year_filter_status': 'matched_aggregate_not_separable' if aggregate_not_separable else 'matched' if year else 'not_requested',
        }
        sectors.setdefault(source.sector, []).append(SourceSummarySerializer(detail).data)
    response = {
        'status': 'available' if sectors else 'unavailable',
        'filters': {'sector': sector_key, 'year': year},
        'scope': 'Telangana only; national sources are excluded.',
        'districts_in_current_boundary': District.objects.count(),
        'sectors': sectors,
        'unavailable_sources': unavailable_sources,
    }
    if request.query_params.get('include_visualizations') == 'true':
        response['visualizations'] = build_dashboard_visualizations()
    # Opt in to source-faithful rows for the Explore table. Keep the default
    # aggregate response unchanged for existing dashboard consumers.
    if request.query_params.get('include_records') == 'true' and sector:
        try:
            limit = max(1, min(int(request.query_params.get('limit', '100')), 500))
            offset = max(0, int(request.query_params.get('offset', '0')))
        except ValueError:
            raise ValidationError({'pagination': 'limit and offset must be integers.'})
        records = DatasetRecord.objects.filter(
            source_dataset__in=matching_sources,
            source_dataset__scope=SourceDataset.Scope.TELANGANA,
            source_dataset__status=SourceDataset.Status.IMPORTED,
        ).select_related('source_dataset', 'district')
        if year:
            source_level_ids = [source.id for source in matching_sources
                                if len(_source_periods(source)) == 1
                                and not source.records.exclude(observation_period__isnull=True).exclude(observation_period='').exists()]
            records = records.filter(_record_year_query(year) | Q(source_dataset_id__in=source_level_ids))
        records = records.order_by('source_dataset__relative_path', 'source_sheet', 'source_row', 'record_key')
        total = records.count()
        response['records'] = DatasetRecordSerializer(records[offset:offset + limit], many=True).data
        response['pagination'] = {'total_records': total, 'limit': limit, 'offset': offset}
    return Response(response)


@api_view(['GET'])
def district_list(request):
    sources = SourceDataset.objects.filter(scope=SourceDataset.Scope.TELANGANA, status=SourceDataset.Status.IMPORTED).order_by('sector', 'relative_path')
    by_district = {}
    for source in sources:
        for district_name, count in source.coverage.get('mapped_district_records', {}).items():
            if count:
                by_district.setdefault(district_name, []).append({'source_file': source.relative_path, 'sector': source.sector, 'period': _source_period_label(source), 'years': _source_periods(source), 'record_count': count})
    results = []
    for district in District.objects.all():
        coverage = by_district.get(district.name, [])
        results.append({'name': district.name, 'slug': district.slug, 'has_geometry': bool(district.geometry_geojson), 'coverage': coverage, 'sectors': sorted({item['sector'] for item in coverage})})
    return Response({'status': 'ok', 'count': len(results), 'results': DistrictListSerializer(results, many=True).data})


@api_view(['GET'])
def district_geojson(request):
    features = []
    for district in District.objects.exclude(geometry_geojson__isnull=True):
        properties = dict(district.boundary_properties)
        properties.update({'name': district.name, 'slug': district.slug})
        features.append({'type': 'Feature', 'id': district.slug, 'properties': properties, 'geometry': district.geometry_geojson})
    return Response({'type': 'FeatureCollection', 'features': features})


@api_view(['GET'])
def district_statistics(request, slug):
    district = get_object_or_404(District, slug=slug)
    sector_key, sector = _sector_filter(request)
    year = _query_year(request)
    try:
        limit = max(1, min(int(request.query_params.get('limit', '100')), 500))
        offset = max(0, int(request.query_params.get('offset', '0')))
    except ValueError:
        raise ValidationError({'pagination': 'limit and offset must be integers.'})
    records = DatasetRecord.objects.filter(district=district, source_dataset__scope=SourceDataset.Scope.TELANGANA, source_dataset__status=SourceDataset.Status.IMPORTED).select_related('source_dataset')
    if sector:
        records = records.filter(source_dataset__sector=sector)
    if year:
        source_level_ids = []
        candidates = SourceDataset.objects.filter(
            records__district=district,
            scope=SourceDataset.Scope.TELANGANA,
            status=SourceDataset.Status.IMPORTED,
        ).distinct()
        if sector:
            candidates = candidates.filter(sector=sector)
        for source in candidates:
            if _source_year_match(source, year) is True and not source.records.exclude(observation_period__isnull=True).exclude(observation_period='').exists():
                source_level_ids.append(source.id)
        records = records.filter(_record_year_query(year) | Q(source_dataset_id__in=source_level_ids))
    records = records.order_by('source_dataset__sector', 'source_dataset__relative_path', 'source_sheet', 'source_row', 'record_key')
    total = records.count()
    return Response({
        'status': 'available' if total else 'unavailable',
        'filters': {'sector': sector_key, 'year': year, 'district': district.slug},
        'district': {'name': district.name, 'slug': district.slug},
        'coverage': _coverage_for_district(district, sector, year),
        'pagination': {'total_records': total, 'limit': limit, 'offset': offset},
        'records': DatasetRecordSerializer(records[offset:offset + limit], many=True).data,
        'missing_data': None if total else 'No records match this district and filter set; unavailable periods are not treated as zero.',
    })


@api_view(['GET'])
def district_visualizations(request, slug):
    district = get_object_or_404(District, slug=slug)
    year = _query_year(request)
    main_sectors = ('agriculture', 'births_deaths', 'crops_district', 'education', 'health', 'literacy', 'mobility', 'rainfall')
    sources = SourceDataset.objects.filter(
        sector__in=main_sectors,
        scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
        records__district=district,
    ).distinct()
    source_level_ids = []
    if year:
        eligible_sources = []
        for source in sources:
            match = _source_year_match(source, year)
            if match is not True:
                continue
            eligible_sources.append(source)
            if not source.records.exclude(observation_period__isnull=True).exclude(observation_period='').exists():
                source_level_ids.append(source.id)
        sources = SourceDataset.objects.filter(id__in=[source.id for source in eligible_sources])
    records = DatasetRecord.objects.filter(
        district=district,
        source_dataset__in=sources,
        source_dataset__scope=SourceDataset.Scope.TELANGANA,
        source_dataset__status=SourceDataset.Status.IMPORTED,
    )
    if year:
        records = records.filter(_record_year_query(year) | Q(source_dataset_id__in=source_level_ids))
    from .district_visualizations import build_district_visualizations
    return Response(build_district_visualizations(district, records, _coverage_for_district(district, year=year)))


def _administrative_records(unit_type):
    sheet, level = ADMIN_UNIT_SOURCES[unit_type]
    source = SourceDataset.objects.filter(filename__iexact='BirthDeathData.xlsx', sector='births_deaths', scope=SourceDataset.Scope.TELANGANA, status=SourceDataset.Status.IMPORTED).first()
    if not source:
        return source, DatasetRecord.objects.none()
    records = DatasetRecord.objects.filter(source_dataset=source, source_sheet=sheet, record_type='birth_death', values__entity_level=level).exclude(values__entity_name__isnull=True).exclude(values__entity_name='')
    return source, records


@api_view(['GET'])
def administrative_summary(request):
    boundary_source = SourceDataset.objects.filter(scope=SourceDataset.Scope.BOUNDARY, status=SourceDataset.Status.IMPORTED).order_by('-imported_at').first()
    summaries = [{
        'entity_type': 'district', 'count': District.objects.count(), 'count_basis': 'current district boundary records',
        'source_file': boundary_source.relative_path if boundary_source else 'district boundary catalog',
        'reporting_period': boundary_source.period_label if boundary_source else None,
        'districts_covered': District.objects.count(), 'completeness': 'boundary inventory',
    }]
    for unit_type in ADMIN_UNIT_SOURCES:
        source, records = _administrative_records(unit_type)
        count = records.values('values__district', 'values__entity_name').distinct().count() if source else 0
        district_count = records.exclude(district__isnull=True).values('district_id').distinct().count() if source else 0
        summaries.append({
            'entity_type': unit_type, 'count': count,
            'count_basis': 'distinct source-listed entities by source district and name',
            'source_file': source.relative_path if source else 'BirthDeathData.xlsx',
            'reporting_period': source.period_label or None if source else None,
            'districts_covered': district_count,
            'completeness': 'source-observed; official inventory completeness and reporting period are not stated' if source else 'unavailable: verified source not imported',
        })
    return Response({
        'status': 'available' if boundary_source else 'partial',
        'results': AdministrativeSummarySerializer(summaries, many=True).data,
        'note': 'Municipality, gram panchayat and corporation counts are unique entities listed in the birth/death source, not independently verified statewide administrative totals.',
    })


@api_view(['GET'])
def administrative_units(request):
    unit_type = request.query_params.get('type', '').strip().lower()
    if unit_type not in ADMIN_UNIT_SOURCES:
        raise ValidationError({'type': f"Use one of: {', '.join(ADMIN_UNIT_SOURCES)}."})
    source, records = _administrative_records(unit_type)
    district_slug = request.query_params.get('district')
    district = get_object_or_404(District, slug=district_slug) if district_slug else None
    if district:
        records = records.filter(district=district)
    try:
        limit = max(1, min(int(request.query_params.get('limit', '100')), 500))
        offset = max(0, int(request.query_params.get('offset', '0')))
    except ValueError:
        raise ValidationError({'pagination': 'limit and offset must be integers.'})
    entities = records.values('values__entity_name', 'values__district', 'district__name', 'district__slug').distinct().order_by('values__district', 'values__entity_name')
    total = entities.count()
    results = [{
        'name': row['values__entity_name'], 'district': row['district__name'],
        'district_slug': row['district__slug'], 'source_district': row['values__district'],
        'entity_type': unit_type, 'source_file': source.relative_path if source else 'BirthDeathData.xlsx',
        'reporting_period': source.period_label or None if source else None,
    } for row in entities[offset:offset + limit]]
    return Response({
        'status': 'available' if total else 'unavailable',
        'filters': {'type': unit_type, 'district': district.slug if district else None},
        'source_file': source.relative_path if source else None,
        'reporting_period': source.period_label or None if source else None,
        'pagination': {'total_records': total, 'limit': limit, 'offset': offset},
        'results': AdministrativeUnitSerializer(results, many=True).data,
        'missing_data': None if total else 'No source-listed entities match this filter; this is not an official zero count.',
    })
