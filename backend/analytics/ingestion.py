import csv
import hashlib
import json
import re
import unicodedata
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

import shapefile
from django.conf import settings
from django.db import transaction
from django.utils.text import slugify
from openpyxl import load_workbook
from pyproj import Transformer

from .models import DatasetRecord, District, DistrictAlias, SourceDataset

REPO_ROOT = settings.BASE_DIR.parent
RAW_ROOT = REPO_ROOT / 'data' / 'raw'
DISTRICT_SHP = REPO_ROOT / 'data/shapefile/20250818__Telangana_Shape_Files_District_Mandal/TS_District_Boundary_33/TS_District_Boundary_33_FINAL.shp'
GEOJSON_OUTPUT = REPO_ROOT / 'data/processed/telangana_districts.geojson'
BATCH_SIZE = 1000

# Reviewed spelling/short-name aliases only. Warangal Rural/Urban are deliberately unresolved:
# their historic areas cannot be assigned to current Warangal/Hanumakonda without a crosswalk.
APPROVED_ALIASES = {
    'Adilabad': ['ADILABAD'],
    'Bhadradri Kothagudem': ['BHADRADRI', 'KOTHAGUDEM'],
    'Hanumakonda': ['Hanamkonda'],
    'Hyderabad': ['HYDEABAD'],
    'Jagtial': ['Jagital'],
    'Jangoan': ['Jangaon'],
    'Jayashankar Bhupalpally': ['Jayashankar', 'Jayashanker', 'Jayashankar Bhupalpalli', 'Jayashankar Bhupalapally'],
    'Jogulamba Gadwal': ['Jogulamba', 'Gadwal'],
    'Kamareddy': ['Kamareddy'],
    'Karimnagar': ['Karimnagar'],
    'Khammam': ['Khammam'],
    'Kumurambheem Asifabad': ['Kumuram Bheem', 'Kumuram Bheem Asifabad', 'Komaram Bheem', 'Komaram Bheem Asifabad', 'Asifabad'],
    'Mahabubabad': ['Mahabubad'],
    'Mahabubnagar': ['Mahaboobnagar', 'Mahabubna gar', 'Mahabunaga r'],
    'Mancherial': ['Manchirial'],
    'Medak': ['Medak'],
    'Medchal_Malkajgiri': ['Medchal', 'Medchal Malkajgiri', 'Medchal-Malkajigiri', 'Medchal Malkajigiri', 'Medchal Malkajagiri', 'Medchal Malkajiri', 'Mdchal Malkajgiri', 'Malkajgiri Medchal'],
    'Mulugu': ['Mulugu'],
    'Nagarkurnool': ['Nagar Kurnool', 'Nagarkurno ol'],
    'Nalgonda': ['Nalgonda (D)'],
    'Narayanpet': ['Narayanapet'],
    'Nirmal': ['Nirmal'],
    'Nizamabad': ['Nizambad'],
    'Peddapalli': ['Pedapally', 'Peddapalli'],
    'Rajanna Sircilla': ['Rajanna', 'Sircilla', 'Rajanna Siricilla'],
    'Rangareddy': ['Ranga Reddy', 'Ranga Redddy', 'Ranga ReddyDist,'],
    'Sangareddy': ['Sanga Reddy', 'Sanga ReddyDist,'],
    'Siddipet': ['Siddipet'],
    'Suryapet': ['Suryapet'],
    'Vikarabad': ['Vikarabad'],
    'Wanaparthy': ['Wanaparathy'],
    'Warangal': ['Warangal'],
    'Yadadri Bhuvanagiri': ['Yadadri'],
}
HISTORICAL_UNRESOLVED = {
    'Warangal (R)': 'Historical Warangal Rural; no verified allocation to current districts.',
    'Warangal Rural': 'Historical Warangal Rural; no verified allocation to current districts.',
    'Warangal (U)': 'Historical Warangal Urban; no verified allocation to current districts.',
    'Warangal Urban': 'Historical Warangal Urban; no verified allocation to current districts.',
}


def normalize_district(value):
    normalized = unicodedata.normalize('NFKD', str(value or '')).encode('ascii', 'ignore').decode('ascii').lower()
    return re.sub(r'[^a-z0-9]+', '', normalized)


HISTORICAL_UNRESOLVED_NORMALIZED = {
    normalize_district(alias): note for alias, note in HISTORICAL_UNRESOLVED.items()
}


def json_safe(value):
    if value is None:
        return None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def clean_cell(value):
    if value is None:
        return None
    if isinstance(value, str):
        return None if not value.strip() else value
    return json_safe(value)


