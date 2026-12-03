# Source data and boundary audit

Inspected on 2026-12-02. Source files under `data/raw/` and `data/shapefile/` were read only. CSV types below are inferred from populated values (CSV has no declared types); numeric-looking values should still be parsed with validation because blanks, units, notes, and malformed values may occur.

## Dataset inventory

| File | Rows / sheets | Columns and observed types | Time coverage / notes |
|---|---:|---|---|
| `data/raw/Agri/horticulture-Mandal_wise_Crop_Area_Production_and_Yield_data _2019-20.csv` | 58,670 rows | `year` text; `district`, `division`, `mandal`, `crop_type`, `crop_name`, `area_production`, `note` text; `value` numeric | 2019-20; 9 columns, no `season` field |
| `data/raw/Agri/horticulture-Mandal_wise_Crop_Area_Production_and_Yield_data _2020-21.csv` | 90,605 rows | Same as above plus `season` text; `value` numeric | 2020-21 |
| `data/raw/Agri/horticulture-Mandal_wise_Crop_Area_Production_and_Yield_data _2021-22.csv` | 92,879 rows | Same 10 columns as 2020-21 | 2021-22 |
| `data/raw/Agri/horticulture-Mandal_wise_Crop_Area_Production_and_Yield_data _2022-23.csv` | 81,133 rows | Same 10 columns as 2020-21 | 2022-23 |
| `data/raw/Crop/crop_data.csv` | 31 rows | `Districts` text; `Rice`, `Jowar`, `Maize`, `Red gram`, `Green gram`, `Black gram`, `Bengal gram`, `Groundnut`, `Sunflower`, `Chillies`, `Onions`, `Sugarcane`, `Cotton`, `Horticulture` numeric | No year in file; 31 district records |
| `data/raw/Crop/All-India_-Crop-wise-Area,-Production-&-Yield.csv` | 98 rows | `Crop`, `Season` text; `Area-2021-22`…`Area-2025-26`, `Production-2021-22`…`Production-2025-26`, `Yield-2021-22`…`Yield-2025-26` numeric | 2021-22 through 2025-26; all-India scope, not district-level Telangana data |
| `data/raw/EV_Charging_stations_details_April_2024.csv` | 551 rows | `S.No.` numeric; `Name of the EV Charging Station (Private / Public Charging Infra)`, `State`, `District`, `Address`, `Name of the Owning Organisation/ Person` text; `Latitude`, `Longitude` mixed numeric/text | April 2024 in filename; district text is noisy and includes non-canonical values |
| `data/raw/education/Telangana_Schools_2017-18.csv` | 31 rows | `Districts` text; `Primary Schools`, `Primary Schools Enrollment`, `Upper Primary Schools`, `Upper Primary Schools Enrollment`, `High Schools`, `High Schools Enrollment` numeric | 2017-18 in filename |
| `data/raw/education/Telangana_Schools_2018-19.csv` | 33 rows | Same school and enrollment fields as above, plus `Higher Secondary Schools`, `Higher Secondary Schools Enrollment` numeric | 2018-19 in filename |
| `data/raw/education/Telangana_Schools_2019-20.csv` | 33 rows | 2018-19 fields plus `Total Schools`, `Total Enrollment`, numeric | 2019-20 in filename |
| `data/raw/education/Telangana_Schools_2021-22.csv` | 33 rows | Same 11 columns as 2019-20 | 2021-22 in filename |
| `data/raw/education/Telangana_College_Data_2018-19.csv` | 31 rows | `Academic Year`, `Districts`, `Junior Colleges` text/empty; college count and seat fields for Degree, Engineering, Pharmacy, MBA, MCA, B.Ed., Law numeric/empty | 2018-19; seat counts populated |
| `data/raw/education/Telangana_College_Data_2020-21.csv` | 31 rows | Same 17 columns; `Junior Colleges` and all `* Seats` fields empty, college counts numeric | 2020-21 |
| `data/raw/education/schools_colleges_enrollment_seats 2016-17.csv` | 31 rows | `Districts` text; school counts/enrollments for Primary, Upper Primary, High, Model, KGBV, Central; college counts/seats for Junior, Degree, Engineering, Pharmacy, MBA, MCA, B.Ed., Law (numeric) | 2016-17 in filename |
| `data/raw/education/literacy_literacy_rate.csv` | 31 rows | `Districts` text; `Males`, `Females`, `Literacy Rate Males`, `Literacy Rate Females` numeric | No year in file |
| `data/raw/literacy.csv` | 31 rows | Same 5 columns as literacy file above | Duplicate schema; no year in file |
| `data/raw/education/telangana_dropout_data_2021_22.csv` | 31 rows | `Districts`; three school enrollment fields; three dropout rate fields; three estimated dropout fields; `Dropout Data Year`, `Dropout Data Source`, `Count Note` (text/numeric as indicated by names; rates/counts numeric) | 2021-22; note says estimated counts are derived, use rates as official metric |
| `data/raw/BirthDeathData.xlsx` | 4 sheets | `BIRTH COUNT` and `DEATH_COUNT`: district/entity names are text; total, male and female counts are numeric, split by district, gram panchayat, municipality and municipal corporation. `GRAM PANCHAYAT`: district/GP names are text; birth/death and male/female counts are numeric. `MUNICIPALITY`: district/municipality names are text; birth/death and male/female counts are numeric. `MUNICIPAL CORPORATIN`: district/corporation names are text; birth/death and male/female counts are numeric. | Workbook has no visible year field; headers repeat in side-by-side blocks and contain spelling/spacing inconsistencies |
| `data/raw/Telangana Health Department(1).xlsx` | 10 sheets | Each sheet has `date` (date), `districtName`, `facilityName`, `uniqueId`, `gender`, and `RBC`, `Thrombocytes`, `WBC` (text/numeric values); `age` is mixed text/numeric. | Sheets `2025_09`…`2026_06`; imported as month-by-district aggregates only. Individual IDs, age, gender, facility, and lab results are not stored or returned by APIs. |
| `data/raw/rainfall_combined_output.csv` | unavailable | Not inspectable as CSV | This file contains a Git LFS pointer (declared payload size 71,811,815 bytes), not the dataset content |

