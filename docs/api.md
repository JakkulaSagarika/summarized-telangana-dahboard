# Backend architecture and API

## Architecture and schema

```mermaid
flowchart LR
  Sources[CSV and Excel sources] --> Importer[Django import command]
  Boundaries[District shapefile] --> Importer
  Importer --> Catalog[(PostgreSQL)]
  Catalog --> API[Django REST Framework]
  API --> Client[React dashboard or API client]
```

The backend uses four existing models. No sector-specific tables or migrations are required because the source datasets have different grains and column sets.

| Model | Role |
|---|---|
| `District` | Current district boundary, canonical name/slug, and GeoJSON geometry. |
| `DistrictAlias` | Reviewed, unresolved, or historical source district labels and crosswalk decisions. |
| `SourceDataset` | Source filename/path, content hash, sector/scope, reporting periods, import status, row counts, coverage, aggregates, and issues. |
| `DatasetRecord` | Source-faithful row or documented aggregate, with sheet/row provenance, source district, period, raw values, parsed values, and optional canonical district. |

`DatasetRecordSerializer` controls record output; source summaries, district coverage, sector catalog, and administrative responses use dedicated DRF serializers. New datasets should continue to use this shared source catalog and observation model unless a source requires a distinct relational query model.

## Common behavior

- All endpoints are read-only `GET` endpoints and return JSON.
- `status` is `available` when matching data exists and `unavailable` when no matching data exists. Missing data is not represented as zero.
- Query errors and HTTP errors use `{"error":{"code":"...","message":"...","fields":{...}}}`. An unknown API route returns HTTP 404 with the same error envelope.
- `sector` accepts the nine planned keys below. Legacy source-sector aliases remain accepted.
- `year` accepts a calendar year (`2020`) or fiscal year (`2019-20`). Calendar year filters include observations in that calendar year and fiscal-year records spanning that year. A source without a reporting period is listed in `unavailable_sources` for a state query and contributes no district records for that year.
- District pagination defaults to 100 rows and is capped at 500. `offset` defaults to 0.
- Source rows and imported-record counts are scoped to the requested year when the source has sufficient period detail. Aggregates that cannot be separated by year are returned empty and marked `matched_aggregate_not_separable`.

## Planned sectors

| API `sector` key | Stored source sector |
|---|---|
| `birth_death` | `births_deaths` |
| `education` | `education` |
| `ev_stations` | `mobility` |
| `health` | `health` |
| `rainfall` | `rainfall` |
| `agriculture` | `agriculture` |
| `literacy` | `literacy` |
| `crop_analytics` | `crops_district` |
| `construction_workers_welfare` | `construction_workers_welfare` |

`GET /api/sectors/` returns all nine planned keys, current source availability, source counts, available periods, and the state/district retrieval paths. Sectors with no usable imported source remain in the catalog with `status: unavailable`.

## Endpoints

| Method and path | Query parameters | Purpose |
|---|---|---|
| `GET /api/health/` | — | Service health. |
| `GET /api/sectors/` | — | Planned-sector catalog and availability. |
| `GET /api/statistics/` | `sector`, `year`, `include_records`, `include_visualizations`, `visualizations_only`, `limit`, `offset` | State-level source aggregates, coverage, provenance, and import issues. Set `include_records=true` with a sector and year to retrieve paginated source-faithful rows for Explore. Set `include_visualizations=true&visualizations_only=true` to retrieve compact chart data for the homepage without delaying the normal state aggregate request. The aggregate response remains the default. Omit `sector` to retrieve all available state sources. National sources are excluded. |
| `GET /api/districts/` | — | Current district list with geometry availability and sector/source coverage. |
| `GET /api/districts/geojson/` | — | Current district FeatureCollection. |
| `GET /api/districts/<slug>/statistics/` | `sector`, `year`, `limit`, `offset` | District-level source records and aggregates. Sector aliases and year filtering work the same as the state endpoint. |
| `GET /api/administrative/summary/` | — | District inventory and source-observed municipality, gram panchayat, and municipal-corporation counts. |
| `GET /api/administrative/units/` | `type`, `district`, `limit`, `offset` | Paginated source-listed entity names. `type` is `municipality`, `gram_panchayat`, or `municipal_corporation`; `district` is a current district slug. |

Example requests:

```text
GET /api/statistics/?sector=agriculture&year=2019-20
GET /api/statistics/?include_visualizations=true&visualizations_only=true
GET /api/statistics/?sector=rainfall&year=2020&include_records=true&limit=100&offset=0
GET /api/statistics/?sector=health&year=2025
GET /api/districts/adilabad/statistics/?sector=rainfall&year=2020&limit=100
GET /api/administrative/summary/
GET /api/administrative/units/?type=gram_panchayat&district=adilabad&limit=100&offset=0
```

## Administrative source scope

The current boundary source supports a 33-district inventory. Municipality, gram panchayat, and municipal corporation entities come from the named sheets of `BirthDeathData.xlsx`. The APIs report distinct source-listed entities and mapped district coverage, not official statewide totals: the workbook gives no reporting period and does not state that its lists are exhaustive. Current observed counts are 166 municipalities across 32 mapped districts, 12,235 gram panchayats across 31, and 22 municipal corporations across 9. Responses label this as source-observed and preserve the original district label where it could not be mapped.

## Data limitations surfaced by the API

- Missing sector data, unavailable reporting periods, unresolved district labels, and source issues are returned as status/provenance metadata; no values are imputed.
- Rainfall rows are year-filterable; measurement units and the meaning of source sentinel/outlier values remain unspecified in the source.
- Construction Workers Welfare responses expose year-level source-row counts and non-personal scheme catalogs. The source has no verified district mapping, and claimant-level data is not returned.
- The birth/death source has no reporting year. A request for a specific year identifies it under `unavailable_sources` rather than presenting undated counts as that year's values.