def typed_cell(value):
    """Parse numeric-looking cells for analysis, retaining the untouched value separately."""
    raw = clean_cell(value)
    if not isinstance(raw, str):
        return raw
    if re.fullmatch(r'[+-]?\d+', raw.strip()) and not re.fullmatch(r'[+-]?0\d+', raw.strip()):
        try:
            return int(raw.strip())
        except ValueError:
            return raw
    if re.fullmatch(r'[+-]?(?:\d+\.\d*|\d*\.\d+)(?:[eE][+-]?\d+)?', raw.strip()):
        try:
            return float(raw.strip())
        except ValueError:
            return raw
    return raw


def dataset_info(path):
    relative = path.relative_to(REPO_ROOT).as_posix() if path.is_relative_to(REPO_ROOT) else path.name
    lower = relative.lower()
    if 'all-india' in lower:
        sector, scope = 'crops_national', SourceDataset.Scope.NATIONAL
    elif '/agri/' in lower:
        sector, scope = 'agriculture', SourceDataset.Scope.TELANGANA
    elif '/education/' in lower:
        sector = 'literacy' if 'literacy' in lower else 'education'
        scope = SourceDataset.Scope.TELANGANA
    elif '/crop/' in lower:
        sector, scope = 'crops_district', SourceDataset.Scope.TELANGANA
    elif 'birthdeath' in lower:
        sector, scope = 'births_deaths', SourceDataset.Scope.TELANGANA
    elif 'health department' in lower:
        sector, scope = 'health', SourceDataset.Scope.TELANGANA
    elif 'ev_charging' in lower:
        sector, scope = 'mobility', SourceDataset.Scope.TELANGANA
    elif 'rainfall' in lower:
        sector, scope = 'rainfall', SourceDataset.Scope.TELANGANA
    elif 'schemedata' in lower or 'construction_workers_welfare' in lower:
        sector, scope = 'construction_workers_welfare', SourceDataset.Scope.TELANGANA
    else:
        sector, scope = 'other', SourceDataset.Scope.TELANGANA
    return relative, sector, scope


def file_years(path):
    text = path.name
    years = re.findall(r'20\d{2}[-_]\d{2}', text)
    years += re.findall(r'20\d{2}-20\d{2}', text)
    return sorted({year.replace('_', '-') for year in years})


def year_from_period(period):
    match = re.match(r'(20\d{2})', str(period or ''))
    return int(match.group(1)) if match else None


def value_for_header(row, fragment):
    for key, value in row.items():
        if fragment in str(key).strip().lower():
            return value
    return None


def _raw_values(headers, row):
    raw, typed = {}, {}
    for index, header in enumerate(headers):
        key = str(header).strip() if header is not None and str(header).strip() else f'column_{index + 1}'
        value = row[index] if index < len(row) else None
        # Preserve duplicate headings without overwriting source columns.
        if key in raw:
            key = f'{key}__{index + 1}'
        raw[key] = clean_cell(value)
        typed[key] = typed_cell(value)
    return raw, typed


def boundary_features():
    reader = shapefile.Reader(str(DISTRICT_SHP), encoding='utf-8')
    fields = [field[0] for field in reader.fields[1:]]
    transformer = Transformer.from_crs('EPSG:32644', 'EPSG:4326', always_xy=True)

    def transform_coordinates(coordinates):
        if isinstance(coordinates, (list, tuple)) and len(coordinates) >= 2 and all(isinstance(v, (int, float)) for v in coordinates[:2]):
            lon, lat = transformer.transform(coordinates[0], coordinates[1])
            return [round(lon, 7), round(lat, 7)]
        return [transform_coordinates(item) for item in coordinates]

    features = []
    for shape_record in reader.iterShapeRecords():
        properties = {key: json_safe(value) for key, value in zip(fields, shape_record.record)}
        geometry = shape_record.shape.__geo_interface__
        features.append({
            'type': 'Feature',
            'properties': properties,
            'geometry': {'type': geometry['type'], 'coordinates': transform_coordinates(geometry['coordinates'])},
        })
    return features