## District boundary shapefile

The district boundary set is `data/shapefile/20250818__Telangana_Shape_Files_District_Mandal/TS_District_Boundary_33/TS_District_Boundary_33_FINAL.*` (matching `.shp`, `.shx`, `.dbf`, `.prj`, `.cpg` and index sidecars are present). The DBF has 33 records and these fields:

| Field | Type | Meaning / observed use |
|---|---|---|
| `Shape_Leng` | floating numeric | Boundary length attribute |
| `STATE` | character (20) | State name; all sampled records say Telangana |
| `DISTRICT_N` | character (100) | District name; use as source district label |
| `Shape_Le_1` | floating numeric | Second length-like field |
| `Shape_Area` | floating numeric | Area attribute |

The `.shp` header declares ESRI shape type 25 (PolygonZ) and bounds approximately 98,129.99–533,634.56 eastings and 1,752,978.84–2,204,518.08 northings. The adjacent `.prj` declares WGS 84 / UTM zone 44N (EPSG:32644); convert to WGS84 longitude/latitude (EPSG:4326) before serving geometry to standard web maps. A separate mandal boundary set is also present, but is not needed for a district choropleth.

District labels in `DISTRICT_N` (33): Adilabad; Bhadradri Kothagudem; Hanumakonda; Hyderabad; Jagtial; Jangoan; Jayashankar Bhupalpally; Jogulamba Gadwal; Kamareddy; Karimnagar; Khammam; Kumurambheem Asifabad; Mahabubabad; Mahabubnagar; Mancherial; Medak; Medchal_Malkajgiri; Mulugu; Nagarkurnool; Nalgonda; Narayanpet; Nirmal; Nizamabad; Peddapalli; Rajanna Sircilla; Rangareddy; Sangareddy; Siddipet; Suryapet; Vikarabad; Wanaparthy; Warangal; Yadadri Bhuvanagiri.

## District-name coverage and cautions

- The boundary uses the current 33-district naming scheme. Files with 31 rows are consistent with older district coverage and cannot be joined directly without explicit historical handling; for example, Warangal Rural/Urban in school sources versus Warangal in the boundary, and older combined district records.
- Newer 33-row education files still use alternative spellings or legacy names, including `Jangaon`/`Jangoan`, `Jayashankar`/`Jayashankar Bhupalpally`, `Kumuram Bheem`/`Kumurambheem Asifabad`, `Narayanapet`/`Narayanpet`, and inconsistent Medchal-Malkajgiri separators.
- Agriculture district labels vary more substantially: examples include `Jagital`/`Jagtial`, `Jayashanker`, `Asifabad`, `Gadwal`, `Sircilla`, `Kothagudem`, `Yadadri`, and `Ranga Reddy`. Some datasets use district components rather than the current official label. These require a reviewed alias/crosswalk table and, where districts split over time, year-aware rollup rules.
- EV station district text contains typos, abbreviations, multi-district strings, comma variants, and non-district place names (e.g. `Hydeabad`, `Malkajgiri`, `Makthal`, and compound entries). Keep raw labels and coordinates; only attach a district when the mapping is validated, ideally by spatially assigning station coordinates.
- Most district sources lack explicit observation-year fields; years are often carried only in the filename. Preserve source file and source period as dataset metadata.
- `literacy.csv` and `education/literacy_literacy_rate.csv` have identical column structures and 31 rows. Treat them as duplicate-schema sources until values/provenance are compared.

## Implemented data layer and import status

Inspected/imported on 2026-12-02. Original files under `data/raw/` and the source shapefile were not modified. The repeatable importer reads CSV and Excel sources and records source paths, file names, content hashes, source rows/sheets, raw values, parsed values, period/year metadata, district labels, coverage, and import issues. Blank source values are represented as JSON `null`; no missing values are filled with zero. District boundaries are converted from EPSG:32644 to WGS84 and saved as `data/processed/telangana_districts.geojson`; the source shapefile remains intact.

