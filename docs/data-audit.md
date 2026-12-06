# Source data and boundary audit

Inspected on 2026-12-05. Source files were read only. CSV types below are inferred from populated values (CSV has no declared types); numeric-looking values should still be parsed with validation because blanks, units, notes, and malformed values may occur.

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
| User-supplied `rainfall_combined_output.csv` | 1,084,267 rows | `district`, `mandal`, `date` text; `rainfall`, `temp_min`, `temp_max`, `humidity_min`, `humidity_max`, `wind_speed_min`, `wind_speed_max` numeric-looking values | Parsed observation dates span 2018–2022; source does not declare measurement units. 46 distinct district spellings/labels occur. Exact duplicate rows and repeated district/mandal/date keys are present. |
| User-supplied `SchemeData.xlsx` — `Worker_scheme_data` | 20,000 rows | 64 columns. Codes and status fields are numeric; `amount` is numeric or blank; date columns are Excel dates; location, claim and descriptive columns are text/mixed. The sheet contains worker/application identifiers, names, Aadhaar/mobile, bank/payment data, and claim details. | `reg_year` spans 2009–2025; applied/payment dates span 2007–2026 / 2018–2026. No explicit amount unit or reporting-period definition. See privacy-safe import treatment below. |
| User-supplied `SchemeData.xlsx` — `Scheme`, `SubScheme` | 13 / 26 rows | `Scheme`: `scheme_code`, `scheme_desc`, `scheme_type`. `SubScheme`: `scheme_code`, `subscheme_code`, `subscheme_desc`, `amount`, `rate`, `relation_code`. Codes/amounts are numeric; descriptions/types are text; several reference amount/rate fields are blank. | No reporting period or declared unit. All worker-sheet scheme/subscheme code pairs resolve to these reference sheets. |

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

The baseline PostgreSQL import on 2026-12-02 reported **357,395 source rows and 349,536 imported records**. It created 33 current `District` rows, source catalog entries for the data files and boundary, and a reviewed district alias list. At that time, 19 primary source datasets with available content were imported; `literacy.csv` was marked as duplicate content/schema and skipped, and the repository rainfall file was unavailable because it contained only a Git LFS pointer. The national crop dataset was retained with `scope=national`; Telangana state and district APIs exclude it. New user-supplied sources were imported separately as detailed below.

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

### User-supplied Rainfall and Construction Workers Welfare sources

The supplied files were inspected without changing the originals. They are passed to the importer with `--file` and cataloged under `provided/rainfall/rainfall_combined_output.csv` and `provided/construction_workers_welfare/SchemeData.xlsx`; their source filenames and SHA-256 hashes are retained. The prior Git LFS pointer at `data/raw/rainfall_combined_output.csv` remains untouched. Importing the same source key and hash again is idempotent; reusing a source key with different content is rejected so an existing dataset is not silently replaced.

Rainfall is imported row by row (**1,084,267 source rows and 1,084,267 stored records**), retaining raw cells, typed numeric values, original source row, district/mandal labels and parsed ISO observation date. All source dates parsed from `DD-MM-YYYY`, `DD-MM-YYYY HH:MM`, or `DD-Mon-YY`; the period is 2018-01-01 through 2022-09-30. Blank counts are 2 mandal, 4 each temperature field, 53 minimum-humidity, 49 maximum-humidity, 49,118 minimum-wind, and 13,761 maximum-wind cells. Rainfall has no blanks. The source does not specify measurement units, so none are inferred. It has 7,018 exact duplicate rows and additional repeated district/mandal/date keys with differing values; source rows are preserved. Values include `-1` sentinels; observed ranges include rainfall 0–391, minimum temperature 2.7–87.6, maximum temperature -1–47.9, humidity -1–100, minimum wind -1–31.3, and maximum wind -1–234.4. Three temperature and 156 humidity min/max pairs are inverted. These values are preserved but need source-owner interpretation before analytical use. The source has 46 distinct district labels: 1,019,435 rows map through reviewed aliases to 33 current districts; 64,832 rows with seven labels remain unresolved: `Yadadri-Bhongir`, `Warangal (U)`, `Warangal (R)`, `Mulug`, `Warangal Rural`, `Warangal Urban`, and `Hanumakkonda`.

