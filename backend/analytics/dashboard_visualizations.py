"""Compact, source-faithful data for the homepage charts."""

import math
import re
from collections import defaultdict
from itertools import groupby

from django.core.cache import cache

from .models import DatasetRecord, SourceDataset


def _number(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        result = float(str(value).replace(',', '').strip())
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def _district_births():
    records = DatasetRecord.objects.filter(
        source_dataset__sector='births_deaths',
        source_dataset__scope=SourceDataset.Scope.TELANGANA,
        source_dataset__status=SourceDataset.Status.IMPORTED,
        record_type='birth_death',
        values__entity_level='district',
        values__event_type='birth',
    ).exclude(district__isnull=True).values_list('district__name', 'values')
    rows = []
    for district, values in records.iterator(chunk_size=200):
        male = _number(values.get('male'))
        female = _number(values.get('female'))
        if male is None or female is None or male < 0 or female < 0:
            continue
        rows.append({'district': district, 'male': male, 'female': female, 'total': male + female})
    return sorted(rows, key=lambda row: (-row['total'], row['district']))


def _district_deaths():
    records = DatasetRecord.objects.filter(
        source_dataset__sector='births_deaths',
        source_dataset__scope=SourceDataset.Scope.TELANGANA,
        source_dataset__status=SourceDataset.Status.IMPORTED,
        record_type='birth_death',
        values__entity_level='district',
        values__event_type='death',
    ).exclude(district__isnull=True).values_list('district__name', 'values')
    rows = []
    for district, values in records.iterator(chunk_size=200):
        male = _number(values.get('male'))
        female = _number(values.get('female'))
        if male is None or female is None or male < 0 or female < 0:
            continue
        rows.append({'district': district, 'male': male, 'female': female, 'total': male + female})
    return sorted(rows, key=lambda row: (-row['total'], row['district']))


def _district_education():
    records = DatasetRecord.objects.filter(
        source_dataset__sector='education',
        source_dataset__scope=SourceDataset.Scope.TELANGANA,
        source_dataset__status=SourceDataset.Status.IMPORTED,
    ).exclude(district__isnull=True).values_list(
        'district__name', 'observation_period', 'source_dataset__period_label',
        'source_dataset__relative_path', 'source_dataset__filename', 'values',
    )
    grouped = defaultdict(dict)
    units = {}
    for district, observation_period, period_label, source_path, filename, values in records.iterator(chunk_size=500):
        period = observation_period or values.get('academic_year') or period_label or 'Reporting period not stated'
        for name, raw in values.items():
            key_text = name.casefold()
            if not any(term in key_text for term in ('school', 'enrollment', 'college', 'seat', 'dropout')):
                continue
            value = _number(raw)
            if value is None or value < 0:
                continue
            key = (source_path, name, period)
            grouped[key][district] = grouped[key].get(district, 0) + value
            units[key] = 'Seats reported' if 'seat' in key_text else 'Enrolments reported' if 'enrollment' in key_text else 'Institutions reported' if any(term in key_text for term in ('school', 'college')) else 'Source-reported count'
    return [
        {'key': f'{source}|{metric}|{period}', 'metric': metric, 'period': period, 'unit': units[(source, metric, period)],
         'source': source.split('/')[-1], 'rows': [{'district': name, 'value': value} for name, value in sorted(values.items())]}
        for (source, metric, period), values in sorted(grouped.items())
    ]


def _district_crop_matrix():
    records = DatasetRecord.objects.filter(
        source_dataset__sector='crops_district',
        source_dataset__scope=SourceDataset.Scope.TELANGANA,
        source_dataset__status=SourceDataset.Status.IMPORTED,
    ).exclude(district__isnull=True).values_list('district__name', 'source_dataset__relative_path', 'values')
    grouped = defaultdict(dict)
    for district, source, values in records.iterator(chunk_size=200):
        for field, raw in values.items():
            if field.casefold() in ('district', 'districts', 'year', 'season'):
                continue
            value = _number(raw)
            if value is not None and value >= 0:
                grouped[(source, field)][district] = grouped[(source, field)].get(district, 0) + value
    return [
        {'key': f'{source}|{field}', 'metric': field, 'period': 'Reporting period not stated',
         'unit': 'Source unit not stated', 'source': source.split('/')[-1],
         'rows': [{'district': name, 'value': value} for name, value in sorted(values.items())]}
        for (source, field), values in sorted(grouped.items())
    ]


def _district_literacy():
    records = DatasetRecord.objects.filter(
        source_dataset__sector='literacy',
        source_dataset__scope=SourceDataset.Scope.TELANGANA,
        source_dataset__status=SourceDataset.Status.IMPORTED,
    ).exclude(district__isnull=True).values_list('district__name', 'values')
    rows = []
    for district, values in records.iterator(chunk_size=200):
        male = _number(values.get('Literacy Rate Males'))
        female = _number(values.get('Literacy Rate Females'))
        if male is None or female is None or not (0 <= male <= 100 and 0 <= female <= 100):
            continue
        rows.append({'district': district, 'male': male, 'female': female})
    return sorted(rows, key=lambda row: row['district'])


def _health_district_shares():
    records = DatasetRecord.objects.filter(
        source_dataset__sector='health',
        source_dataset__scope=SourceDataset.Scope.TELANGANA,
        source_dataset__status=SourceDataset.Status.IMPORTED,
        record_type='health_monthly_aggregate',
    ).exclude(district__isnull=True).values_list('district__name', 'values')
    totals = defaultdict(int)
    for district, values in records.iterator(chunk_size=200):
        try:
            count = int(values.get('source_row_count') or 0)
        except (TypeError, ValueError):
            count = 0
        if count > 0:
            totals[district] += count
    return sorted(
        ({'district': district, 'count': count} for district, count in totals.items()),
        key=lambda row: (-row['count'], row['district']),
    )


def _complete_horticulture_periods(agriculture_sources, rainfall_source):
    if not rainfall_source:
        return []
    last_day = rainfall_source.records.exclude(observation_period__isnull=True).order_by('-observation_period').values_list('observation_period', flat=True).first()
    if not last_day:
        return []
    periods = set()
    for source in agriculture_sources:
        for period in source.data_years:
            match = re.fullmatch(r'(20\d{2})-(\d{2})', str(period))
            if not match:
                continue
            start = int(match.group(1))
            if match.group(2) != f'{(start + 1) % 100:02d}':
                continue
            if last_day >= f'{start + 1}-03-31':
                periods.add(str(period))
    return sorted(periods)


def _agriculture_climate():
    agriculture_sources = list(SourceDataset.objects.filter(
        sector='agriculture', scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    ))
    rainfall_source = SourceDataset.objects.filter(
        sector='rainfall', scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    ).first()
    periods = _complete_horticulture_periods(agriculture_sources, rainfall_source)
    if not periods:
        return {'periods': [], 'note': 'No complete agriculture and rainfall reporting-period match is available.'}

    agri_query = DatasetRecord.objects.filter(
        source_dataset__in=agriculture_sources,
        observation_period__in=periods,
    ).exclude(district__isnull=True).values_list('district__name', 'observation_period', 'values')
    crop_values = defaultdict(float)
    unit_notes = defaultdict(set)
    for district, period, values in agri_query.iterator(chunk_size=5000):
        measure = str(values.get('area_production') or '').strip().casefold()
        if measure not in ('area', 'production'):
            continue
        dimensions = (values.get('crop_name'), values.get('crop_type'))
        if any(re.match(r'^(?:grand\s+)?total\b', str(dimension or '').strip(), re.IGNORECASE) for dimension in dimensions):
            continue
        amount = _number(values.get('value'))
        if amount is None or amount < 0:
            continue
        key = (period, district, measure)
        crop_values[key] += amount
        note = str(values.get('note') or '').strip()
        if note:
            unit_notes[(period, measure)].add(note)

    climate = {}
    ambiguous_readings = defaultdict(int)
    for period in periods:
        start_year = int(period[:4])
        date_start = f'{start_year}-04-01'
        date_end = f'{start_year + 1}-04-01'
        rainfall_rows = DatasetRecord.objects.filter(
            source_dataset=rainfall_source,
            observation_period__gte=date_start,
            observation_period__lt=date_end,
        ).exclude(district__isnull=True).values_list(
            'district__name', 'values__mandal', 'observation_period', 'values__rainfall',
        ).distinct().order_by('district__name', 'values__mandal', 'observation_period', 'values__rainfall')
        mandal_totals = defaultdict(float)
        mandal_days = defaultdict(int)
        def observation_key(row):
            return row[:3]
        for (district, mandal, _day), repeated in groupby(rainfall_rows.iterator(chunk_size=10000), key=observation_key):
            if not mandal:
                continue
            readings = {_number(row[3]) for row in repeated}
            readings.discard(None)
            readings = {value for value in readings if value >= 0}
            if len(readings) != 1:
                if len(readings) > 1:
                    ambiguous_readings[period] += 1
                continue
            rainfall = next(iter(readings))
            key = (district, str(mandal).strip())
            mandal_totals[key] += rainfall
            mandal_days[key] += 1

        district_rainfall = defaultdict(list)
        district_days = defaultdict(list)
        for (district, _mandal), total in mandal_totals.items():
            district_rainfall[district].append(total)
            district_days[district].append(mandal_days[(district, _mandal)])
        rows = []
        for (data_period, district, _measure), production in crop_values.items():
            if data_period != period or _measure != 'production':
                continue
            area = crop_values.get((period, district, 'area'))
            rainfall_totals = district_rainfall.get(district)
            if area is None or area <= 0 or not rainfall_totals:
                continue
            rows.append({
                'district': district,
                'rainfall': sum(rainfall_totals) / len(rainfall_totals),
                'rainfall_mandals': len(rainfall_totals),
                'average_observed_days': sum(district_days[district]) / len(district_days[district]),
                'production': production,
                'crop_area': area,
            })
        rows.sort(key=lambda row: row['district'])
        production_notes = unit_notes.get((period, 'production'), set())
        area_notes = unit_notes.get((period, 'area'), set())
        climate[period] = {
            'period': period,
            'rows': rows,
            'production_unit': next(iter(production_notes)).replace('Production in ', '') if len(production_notes) == 1 else 'Mixed or unspecified source units',
            'area_unit': next(iter(area_notes)).replace('Area in ', '') if len(area_notes) == 1 else 'Mixed or unspecified source units',
            'rainfall_unit': 'Source unit not specified',
            'districts_matched': len(rows),
            'ambiguous_rainfall_day_keys_excluded': ambiguous_readings[period],
        }
    return {'periods': [climate[period] for period in periods], 'note': 'Rainfall is the mean of fiscal-year mandal rainfall totals within each district. Exact duplicate readings are collapsed; conflicting district/mandal/day readings are excluded. Crop area is the sum of crop area records, not unique cultivated land.'}


def build_dashboard_visualizations():
    cached = cache.get('telangana-home-visualizations-v3')
    if cached is not None:
        return cached
    worker_source = SourceDataset.objects.filter(
        sector='construction_workers_welfare', scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    ).first()
    worker_rows = (worker_source.state_aggregates or {}).get('source_records_by_registration_year', []) if worker_source else []
    worker_count = sum(int(row.get('source_record_count') or 0) for row in worker_rows)
    worker_unclassified = max(0, (worker_source.source_row_count if worker_source else 0) - worker_count)
    health_rows = _health_district_shares()
    health_total = sum(row['count'] for row in health_rows)
    ev_source = SourceDataset.objects.filter(
        sector='mobility', scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    ).first()
    health_period = SourceDataset.objects.filter(
        sector='health', scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    ).values_list('period_label', flat=True).first()
    ev_period = None
    if ev_source:
        ev_period = ev_source.period_label or ', '.join(ev_source.data_years)
        if not ev_period:
            match = re.search(r'April[_ -](20\d{2})', ev_source.filename, re.IGNORECASE)
            ev_period = f'April {match.group(1)}' if match else None
    result = {
        'birth_registrations_by_sex': _district_births(),
        'death_registrations_by_sex': _district_deaths(),
        'literacy_by_district': _district_literacy(),
        'education_indicators_by_district': _district_education(),
        'crop_matrix_by_district': _district_crop_matrix(),
        'agriculture_climate': _agriculture_climate(),
        'health_observations_by_district': {'rows': health_rows, 'total_source_rows': health_total},
        'construction_worker_registrations': worker_count,
        'construction_worker_unclassified_rows': worker_unclassified,
        'construction_worker_period': worker_source.period_label if worker_source else None,
        'construction_worker_source': worker_source.relative_path if worker_source else None,
        'health_period': health_period,
        'ev_station_source': ev_source.relative_path if ev_source else None,
        'ev_station_period': ev_period,
    }
    cache.set('telangana-home-visualizations-v3', result, 3600)
    return result