def seed_districts_and_aliases(write_geojson=True):
    features = boundary_features()
    alias_targets = {}
    for feature in features:
        name = feature['properties'].get('DISTRICT_N')
        if not name:
            continue
        slug = slugify(name.replace('_', '-'))
        district, _ = District.objects.update_or_create(
            slug=slug,
            defaults={
                'name': name,
                'geometry_geojson': feature['geometry'],
                'boundary_properties': feature['properties'],
                'boundary_source': DISTRICT_SHP.relative_to(REPO_ROOT).as_posix(),
            },
        )
        alias_targets[normalize_district(name)] = (name, district)
    for district_name, aliases in APPROVED_ALIASES.items():
        district = District.objects.get(name=district_name)
        for alias in [district_name, *aliases]:
            normalized = normalize_district(alias)
            existing = alias_targets.get(normalized)
            if existing and existing[1].id != district.id:
                continue
            alias_targets[normalized] = (alias, district)
            DistrictAlias.objects.update_or_create(
                normalized_name=normalized,
                year_start__isnull=True,
                year_end__isnull=True,
                defaults={
                    'source_name': alias,
                    'district': district,
                    'status': DistrictAlias.Status.APPROVED,
                    'note': 'Canonical boundary label or reviewed spelling alias.',
                },
            )
    for alias, note in HISTORICAL_UNRESOLVED.items():
        normalized = normalize_district(alias)
        DistrictAlias.objects.update_or_create(
            normalized_name=normalized,
            year_start__isnull=True,
            year_end__isnull=True,
            defaults={
                'source_name': alias,
                'district': None,
                'status': DistrictAlias.Status.HISTORICAL_COMPOSITE,
                'note': note,
            },
        )
    if write_geojson:
        GEOJSON_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        collection = {'type': 'FeatureCollection', 'features': features}
        GEOJSON_OUTPUT.write_text(json.dumps(collection, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    return features, alias_targets


def _resolve(raw_name, aliases, observed_unmapped):
    if raw_name is None or not str(raw_name).strip():
        return None
    key = normalize_district(raw_name)
    match = aliases.get(key)
    if match:
        return match[1]
    observed_unmapped[str(raw_name)] += 1
    return None


def _csv_rows(path):
    handle = path.open('r', encoding='utf-8-sig', errors='replace', newline='')
    sample = handle.read(8192)
    handle.seek(0)
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=',;\t|')
    except csv.Error:
        dialect = csv.excel
    return handle, csv.DictReader(handle, dialect=dialect)


def _period_for_row(row, fallback):
    for key, value in row.items():
        if key and ('year' in str(key).lower()) and value is not None and str(value).strip():
            return str(value).strip()
    date_value = next((value for key, value in row.items() if key and str(key).strip().lower() == 'date'), None)
    parsed_date = _parse_rainfall_date(date_value)
    if parsed_date:
        return parsed_date
    return fallback or None


def _parse_rainfall_date(value):
    text = str(value or '').strip()
    for date_format in ('%d-%m-%Y', '%d-%m-%Y %H:%M', '%d-%b-%y', '%Y-%m-%d', '%Y/%m/%d'):
        try:
            return datetime.strptime(text, date_format).date().isoformat()
        except ValueError:
            continue
    return None


def _district_value(row):
    for key, value in row.items():
        if key and 'district' in str(key).lower() and value is not None and str(value).strip():
            return str(value)
    return None


def _numeric(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        number = Decimal(str(value).replace(',', '').strip())
        return number if number.is_finite() else None
    except (InvalidOperation, ValueError):
        return None


def _aggregation_accumulator(sector):
    return {
        'education': defaultdict(lambda: {'sum': Decimal(0), 'observations': 0, 'districts': set()}),
        'agriculture': defaultdict(lambda: {'sum': Decimal(0), 'observations': 0, 'districts': set()}),
        'births_deaths': defaultdict(lambda: {'total': Decimal(0), 'male': Decimal(0), 'female': Decimal(0), 'observations': 0, 'mismatch_count': 0, 'districts': set()}),
        'health': defaultdict(lambda: {'source_row_count': 0, 'districts': set()}),
        'mobility': {'station_records': 0, 'valid_coordinate_records': 0, 'districts': set()},
    }.get(sector)


def _update_aggregate(aggregates, sector, values, district, period, record_type):
    if aggregates is None or not district:
        return
    if sector == 'education':
        for key, value in values.items():
            label = str(key).casefold()
            if not any(term in label for term in ('school', 'enrollment', 'college', 'seat', 'dropout')) or 'rate' in label or 'estimated' in label:
                continue
            number = _numeric(value)
            if number is not None:
                metric = aggregates[key]
                metric['sum'] += number
                metric['observations'] += 1
                metric['districts'].add(district.name)
    elif sector == 'agriculture':
        value = _numeric(values.get('value'))
        note = values.get('note')
        measure = values.get('area_production')
        if value is None or not note or not measure:
            return
        dimensions = (
            str(period or ''), str(values.get('crop_type') or ''), str(values.get('crop_name') or ''),
            str(values.get('season') or ''), str(measure), str(note),
        )
        item = aggregates[dimensions]
        item['sum'] += value
        item['observations'] += 1
        item['districts'].add(district.name)
    elif sector == 'births_deaths' and record_type == 'birth_death' and values.get('entity_level') == 'district':
        event = str(values.get('event_type') or 'unknown')
        item = aggregates[(event, str(values.get('count_label') or 'district count'))]
        for key in ('total', 'male', 'female'):
            number = _numeric(values.get('count' if key == 'total' else key))
            if number is not None:
                item[key] += number
        total, male, female = (_numeric(values.get(key)) for key in ('count', 'male', 'female'))
        if total is not None and male is not None and female is not None and total != male + female:
            item['mismatch_count'] += 1
        item['observations'] += 1
        item['districts'].add(district.name)
    elif sector == 'health' and record_type == 'health_monthly_aggregate':
        month = str(values.get('month') or period or '')
        item = aggregates[month]
        item['source_row_count'] += int(values.get('source_row_count') or 0)
        item['districts'].add(district.name)
    elif sector == 'mobility':
        aggregates['station_records'] += 1
        lat, lon = _numeric(values.get('Latitude')), _numeric(values.get('Longitude'))
        if lat is not None and lon is not None and Decimal(-90) <= lat <= Decimal(90) and Decimal(-180) <= lon <= Decimal(180):
            aggregates['valid_coordinate_records'] += 1
        aggregates['districts'].add(district.name)


def _serialize_aggregates(sector, accumulator):
    if not accumulator:
        return {}
    if sector == 'education':
        return {'metrics': [
            {'name': key, 'sum': float(value['sum']), 'observations': value['observations'], 'districts_covered': len(value['districts'])}
            for key, value in sorted(accumulator.items())
        ]}
    if sector == 'agriculture':
        return {'metrics': [
            {
                'period': key[0] or None, 'crop_type': key[1] or None, 'crop_name': key[2] or None,
                'season': key[3] or None, 'measure': key[4], 'unit_note': key[5],
                'sum': float(value['sum']), 'observations': value['observations'], 'districts_covered': len(value['districts']),
            }
            for key, value in sorted(accumulator.items())
        ]}
    if sector == 'births_deaths':
        return {'district_totals': [
            {
                'event_type': key[0], 'source_count_label': key[1],
                'total': float(value['total']), 'male': float(value['male']), 'female': float(value['female']),
                'observations': value['observations'], 'districts_covered': len(value['districts']),
                'source_rows_where_total_differs_from_sex_sum': value['mismatch_count'],
                'period': None,
            }
            for key, value in sorted(accumulator.items())
        ]}
    if sector == 'health':
        return {'monthly_observation_counts': [
            {'period': key, 'source_row_count': value['source_row_count'], 'districts_covered': len(value['districts'])}
            for key, value in sorted(accumulator.items())
        ]}
    if sector == 'mobility':
        return {
            'charging_station_records': accumulator['station_records'],
            'records_with_valid_coordinates': accumulator['valid_coordinate_records'],
            'districts_covered': len(accumulator['districts']),
        }
    return {}


def _workbook_birthdeath(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    for sheet in workbook.worksheets:
        iterator = sheet.iter_rows(values_only=True)
        headers = next(iterator, ())
        if sheet.title.upper() in ('BIRTH COUNT', 'DEATH_COUNT'):
            blocks = [(0, 'district'), (5, 'gram_panchayat'), (10, 'municipality'), (15, 'municipal_corporation')]
            for row_number, row in enumerate(iterator, start=2):
                for block_index, (start, level) in enumerate(blocks):
                    district_name = row[start] if start < len(row) else None
                    if district_name is None or not str(district_name).strip():
                        continue
                    count_header = headers[start + 1] if start + 1 < len(headers) else 'count'
                    raw = {
                        'district': clean_cell(district_name),
                        'entity_level': level,
                        'count_label': str(count_header).strip() if count_header else None,
                        'count': clean_cell(row[start + 1] if start + 1 < len(row) else None),
                        'male': clean_cell(row[start + 2] if start + 2 < len(row) else None),
                        'female': clean_cell(row[start + 3] if start + 3 < len(row) else None),
                        'source_headers': [clean_cell(x) for x in headers[start:start + 4]],
                    }
                    typed = {key: typed_cell(value) for key, value in raw.items()}
                    typed['event_type'] = 'birth' if 'BIRTH' in sheet.title.upper() else 'death'
                    yield sheet.title, row_number, f'block_{block_index + 1}', 'birth_death', str(district_name), None, raw, typed
        else:
            # These sheets place birth and death blocks side by side; blank spacer columns vary.
            blocks = [(0, 'birth'), (7, 'death')]
            if sheet.title.upper() == 'GRAM PANCHAYAT':
                blocks = [(0, 'birth'), (6, 'death')]
            elif sheet.title.upper() in ('MUNICIPALITY', 'MUNICIPAL CORPORATIN'):
                blocks = [(0, 'birth'), (7, 'death')]
            for row_number, row in enumerate(iterator, start=2):
                for block_index, (start, event) in enumerate(blocks):
                    district_name = row[start] if start < len(row) else None
                    if district_name is None or not str(district_name).strip():
                        continue
                    entity_name = row[start + 1] if start + 1 < len(row) else None
                    if entity_name is None or not str(entity_name).strip():
                        continue
                    level = 'gram_panchayat' if sheet.title.upper() == 'GRAM PANCHAYAT' else ('municipal_corporation' if 'CORPORAT' in sheet.title.upper() else 'municipality')
                    raw = {
                        'district': clean_cell(district_name),
                        'entity_name': clean_cell(entity_name),
                        'entity_level': level,
                        'event_type': event,
                        'count': clean_cell(row[start + 2] if start + 2 < len(row) else None),
                        'male': clean_cell(row[start + 3] if start + 3 < len(row) else None),
                        'female': clean_cell(row[start + 4] if start + 4 < len(row) else None),
                        'source_headers': [clean_cell(x) for x in headers[start:start + 5]],
                    }
                    typed = {key: typed_cell(value) for key, value in raw.items()}
                    yield sheet.title, row_number, f'block_{block_index + 1}_{event}', 'birth_death', str(district_name), None, raw, typed


def _health_aggregates(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    rows_seen = 0
    for sheet in workbook.worksheets:
        iterator = sheet.iter_rows(values_only=True)
        headers = next(iterator, ())
        indexes = {str(value).strip(): index for index, value in enumerate(headers) if value is not None}
        # Only these fields are read. Patient identifiers stay in memory and never enter a model/API payload.
        district_idx = indexes.get('districtName')
        id_idx = indexes.get('uniqueId')
        date_idx = indexes.get('date')
        groups = {}
        for row_number, row in enumerate(iterator, start=2):
            if not any(value is not None and str(value).strip() for value in row):
                continue
            rows_seen += 1
            district_name = row[district_idx] if district_idx is not None and district_idx < len(row) else None
            district_name = str(district_name).strip() if district_name is not None and str(district_name).strip() else None
            date_value = row[date_idx] if date_idx is not None and date_idx < len(row) else None
            month = sheet.title.replace('_', '-')
            key = district_name or ''
            group = groups.setdefault(key, {'source_names': set(), 'ids': set(), 'row_count': 0, 'date_min': None, 'date_max': None})
            if district_name:
                group['source_names'].add(district_name)
            group['row_count'] += 1
            if id_idx is not None and id_idx < len(row) and row[id_idx] is not None and str(row[id_idx]).strip():
                group['ids'].add(str(row[id_idx]).strip())
            if date_value is not None:
                date_text = json_safe(date_value)
                group['date_min'] = date_text if group['date_min'] is None else min(group['date_min'], date_text)
                group['date_max'] = date_text if group['date_max'] is None else max(group['date_max'], date_text)
        for group in groups.values():
            source_names = sorted(group['source_names'])
            # All identifiable rows and lab-result fields are discarded; only this aggregate is yielded.
            district_name = source_names[0] if len(source_names) == 1 else None
            values = {
                'aggregate_level': 'district_month',
                'source_district_names': source_names,
                'month': month,
                'source_row_count': group['row_count'],
                'distinct_source_ids': len(group['ids']),
                'date_min': group['date_min'],
                'date_max': group['date_max'],
                'privacy_note': 'Aggregated; individual identifiers, ages, genders, facilities, and test results were not stored.',
            }
            yield sheet.title, 0, f'{normalize_district(district_name)}_{month}', 'health_monthly_aggregate', district_name, month, values, values.copy()
    return rows_seen


def _construction_workers_aggregates(path):
    """Yield safe scheme catalog rows and aggregated benefit counts only.

    The worker sheet includes direct identifiers, bank/payment details, and
    claim narratives. Those fields are excluded because the generic district
    API returns record payloads without authentication.
    """
    workbook = load_workbook(path, read_only=True, data_only=True)
    for sheet_name, record_type in (('Scheme', 'scheme_catalog'), ('SubScheme', 'subscheme_catalog')):
        sheet = workbook[sheet_name]
        iterator = sheet.iter_rows(values_only=True)
        headers = next(iterator, ())
        keys = [str(value).strip() if value is not None else '' for value in headers]
        for row_number, row in enumerate(iterator, start=2):
            raw, values = _raw_values(keys, row)
            if any(value is not None for value in raw.values()):
                yield sheet_name, row_number, '', record_type, None, None, raw, values

    sheet = workbook['Worker_scheme_data']
    iterator = sheet.iter_rows(values_only=True)
    headers = next(iterator, ())
    indexes = {str(value).strip(): i for i, value in enumerate(headers) if value is not None}
    groups = {}
    for row_number, row in enumerate(iterator, start=2):
        if not any(value is not None and str(value).strip() for value in row):
            continue
        year_value = row[indexes['reg_year']] if indexes['reg_year'] < len(row) else None
        try:
            year = int(year_value)
            if year < 1900 or year > 2100:
                year = None
        except (TypeError, ValueError):
            year = None

        key = year
        group = groups.setdefault(key, {'source_row': row_number, 'count': 0})
        group['count'] += 1

    for year, group in sorted(groups.items(), key=lambda item: item[0] or 0):
        values = {
            'aggregate_level': 'registration_year',
            'registration_year': year,
            'source_row_count': group['count'],
            'privacy_note': 'Year-level source-record count only; worker, location, scheme selection, contact, bank, payment and claim details were not stored.',
        }
        yield 'Worker_scheme_data', group['source_row'], str(year), 'scheme_benefit_aggregate', None, str(year) if year else None, values, values.copy()
    workbook.close()


def _read_records(path, fallback_period):
    if path.suffix.lower() == '.csv':
        handle, reader = _csv_rows(path)
        try:
            for row_number, row in enumerate(reader, start=2):
                raw = {}
                values = {}
                for key, value in row.items():
                    key = key if key is not None else f'overflow_column_{len(raw) + 1}'
                    raw[key] = clean_cell(value)
                    values[key] = typed_cell(value)
                yield '', row_number, '', 'row', _district_value(row), _period_for_row(row, fallback_period), raw, values
        finally:
            handle.close()
        return
    if path.name.lower().startswith('birthdeath'):
        yield from _workbook_birthdeath(path)
        return
    if 'health department' in path.name.lower():
        yield from _health_aggregates(path)
        return
    if 'schemedata' in path.name.lower() or 'construction_workers_welfare' in path.as_posix().lower():
        yield from _construction_workers_aggregates(path)
        return
    workbook = load_workbook(path, read_only=True, data_only=True)
    for sheet in workbook.worksheets:
        iterator = sheet.iter_rows(values_only=True)
        headers = next(iterator, ())
        keys = [str(value).strip() if value is not None else '' for value in headers]
        for row_number, row in enumerate(iterator, start=2):
            raw, values = _raw_values(keys, row)
            if not any(value is not None for value in raw.values()):
                continue
            row_map = {key: values.get(key) for key in values}
            source_district = _district_value(row_map)
            period = _period_for_row(row_map, fallback_period)
            yield sheet.title, row_number, '', 'row', source_district, period, raw, values


def import_source_file(path, aliases, dry_run=False, row_limit=None, source_key=None):
    relative, sector, scope = dataset_info(path)
    if source_key:
        relative = source_key
    content = path.read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    years = file_years(path)
    period_label = years[0] if len(years) == 1 else (f'{years[0]} to {years[-1]}' if years else '')
    if path.name.lower().startswith('health department'):
        period_label = '2025-09 to 2026-06'
        years = [f'{y:04d}-{m:02d}' for y, start, end in [(2025, 9, 12), (2026, 1, 6)] for m in range(start, end + 1)]
    if 'ev_charging_stations_details_april_2024' in path.name.lower():
        period_label = 'April 2024'
        years = ['2024']
    if sector == 'construction_workers_welfare':
        workbook = load_workbook(path, read_only=True, data_only=True)
        sheet = workbook['Worker_scheme_data']
        iterator = sheet.iter_rows(values_only=True)
        headers = next(iterator, ())
        indexes = {str(value).strip(): i for i, value in enumerate(headers) if value is not None}
        years = sorted({str(int(row[indexes['reg_year']])) for row in iterator
                        if indexes.get('reg_year') is not None and indexes['reg_year'] < len(row)
                        and isinstance(row[indexes['reg_year']], (int, float))})
        workbook.close()
        period_label = f"Registration years {years[0]} to {years[-1]}" if years else ''
    if 'All-India' in path.name:
        with path.open(encoding='utf-8-sig', newline='') as handle:
            headers = next(csv.reader(handle), [])
        years = sorted({match for header in headers for match in re.findall(r'20\d{2}-\d{2}', header)})
        period_label = f'{years[0]} to {years[-1]}' if years else ''
    is_lfs = content.startswith(b'version https://git-lfs.github.com/spec/v1')
    if dry_run:
        if is_lfs:
            return {'file': relative, 'status': 'unavailable', 'source_rows': 0, 'imported_records': 0, 'reason': 'Git LFS content is not present'}
        count = 0
        physical_source_rows = 0
        source_row_keys = set()
        observed_periods = set()
        invalid_rainfall_dates = 0
        construction_year_counts = Counter()
        construction_schemes = []
        construction_subschemes = []
        for record in _read_records(path, period_label):
            sheet, row_number, _, record_type, _, period, raw, values = record
            count += 1
            if record_type in ('health_monthly_aggregate', 'scheme_benefit_aggregate'):
                physical_source_rows += int(values.get('source_row_count') or 0)
            elif 'birthdeath' in path.name.lower():
                source_row_keys.add((sheet, row_number))
            else:
                physical_source_rows += 1
            if sector == 'rainfall':
                if period:
                    observed_periods.add(str(period))
                elif raw.get('date'):
                    invalid_rainfall_dates += 1
            if record_type == 'scheme_benefit_aggregate':
                construction_year_counts[str(values.get('registration_year') or 'unknown')] += int(values.get('source_row_count') or 0)
            elif record_type == 'scheme_catalog':
                construction_schemes.append(values)
            elif record_type == 'subscheme_catalog':
                construction_subschemes.append(values)
            if row_limit and count >= row_limit:
                break
        if 'birthdeath' in path.name.lower():
            physical_source_rows = len(source_row_keys)
        if sector == 'rainfall' and observed_periods:
            years = sorted({period[:4] for period in observed_periods})
        return {'file': relative, 'status': 'dry-run', 'source_rows': physical_source_rows, 'imported_records': count, 'years': years}

    existing_at_path = SourceDataset.objects.filter(relative_path=relative).first()
    if existing_at_path:
        if existing_at_path.content_sha256 == digest:
            return {
                'file': relative, 'status': 'already_imported' if existing_at_path.status == SourceDataset.Status.IMPORTED else existing_at_path.status,
                'source_rows': existing_at_path.source_row_count,
                'imported_records': existing_at_path.imported_record_count,
                'years': existing_at_path.data_years,
            }
        raise ValueError(f'Source path already exists with different or non-imported content: {relative}; choose a new source key to preserve the existing dataset.')

    existing_duplicate = SourceDataset.objects.filter(
        content_sha256=digest,
        status=SourceDataset.Status.IMPORTED,
    ).exclude(relative_path=relative).order_by('relative_path').first()
    with transaction.atomic():
        source, _ = SourceDataset.objects.get_or_create(relative_path=relative, defaults={
            'filename': path.name, 'sector': sector, 'scope': scope,
        })
        source.filename, source.sector, source.scope = path.name, sector, scope
        source.content_sha256 = digest
        source.period_label = period_label
        source.data_years = years
        source.issues = []
        source.coverage = {}
        source.state_aggregates = {}
        source.source_row_count = 0
        source.imported_record_count = 0
        source.duplicate_of = None
        if is_lfs:
            source.status = SourceDataset.Status.UNAVAILABLE
            source.issues = ['Git LFS pointer present; source payload is unavailable.']
            source.records.all().delete()
            source.save()
            return {'file': relative, 'status': source.status, 'source_rows': 0, 'imported_records': 0, 'reason': source.issues[0]}
        if existing_duplicate:
            source.status = SourceDataset.Status.DUPLICATE
            source.duplicate_of = existing_duplicate
            source.issues = [f'Identical SHA-256 content to {existing_duplicate.relative_path}; rows not imported twice.']
            source.records.all().delete()
            source.save()
            return {'file': relative, 'status': source.status, 'source_rows': 0, 'imported_records': 0, 'duplicate_of': existing_duplicate.relative_path}
        source.status = SourceDataset.Status.IMPORTED
        source.save()
        source.records.all().delete()
        cache = dict(aliases)
        coverage = Counter()
        unmapped = Counter()
        aggregates = _aggregation_accumulator(sector)
        objects = []
        source_rows = 0
        birthdeath_source_rows = set()
        parsed_records = 0
        imported = 0
        observed_periods = set()
        invalid_rainfall_dates = 0
        construction_year_counts = Counter()
        construction_schemes = []
        construction_subschemes = []
        for sheet, row_number, record_key, record_type, district_name, period, raw, values in _read_records(path, period_label):
            parsed_records += 1
            if row_limit and parsed_records > row_limit:
                parsed_records -= 1
                break
            if record_type in ('health_monthly_aggregate', 'scheme_benefit_aggregate'):
                source_rows += int(values.get('source_row_count') or 0)
            elif 'birthdeath' in path.name.lower():
                birthdeath_source_rows.add((sheet, row_number))
            else:
                source_rows += 1
            if sector == 'rainfall':
                if period:
                    observed_periods.add(str(period))
                elif raw.get('date'):
                    invalid_rainfall_dates += 1
            if record_type == 'scheme_benefit_aggregate':
                construction_year_counts[str(values.get('registration_year') or 'unknown')] += int(values.get('source_row_count') or 0)
            elif record_type == 'scheme_catalog':
                construction_schemes.append(values)
            elif record_type == 'subscheme_catalog':
                construction_subschemes.append(values)
            district = _resolve(district_name, cache, unmapped)
            if district:
                coverage[district.name] += int(values.get('source_row_count') or 1) if record_type == 'scheme_benefit_aggregate' else 1
                _update_aggregate(aggregates, sector, values, district, period, record_type)
            objects.append(DatasetRecord(
                source_dataset=source,
                source_row=row_number,
                source_sheet=sheet,
                record_key=record_key,
                record_type=record_type,
                source_district_name=str(district_name) if district_name is not None else None,
                district=district,
                observation_period=str(period) if period is not None else None,
                raw_values=raw,
                values=values,
            ))
            if len(objects) >= BATCH_SIZE:
                DatasetRecord.objects.bulk_create(objects, batch_size=BATCH_SIZE)
                imported += len(objects)
                objects = []
        if objects:
            DatasetRecord.objects.bulk_create(objects, batch_size=BATCH_SIZE)
            imported += len(objects)
        if 'birthdeath' in path.name.lower():
            source_rows = len(birthdeath_source_rows)
        if sector == 'rainfall' and observed_periods:
            date_values = sorted(observed_periods)
            years = sorted({value[:4] for value in date_values})
            period_label = f'{date_values[0]} to {date_values[-1]}'
            source.data_years = years
            source.period_label = period_label
            if invalid_rainfall_dates:
                source.issues.append(f'{invalid_rainfall_dates} source rows have unparsed dates; raw date strings were retained and observation periods left blank.')
        if sector == 'construction_workers_welfare' and years:
            source.data_years = years
            source.period_label = period_label
        for raw_label in unmapped:
            normalized = normalize_district(raw_label)
            if not normalized:
                continue
            historical_note = HISTORICAL_UNRESOLVED.get(raw_label) or HISTORICAL_UNRESOLVED_NORMALIZED.get(normalized)
            status = DistrictAlias.Status.HISTORICAL_COMPOSITE if historical_note else DistrictAlias.Status.UNRESOLVED
            note = historical_note or 'No reviewed alias to a current district; retained without district assignment.'
            DistrictAlias.objects.update_or_create(
                normalized_name=normalized,
                year_start__isnull=True,
                year_end__isnull=True,
                defaults={'source_name': raw_label, 'district': None, 'status': status, 'note': note},
            )
        source.source_row_count = source_rows
        source.imported_record_count = imported
        source.coverage = {
            'mapped_district_records': dict(coverage),
            'unmapped_source_district_records': dict(unmapped),
            'rows_without_district': source_rows - sum(coverage.values()) - sum(unmapped.values()),
        }
        source.state_aggregates = _serialize_aggregates(sector, aggregates)
        if sector == 'construction_workers_welfare':
            source.state_aggregates = {
                'source_records_by_registration_year': [
                    {'year': year, 'source_record_count': count}
                    for year, count in sorted(construction_year_counts.items())
                ],
                'scheme_catalog': construction_schemes,
                'subscheme_catalog': construction_subschemes,
                'privacy_note': 'Worker sheet is represented only as counts by registration year; claimant-level and location-level values are not exposed.',
            }
        source.issues = list(source.issues or [])
        if row_limit:
            source.issues = [f'Partial import limited to first {row_limit} rows.']
        source.imported_at = __import__('django.utils.timezone', fromlist=['now']).now()
        source.save()
    return {
        'file': relative,
        'status': source.status,
        'source_rows': source_rows,
        'imported_records': imported,
        'mapped_districts': len(coverage),
        'unmapped_labels': len(unmapped),
        'years': years,
    }


def process_boundaries(dry_run=False):
    reader = shapefile.Reader(str(DISTRICT_SHP), encoding='utf-8')
    fields = [field[0] for field in reader.fields[1:]]
    names = [record['DISTRICT_N'] for record in reader.iterRecords(fields=fields)]
    if dry_run:
        return {'file': DISTRICT_SHP.relative_to(REPO_ROOT).as_posix(), 'status': 'dry-run', 'features': len(names), 'district_names': names}
    features, aliases = seed_districts_and_aliases(write_geojson=True)
    digest = hashlib.sha256(DISTRICT_SHP.read_bytes()).hexdigest()
    relative = DISTRICT_SHP.relative_to(REPO_ROOT).as_posix()
    SourceDataset.objects.update_or_create(relative_path=relative, defaults={
        'filename': DISTRICT_SHP.name,
        'sector': 'boundaries',
        'scope': SourceDataset.Scope.BOUNDARY,
        'content_sha256': digest,
        'period_label': 'Current district boundary supplied in 2025-08 package',
        'data_years': [],
        'status': SourceDataset.Status.IMPORTED,
        'source_row_count': len(features),
        'imported_record_count': len(features),
        'coverage': {'districts': names, 'output_geojson': GEOJSON_OUTPUT.relative_to(REPO_ROOT).as_posix(), 'source_crs': 'EPSG:32644', 'output_crs': 'EPSG:4326'},
        'issues': [],
    })
    return {'file': relative, 'status': 'imported', 'features': len(features), 'output_geojson': GEOJSON_OUTPUT.relative_to(REPO_ROOT).as_posix()}