The completed PostgreSQL import reported **357,395 source rows and 349,536 imported records**. It created 33 current `District` rows, source catalog entries for the data files and boundary, and a reviewed district alias list. The 19 primary source datasets with available content were imported; `literacy.csv` was marked as duplicate content/schema and skipped, and rainfall was unavailable because the file contains only a Git LFS pointer. The national crop dataset was retained with `scope=national`; Telangana state and district APIs exclude it.

`DatasetRecord` is a reusable source-faithful observation store with flexible JSON payloads rather than sector-specific assumptions. District coverage is recorded per source, so a missing district in a source is not treated as zero. Aliases normalize only labels with reviewed mappings. Warangal Rural/Urban and other historical or compound labels are left unresolved where a verified current-boundary crosswalk is unavailable; historical values are never divided among successor districts.

### Imported-data findings and limitations

- Agriculture has 58,670 / 90,605 / 92,879 / 81,133 rows for 2019-20 through 2022-23. The 2019-20 source has no `season` column. Several years include unresolved Warangal Rural/Urban labels; no split allocation is performed.
- The district crop matrix and literacy sources have no explicit year. Their values are retained as source records, but no year is inferred. The all-India crop table is national scope and is not mixed into Telangana totals.
- Birth/death workbook has no year. It produced 25,110 expanded block observations from 12,489 populated source rows. Some total counts do not equal male plus female counts; values are preserved and discrepancies flagged rather than reconciled.
- The health workbook has 20,654 source rows across ten monthly sheets (2025-09 through 2026-06), but only 174 district-month aggregate records were persisted. Repeated IDs and exact duplicate source rows can occur; aggregates reflect source-row observations and are not de-duplicated. No individual health information is available through the database/API.
- EV data has 551 station rows; unmappable station labels remain unassigned. Coordinates have mixed/missing/invalid values, so the importer does not guess district from a station name or coordinate.
- Some 31-row sources reflect historical district coverage. Source labels and unmapped counts remain visible in catalog metadata. Do not interpret missing source coverage as zero.
- `rainfall_combined_output.csv` could not be imported: it is a Git LFS pointer with no local payload. `literacy.csv` duplicates `education/literacy_literacy_rate.csv` and was skipped.
- District geometry is stored in PostgreSQL JSONB for portability and served as GeoJSON. The current database lacks the PostGIS extension, so native geometry columns and spatial indexes are not active yet.

### Models and API

- `District`: current boundary name, slug, GeoJSON geometry and source attributes.
- `DistrictAlias`: normalized source label, approved/unresolved/historical-composite status, optional year bounds, target district and rationale.
- `SourceDataset`: filename/path/hash, sector and scope, years/period, import status, row counts, district coverage, state aggregates, issues and duplicate link.
- `DatasetRecord`: source row/sheet, original district label, mapped district, observation period, raw values and parsed values.

Available read-only endpoints:

- `GET /api/health/` — service health.
- `GET /api/statistics/?sector=agriculture` — source-aware Telangana aggregates and coverage; optional sector filter; national scope excluded.
- `GET /api/districts/` — current district list, geometry flag and per-source data coverage.
- `GET /api/districts/geojson/` — district boundary FeatureCollection.
- `GET /api/districts/<slug>/statistics/?sector=education&limit=100&offset=0` — paginated source-faithful records and coverage. Health entries are aggregated district-month records only.

### Reproduction commands

```sh
python backend/manage.py migrate
python backend/manage.py import_datasets --dry-run
python backend/manage.py import_datasets
python backend/manage.py import_district_boundaries
```

`import_datasets --only literacy` can target a path substring, `--limit N` supports small smoke imports, and `--skip-boundaries` skips shape processing. Reimports replace a source's prior imported rows and are repeatable; identical source content is cataloged as duplicate rather than loaded twice.

## Suggested structure

```text
frontend/                  React + Vite application
  src/components/           shared navigation, filters, KPI/map/chart components
  src/pages/                overview, district analytics, places, comparison, rankings
  src/services/             API client and query helpers
backend/
  config/                   Django settings, ASGI/WSGI and root routes
  analytics/                API endpoints, serializers and domain models
  ingestion/                validated, repeatable import commands (add when schemas settle)
data/raw/                   immutable source files
  shapefile/                immutable source geometry
  processed/                generated normalized GeoJSON / import staging (later)
docs/                       data audit, district crosswalk decisions, API and schema notes
```

Database direction: PostgreSQL with PostGIS for district geometry and point locations. Keep a canonical `District` table (stable key, official name, geometry) and a separate year-aware `DistrictAlias`/crosswalk for source labels. Store source file/catalog metadata and time period explicitly. Use normalized sector tables for education, agriculture, health, birth/death, and EV locations where the source schema is understood; retain source provenance and raw labels. Avoid forcing all sources into one wide district table because the indicators have different grains (district, mandal, facility, month, crop/season).