The scheme workbook has 20,000 worker rows plus 13 scheme and 26 subscheme reference rows. All worker rows have a numeric registration year (2009–2025), and all scheme/subscheme pairs match the workbook catalogs. The worker sheet has no direct text district column: `station` has 398 distinct location labels and `distcode` is an undocumented numeric code, so neither is treated as a verified district mapping. Amount is populated in 16,739 rows and blank in 3,261; its unit is not stated. To avoid persisting claimant-level information into the unauthenticated generic record API, the database stores only counts grouped by registration year, plus the two non-personal scheme catalogs. Worker IDs, application numbers, names, Aadhaar/mobile, bank/payment fields, free-text claims and locations are not stored. The **20,000 worker source rows reconcile to the year-count total; 39 catalog rows are also stored**, for 20,039 source rows and 56 persisted records. This preserves statewide time-series counts but does not provide district or scheme-level worker counts.

Worker-sheet headers (64): `worker_id`, `application_no`, `scheme_code`, `subscheme_code`, `amount`, `mode_payment`, `bank_name`, `branch_name`, `station`, `payment_receipt`, `alocode`, `date_payment`, `dept_accno`, `reg_year`, `benefit_status`, `trno`, `claim_data_details`, `remark`, `claim_verification`, `acl_code`, `dcl_code`, `verified_date`, `approved_date`, `screening_committe`, `instrument_no`, `payment_date`, `department_bank_name`, `department_bank_branch_name`, `ifsc_code`, `dcl_remark`, `applied_date`, `screeningcommittesignfile`, `incident_date`, `distcode`, `proceeding_go`, `created_dt`, `created_by`, `modified_dt`, `modified_by`, `applicant_mobile`, `beneficiary_aadhar`, `sms_status`, `sms_message`, `worker_aadhar`, `forwarded_by`, `forwarded_dt`, `beneficiary_uuid`, `beneficiary_details`, `worker_sha1`, `beneficiary_sha1`, `batch_reqid`, `batch_req_date`, `batch_req_by`, `batch_req_clm_status`, `batch_init_date`, `batch_init_by`, `batch_trans_date`, `batch_trans_by`, `batch_trnx_ref_no`, `scheme_turn`, `processed_dates`, `processed_remarks`, `bdrn_number`, `beneficiary_name`.

The generic sector API includes these sources as `rainfall` and `construction_workers_welfare`. Rainfall records are available through district statistics where a district alias was resolved. Construction-worker year counts and scheme catalogs are included in state statistics; no worker-level endpoint or district assignment was added.

### Models and API

- `District`: current boundary name, slug, GeoJSON geometry and source attributes.
- `DistrictAlias`: normalized source label, approved/unresolved/historical-composite status, optional year bounds, target district and rationale.
- `SourceDataset`: filename/path/hash, sector and scope, years/period, import status, row counts, district coverage, state aggregates, issues and duplicate link.
- `DatasetRecord`: source row/sheet, original district label, mapped district, observation period, raw values and parsed values.

Available read-only endpoints:

- `GET /api/health/` — service health.
- `GET /api/sectors/` — nine planned sector keys and current source availability.
- `GET /api/statistics/?sector=agriculture&year=2019-20` — source-aware state aggregates and coverage; planned sector keys and calendar/fiscal year filters; national scope excluded.
- `GET /api/districts/` — current district list, geometry flag and per-source data coverage.
- `GET /api/districts/geojson/` — district boundary FeatureCollection.
- `GET /api/districts/<slug>/statistics/?sector=education&year=2021&limit=100&offset=0` — paginated district records and coverage.
- `GET /api/administrative/summary/` — district inventory and source-observed municipality, gram panchayat, and municipal corporation counts.
- `GET /api/administrative/units/?type=gram_panchayat&district=adilabad` — paginated source-listed administrative entities.

See [docs/api.md](api.md) for the data model, all query parameters, normalized errors, and source completeness limits. Health is returned only as district-month aggregates; the worker welfare API returns year-level counts and non-personal catalogs.

### Reproduction commands

```sh
python backend/manage.py migrate
python backend/manage.py import_datasets --dry-run
python backend/manage.py import_datasets
python backend/manage.py import_district_boundaries
python backend/manage.py import_datasets --dry-run --skip-boundaries --file /path/to/rainfall_combined_output.csv --file /path/to/SchemeData.xlsx
python backend/manage.py import_datasets --skip-boundaries --file /path/to/rainfall_combined_output.csv --file /path/to/SchemeData.xlsx
```

`import_datasets --only literacy` can target a path substring, `--limit N` supports small smoke imports, and `--skip-boundaries` skips shape processing. Reimporting an already-imported source key with the same hash skips it; reusing that key with different content is rejected. Identical content under a different key is cataloged as a duplicate rather than loaded twice.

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
