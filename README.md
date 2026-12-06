# Telangana State Analytics Portal

Telangana State Analytics Portal with a React statewide overview backed by Django APIs. The backend imports reviewed CSV/Excel sources and district boundaries into PostgreSQL. The overview uses API-provided values and periods and marks unavailable indicators explicitly.

## Project layout

- `frontend/` — React + Vite app foundation.
- `backend/config/` — Django settings and root routing.
- `backend/analytics/` — reusable source catalog, district mapping, import commands, and read-only API.
- `data/raw/` and `data/shapefile/` — original inputs; import commands read them without modifying them.
- `data/processed/telangana_districts.geojson` — generated WGS84 district boundaries.
- `docs/data-audit.md` — source schemas, district coverage, import results and limitations.

## Requirements

- Node.js 20.19+ and npm.
- Python 3.10+.
- PostgreSQL 14+ (tested with PostgreSQL 16).
- PostGIS is recommended for future spatial queries. Currently imported geometry is stored as GeoJSON in PostgreSQL JSONB, so PostGIS is not required to run the API.

## Environment and database

Create a local environment file from the template and generate a private Django key:

```sh
cp .env.example .env
python3 -c "import secrets; print(secrets.token_urlsafe(50))"
```

Set the generated key as `DJANGO_SECRET_KEY` and set your PostgreSQL password in `.env`. Do not commit `.env` or put credentials in source code. The file is ignored by Git.

Create the role and database using your own password:

```sql
CREATE ROLE telangana_app LOGIN PASSWORD 'your-strong-password';
CREATE DATABASE telangana_analytics OWNER telangana_app;
```

Set `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, and `POSTGRES_PORT` in `.env`. The default `POSTGRES_ENGINE` is `django.db.backends.postgresql`. To enable PostGIS later, install PostGIS for PostgreSQL, create the extension in the application database (`CREATE EXTENSION postgis;`), and configure Django's PostGIS backend and spatial models.

## Backend setup and data import

From the repository root:

```sh
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
python backend/manage.py check
python backend/manage.py migrate
python backend/manage.py import_datasets --dry-run
python backend/manage.py import_datasets
python backend/manage.py runserver 127.0.0.1:8000
```

The dry run parses files and reports row counts without database writes. Optional flags are `--only <path-substring>`, `--limit N`, and `--skip-boundaries`. Dataset import also processes the current district shapefile, writes the generated GeoJSON under `data/processed/`, and stores geometry JSON in PostgreSQL. To process the boundary separately, use `python backend/manage.py import_district_boundaries`.

Imports retain source filename/path, file hash, source row and worksheet, source district text, mapped district, period/year metadata and original values. Empty cells stay `null`. District aliases are reviewed; historical or ambiguous labels remain unmapped unless a verified crosswalk exists. Health data is reduced to monthly district aggregates during import; individual IDs, ages, genders, facilities and test results are not persisted or exposed by the API. See [docs/data-audit.md](docs/data-audit.md) before interpreting coverage.

## Models

- `District` stores current districts, slugs, source properties and GeoJSON geometry.
- `DistrictAlias` maps normalized source district labels to canonical districts with status and optional year bounds.
- `SourceDataset` catalogs each file, its sector/scope, hash, years, coverage, aggregates, issues and duplicate status.
- `DatasetRecord` stores source-faithful rows with raw and parsed JSON values, row/sheet provenance and optional district/period.

The flexible observation model supports varying source grains without assuming all sectors share columns, years or district coverage. National-level sources have separate scope and are excluded from Telangana APIs.

## API

Run the backend and use the [API and architecture guide](docs/api.md) for sector, state, district, year, and administrative endpoints, response formats, and source limitations. Every API response is read-only; missing source data is reported as unavailable rather than zero.

## Frontend

```sh
cd frontend
npm install
npm run dev
```

Vite normally serves on `http://127.0.0.1:5173` and proxies `/api/` requests to Django at `http://127.0.0.1:8000`. Set `VITE_API_PROXY_TARGET` in the environment to change the proxy destination, or set `VITE_API_BASE_URL` in the frontend environment for a direct API base URL. Start Django before opening the overview so the page can retrieve current statistics, district coverage and GeoJSON.

## Current import result

The baseline import completed with 357,395 source rows and 349,536 stored records. The subsequently supplied rainfall source added 1,084,267 rows/records. `SchemeData.xlsx` added 20,039 source rows as 56 privacy-safe records (year-level counts and non-personal catalogs). Both sources are available through the existing sector statistics API. The original Git LFS rainfall pointer remains untouched. `literacy.csv` is a duplicate of the education literacy file and was skipped; the all-India crop source remains cataloged as national data, separate from Telangana. See the audit for coverage and data-quality limitations.
