"""Source-faithful, district-scoped chart summaries for the analytics UI."""

import math
import re
from collections import defaultdict
from types import SimpleNamespace

from .models import DatasetRecord, SourceDataset

MAIN_SECTORS = (
    'agriculture', 'births_deaths', 'crops_district', 'education',
    'health', 'literacy', 'mobility', 'rainfall',
)
ALL_SECTORS = (*MAIN_SECTORS, 'construction_workers_welfare')


def _number(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        result = float(str(value).replace(',', '').strip())
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def _period(record, values):
    return record.observation_period or values.get('academic_year') or values.get('year') or record.source_dataset.period_label or 'Reporting period not stated'


def _chart(title, unit, period, data, series, kind='bar', note=''):
    return {'title': title, 'unit': unit, 'period': period, 'data': data, 'series': series, 'type': kind, 'note': note}


def _kpi(key, label, value, unit, period, source, note=''):
    return {'key': key, 'label': label, 'value': value, 'unit': unit, 'period': period, 'source': source, 'note': note}


def _build_sector(sector, records):
    sources = sorted({record.source_dataset.relative_path for record in records})
    periods = sorted({_period(record, record.values) for record in records if _period(record, record.values) != 'Reporting period not stated'})
    result = {'status': 'available' if records else 'unavailable', 'sources': sources, 'periods': periods, 'kpis': [], 'charts': []}
    if not records:
        return result

    if sector == 'agriculture':
        grouped = defaultdict(float)
        unit_by_measure = defaultdict(set)
        source_by_measure = defaultdict(set)
        for record in records:
            values = record.values or {}
            measure = str(values.get('area_production') or '').strip().casefold()
            crop = str(values.get('crop_name') or values.get('crop_type') or 'Source category').strip()
            value = _number(values.get('value'))
            if measure not in ('area', 'production', 'yield') or value is None or value < 0:
                continue
            if crop.casefold().startswith(('grand total', 'total')):
                continue
            period = _period(record, values)
            unit = str(values.get('note') or 'Source unit not stated').strip()
            grouped[(period, measure, crop, unit)] += value
            unit_by_measure[(measure, period)].add(unit)
            source_by_measure[(measure, period)].add(record.source_dataset.filename)
        for measure in sorted({key[1] for key in grouped}):
            measure_periods = sorted({key[0] for key in grouped if key[1] == measure})
            latest = measure_periods[-1]
            units = {key[3] for key in grouped if key[0] == latest and key[1] == measure}
            if len(units) != 1:
                continue
            unit = next(iter(units))
            rows = [{'label': crop, 'value': round(value, 4)} for (period, item_measure, crop, item_unit), value in grouped.items()
                    if period == latest and item_measure == measure and item_unit == unit]
            rows.sort(key=lambda item: -item['value'])
            if rows:
                result['charts'].append(_chart(f'{measure.title()} by crop', unit, latest, rows[:20], [{'key': 'value', 'label': measure.title()}]))
                result['kpis'].append(_kpi(measure, f'Latest reported {measure}', round(sum(row['value'] for row in rows), 2), unit, latest,
                    ', '.join(sorted(source_by_measure[(measure, latest)])), 'Sum of source-reported crop rows; not a land-area deduplication.'))

    elif sector == 'births_deaths':
        grouped = defaultdict(lambda: {'male': 0, 'female': 0, 'total': 0})
        for record in records:
            values = record.values or {}
            if record.record_type != 'birth_death' or values.get('entity_level') != 'district':
                continue
            event = str(values.get('event_type') or '').strip().lower()
            if event not in ('birth', 'death'):
                continue
            key = (event, str(values.get('count_label') or 'District count'), _period(record, values))
            for field in ('male', 'female', 'count'):
                number = _number(values.get(field))
                if number is not None and number >= 0:
                    grouped[key]['total' if field == 'count' else field] += number
        for event in ('birth', 'death'):
            matched = [(key, values) for key, values in grouped.items() if key[0] == event]
            if not matched:
                continue
            data = [{'label': key[1], **values} for key, values in matched]
            result['charts'].append(_chart(f'District-reported {event} registrations', 'Registrations (source count)', ', '.join(sorted({key[2] for key, _ in matched})),
                data, [{'key': 'male', 'label': 'Male'}, {'key': 'female', 'label': 'Female'}, {'key': 'total', 'label': 'Reported total'}],
                note='District-level rows only; source reporting year is not stated where absent.'))
            result['kpis'].append(_kpi(event, f'{event.title()} registrations', round(sum(item['total'] for _, item in matched), 2), 'Source-reported registrations',
                ', '.join(sorted({key[2] for key, _ in matched})), ', '.join(sources), 'District-level source counts; totals are preserved as reported.'))

    elif sector == 'crops_district':
        totals = defaultdict(float)
        for record in records:
            for key, raw in (record.values or {}).items():
                if key.casefold() in ('district', 'districts', 'year', 'season'):
                    continue
                value = _number(raw)
                if value is not None and value >= 0:
                    totals[key] += value
        rows = sorted(({'label': crop, 'value': round(value, 4)} for crop, value in totals.items()), key=lambda item: -item['value'])
        if rows:
            result['charts'].append(_chart('District crop matrix values', 'Unit not stated in source', 'Reporting period not stated', rows[:20], [{'key': 'value', 'label': 'Source value'}],
                note='Source matrix has no declared unit or reporting year; values are shown as supplied.'))
            result['kpis'].append(_kpi('crop_count', 'Crop fields with numeric values', len(rows), 'Fields', 'Reporting period not stated', ', '.join(sources), 'No unit or year is supplied for this matrix.'))

    elif sector == 'education':
        grouped = defaultdict(float)
        for record in records:
            values = record.values or {}
            period = _period(record, values)
            for key, raw in values.items():
                label = key.casefold()
                if not any(term in label for term in ('school', 'enrollment', 'college', 'seat', 'dropout')):
                    continue
                value = _number(raw)
                if value is not None and value >= 0:
                    grouped[(record.source_dataset.filename, period, key)] += value
        for source, period, metric in sorted(grouped):
            label = metric.casefold()
            unit = 'Seats reported' if 'seat' in label else 'Enrolments reported' if 'enrollment' in label else 'Institutions reported' if any(term in label for term in ('school', 'college')) else 'Source-reported count'
            rows = [{'label': period, 'value': round(value, 3)} for (item_source, item_period, item_metric), value in grouped.items()
                    if item_source == source and item_metric == metric]
            rows.sort(key=lambda item: item['label'])
            result['charts'].append(_chart(metric, unit, ', '.join(row['label'] for row in rows), rows,
                [{'key': 'value', 'label': metric}], note=f'Source: {source}. Different indicators and source files are not combined.'))
            latest = rows[-1] if rows else None
            if latest:
                result['kpis'].append(_kpi(f'{source}:{metric}', metric, latest['value'], unit, latest['label'], source))

    elif sector == 'health':
        rows = []
        for record in records:
            values = record.values or {}
            if record.record_type != 'health_monthly_aggregate':
                continue
            source_rows = _number(values.get('source_row_count'))
            distinct_ids = _number(values.get('distinct_source_ids'))
            rows.append({'label': values.get('month') or record.observation_period or 'Period not stated',
                         'source_rows': source_rows, 'distinct_ids': distinct_ids})
        rows.sort(key=lambda item: str(item['label']))
        if rows:
            latest = rows[-1]
            result['charts'].append(_chart('Monthly health source observations', 'Source rows / distinct source IDs', ', '.join(row['label'] for row in rows), rows,
                [{'key': 'source_rows', 'label': 'Source rows'}, {'key': 'distinct_ids', 'label': 'Distinct source IDs'}], kind='line',
                note='Coverage counts only; they are not patient counts, facility counts, or health outcomes.'))
            result['kpis'].extend([
                _kpi('health_source_rows', 'Latest month source rows', latest['source_rows'], 'Source rows', latest['label'], ', '.join(sources), 'Not a patient count.'),
                _kpi('health_distinct_ids', 'Latest month distinct source IDs', latest['distinct_ids'], 'Source IDs', latest['label'], ', '.join(sources), 'Identifiers are not exposed; this is a source coverage count.'),
            ])

    elif sector == 'literacy':
        rates = []
        for record in records:
            values = record.values or {}
            male = _number(values.get('Literacy Rate Males'))
            female = _number(values.get('Literacy Rate Females'))
            if male is not None and 0 <= male <= 100 or female is not None and 0 <= female <= 100:
                rates.append({'male': male, 'female': female})
        if rates:
            rate = rates[-1]
            data = [{'label': 'Male', 'value': rate['male']}, {'label': 'Female', 'value': rate['female']}]
            data = [row for row in data if row['value'] is not None]
            result['charts'].append(_chart('Source-reported literacy rates', 'Percent (%)', 'Reporting year not stated', data, [{'key': 'value', 'label': 'Literacy rate'}],
                note='Source reports sex-specific literacy rates; no year is stated.'))
            for sex, value in (('male', rate['male']), ('female', rate['female'])):
                if value is not None:
                    result['kpis'].append(_kpi(f'literacy_{sex}', f'{sex.title()} literacy rate', value, '%', 'Reporting year not stated', ', '.join(sources)))

    elif sector == 'mobility':
        coordinate_counts = defaultdict(int)
        for record in records:
            values = record.values or {}
            latitude = _number(values.get('Latitude'))
            longitude = _number(values.get('Longitude'))
            valid = latitude is not None and longitude is not None and -90 <= latitude <= 90 and -180 <= longitude <= 180
            coordinate_counts['Valid coordinates' if valid else 'Coordinates missing or invalid'] += 1
        rows = [{'label': label, 'value': count} for label, count in coordinate_counts.items()]
        if rows:
            result['charts'].append(_chart('EV charging source records by coordinate availability', 'Mapped source records', 'Period not stated in source', rows, [{'key': 'value', 'label': 'Source records'}],
                note='Counts are source records, not a deduplicated inventory of operating stations. District mapping follows reviewed source labels.'))
            result['kpis'].append(_kpi('station_records', 'Mapped EV station records', sum(row['value'] for row in rows), 'Source records', 'Period not stated in source', ', '.join(sources), 'Not a deduplicated station inventory.'))

    elif sector == 'rainfall':
        readings = defaultdict(set)
        source_rows = 0
        for record in records:
            values = record.values or {}
            rainfall = _number(values.get('rainfall'))
            mandal = str(values.get('mandal') or '').strip()
            day = record.observation_period or str(values.get('date') or '')
            if rainfall is None or rainfall < 0 or not mandal or not day:
                continue
            readings[(day, mandal)].add(rainfall)
            source_rows += 1
        day_values = defaultdict(list)
        ambiguous = 0
        for (day, _mandal), values in readings.items():
            if len(values) == 1:
                day_values[day].append(next(iter(values)))
            elif len(values) > 1:
                ambiguous += 1
        month_values = defaultdict(list)
        for day, values in day_values.items():
            if values:
                month_values[day[:7]].append(sum(values) / len(values))
        rows = [{'label': month, 'value': round(sum(values) / len(values), 3), 'daily_observations': len(values)}
                for month, values in sorted(month_values.items())]
        if rows:
            result['charts'].append(_chart('Monthly mean of district daily mandal readings', 'Mean source value (unit not stated)', ', '.join(row['label'] for row in rows), rows,
                [{'key': 'value', 'label': 'Mean daily reading'}], kind='line',
                note='For each day, averages valid mandal readings; conflicting readings for a mandal/day are excluded. Source does not specify rainfall units.'))
            result['kpis'].append(_kpi('rainfall_days', 'Days with valid mapped readings', sum(row['daily_observations'] for row in rows), 'Days', f"{rows[0]['label']} to {rows[-1]['label']}", ', '.join(sources),
                f'{ambiguous} conflicting mandal/day groups excluded; source rows preserved.'))

    if records and not result['charts']:
        result['status'] = 'partial'
    return result


def build_district_visualizations(district, records, coverage):
    records_by_sector = defaultdict(list)
    rows = records.values_list(
        'source_dataset__sector', 'source_dataset__relative_path', 'source_dataset__filename',
        'source_dataset__period_label', 'observation_period', 'record_type', 'values',
    ).iterator(chunk_size=5000)
    for sector, relative_path, filename, source_period, observation_period, record_type, values in rows:
        record = SimpleNamespace(
            record_type=record_type,
            observation_period=observation_period,
            values=values or {},
            source_dataset=SimpleNamespace(relative_path=relative_path, filename=filename, period_label=source_period),
        )
        records_by_sector[sector].append(record)
    sectors = {key: _build_sector(key, records_by_sector.get(key, [])) for key in MAIN_SECTORS}
    worker_source = SourceDataset.objects.filter(
        sector='construction_workers_welfare',
        scope=SourceDataset.Scope.TELANGANA,
        status=SourceDataset.Status.IMPORTED,
    ).order_by('relative_path').first()
    worker_periods = list(worker_source.data_years or []) if worker_source else []
    if worker_source and not worker_periods and worker_source.period_label:
        worker_periods = [worker_source.period_label]
    sectors['construction_workers_welfare'] = {
        'status': 'state_level_only' if worker_source else 'unavailable',
        'district_data_available': False,
        'message': ('Statewide registration-year counts are available, but the source does not provide a verified district mapping.'
                    if worker_source else 'No imported Construction Workers Welfare source is available.'),
        'sources': [worker_source.relative_path] if worker_source else [],
        'periods': worker_periods,
        'kpis': [],
        'charts': [],
    }
    available = sum(value['status'] in ('available', 'partial') for value in sectors.values())
    partial = sum(value['status'] == 'partial' for value in sectors.values())
    state_only = sum(value['status'] == 'state_level_only' for value in sectors.values())
    raw_periods = {period for value in sectors.values() for period in value['periods']}
    periods = sorted({re.sub(r'^(\d{4}-\d{2})-\d{2}$', r'\1', period) for period in raw_periods})
    return {
        'status': 'available' if available else 'unavailable',
        'district': {'name': district.name, 'slug': district.slug},
        'overview': {'available_sectors': available, 'partial_sectors': partial, 'state_only_sectors': state_only,
                     'total_sectors': len(ALL_SECTORS), 'periods': periods},
        'sectors': sectors,
        'coverage': coverage,
    }
