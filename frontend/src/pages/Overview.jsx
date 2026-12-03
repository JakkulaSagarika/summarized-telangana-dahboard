import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { GeoJSON, MapContainer, TileLayer, useMap } from 'react-leaflet';
import {
  Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as ChartTooltip,
  XAxis, YAxis,
} from 'recharts';
import 'leaflet/dist/leaflet.css';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const COLORS = ['#147d70', '#dfa64c', '#73936c', '#e0785f', '#6686a7', '#9b79ad'];
const fmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const EMPTY_SECTORS = {};

function formatApiNumber(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
    ? fmt.format(Number(value))
    : 'Data unavailable';
}

async function getJson(path) {
  const response = await fetch(`${API_BASE}${path}`);
  if (!response.ok) throw new Error(`API request failed (${response.status}): ${path}`);
  return response.json();
}

function SourcePeriod(source) {
  if (!source || typeof source !== 'object') return 'Period not stated';
  if (Array.isArray(source.years) && source.years.length) return source.years.join(', ');
  if (typeof source.period === 'string' && source.period) return source.period;
  const name = typeof source.source_file === 'string' ? source.source_file : '';
  const april = name.match(/April[_ -](20\d{2})/i);
  if (april) return `April ${april[1]} · filename`;
  return 'Period not stated';
}

function metricIn(sectors, sector, sourcePart, metricName) {
  const sources = Array.isArray(sectors?.[sector]) ? sectors[sector] : [];
  const source = sources.find((item) => item?.source_file?.includes(sourcePart));
  const metric = Array.isArray(source?.aggregates?.metrics)
    ? source.aggregates.metrics.find((item) => item?.name === metricName)
    : null;
  return source && metric ? { source, metric } : null;
}

function MapBounds({ featureCollection }) {
  const map = useMap();
  useEffect(() => {
    const bounds = featureCollection?.features?.length
      ? L.geoJSON(featureCollection).getBounds()
      : null;
    if (bounds?.isValid()) map.fitBounds(bounds, { padding: [18, 18] });
  }, [featureCollection, map]);
  return null;
}

function DistrictMap({ geojson, selected, setSelected }) {
  const key = `${geojson?.features?.length || 0}-${selected?.slug || 'none'}`;
  return <div className="overview-map" aria-label="Interactive map of Telangana districts">
    {geojson ? <MapContainer center={[17.9, 79.1]} zoom={6} scrollWheelZoom={false} zoomControl>
      <MapBounds featureCollection={geojson} />
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png"
      />
      <GeoJSON
        key={key}
        data={geojson}
        style={(feature) => ({
          color: feature?.properties?.slug === selected?.slug ? '#b96836' : '#39776b',
          weight: feature?.properties?.slug === selected?.slug ? 2.3 : 1.15,
          fillColor: feature?.properties?.slug === selected?.slug ? '#e5ae72' : '#a8cec0',
          fillOpacity: feature?.properties?.slug === selected?.slug ? 0.88 : 0.72,
        })}
        onEachFeature={(feature, layer) => {
          const properties = feature?.properties || {};
          layer.on({ click: () => setSelected(properties) });
          layer.bindTooltip(properties.name || 'District', { sticky: true, direction: 'top' });
        }}
      />
    </MapContainer> : <div className="map-state">District boundaries are loading…</div>}
  </div>;
}

function MetricTile({ label, value, period, footnote, icon }) {
  return <article className="overview-kpi">
    <div className="kpi-top"><span className="kpi-icon" aria-hidden="true">{icon}</span><span className="kpi-period">{period}</span></div>
    <p className="kpi-label">{label}</p>
    <p className={`kpi-value ${value === 'Data unavailable' ? 'is-unavailable' : ''}`}>{value}</p>
    <p className="kpi-footnote">{footnote}</p>
  </article>;
}

function ChartEmpty({ children }) {
  return <div className="chart-empty">{children || 'Data unavailable'}</div>;
}

function TopTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return <div className="chart-tooltip"><strong>{label}</strong><span>{formatApiNumber(payload[0]?.value)}</span></div>;
}

export default function Overview() {
  const [stateData, setStateData] = useState(null);
  const [districtData, setDistrictData] = useState(null);
  const [geojson, setGeojson] = useState(null);
  const [selected, setSelected] = useState(null);
  const [highlights, setHighlights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([
      getJson('/statistics/'), getJson('/districts/'), getJson('/districts/geojson/'),
    ]).then(([stats, districts, boundaries]) => {
      if (!alive) return;
      const results = Array.isArray(districts?.results) ? districts.results : [];
      const features = Array.isArray(boundaries?.features) ? boundaries : null;
      setStateData(stats && typeof stats === 'object' ? stats : null);
      setDistrictData(districts && typeof districts === 'object' ? { ...districts, results } : { results, count: 0 });
      setGeojson(features);
      setSelected(results[0] || null);
      setLoading(false);
    }).catch((error) => {
      if (alive) { setApiError(error.message); setLoading(false); }
    });
    return () => { alive = false; };
  }, []);

  const sectors = stateData?.sectors || EMPTY_SECTORS;
  const schoolMetric = useMemo(() => metricIn(sectors, 'education', 'Telangana_Schools_2021-22.csv', 'Total Schools'), [sectors]);
  const stationSource = useMemo(() => (Array.isArray(sectors.mobility) ? sectors.mobility : [])
    .find((source) => source?.source_file?.includes('EV_Charging_stations_details_April_2024.csv')), [sectors]);
  const healthSource = Array.isArray(sectors.health) ? sectors.health[0] : undefined;
  const birthSource = Array.isArray(sectors.births_deaths) ? sectors.births_deaths[0] : undefined;
  const agriSources = Array.isArray(sectors.agriculture) ? sectors.agriculture : [];

  const agricultureData = useMemo(() => {
    const candidates = agriSources.flatMap((source) => (source.aggregates?.metrics || [])
      .filter((metric) => metric?.measure === 'Area' && metric.sum !== null && metric.sum !== undefined && metric.sum !== ''
        && Number.isFinite(Number(metric.sum))
        && !/^(?:grand\s+)?total\b/i.test(metric.crop_name || ''))
      .map((metric) => ({
        crop: `${metric.crop_name || metric.crop_type || 'Unspecified crop'}${metric.season ? ` · ${metric.season}` : ''}`,
        area: Number(metric.sum),
        unit: metric.unit_note,
        year: metric.period,
        source,
      })));
    const latestYear = [...new Set(candidates.map((item) => item.year).filter(Boolean))].sort().at(-1);
    const latest = candidates.filter((item) => item.year === latestYear);
    const commonUnit = latest.length && latest.every((item) => item.unit === latest[0].unit) ? latest[0].unit : null;
    if (!commonUnit) return { rows: [], year: latestYear, unit: null };
    return {
      rows: latest.sort((a, b) => b.area - a.area).slice(0, 7),
      year: latestYear,
      unit: commonUnit,
    };
  }, [agriSources]);

  const vitalRows = useMemo(() => {
    const totals = Array.isArray(birthSource?.aggregates?.district_totals) ? birthSource.aggregates.district_totals : [];
    return totals.filter((item) => item?.source_count_label?.toLowerCase().includes('district wise')
      && item.total !== null && item.total !== undefined && item.total !== '' && Number.isFinite(Number(item.total)))
      .map((item) => ({ event: item.event_type, value: Number(item.total), period: item.period }));
  }, [birthSource]);

  const schoolCoverage = schoolMetric?.metric?.districts_covered;
  const allDistrictCount = districtData?.results?.length || 0;
  const schoolCoverageComplete = Boolean(schoolMetric && schoolCoverage === allDistrictCount && allDistrictCount > 0);

  const evHighlights = useMemo(() => {
    const file = stationSource?.source_file;
    if (!file || !districtData?.results) return [];
    const eligible = districtData.results.map((district) => {
      const item = Array.isArray(district.coverage) ? district.coverage.find((entry) => entry?.source_file === file) : null;
      return item && item.record_count !== null && item.record_count !== undefined && item.record_count !== ''
        && Number.isFinite(Number(item.record_count))
        ? { name: district.name, value: Number(item.record_count), period: item.period, source: item.source_file }
        : null;
    }).filter(Boolean);
    if (eligible.length < 2) return [];
    const ordered = [...eligible].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    return [
      { label: 'Most station records', ...ordered[0] },
      { label: 'Fewest station records among mapped districts', ...ordered.at(-1) },
    ];
  }, [districtData, stationSource]);

  useEffect(() => {
    let alive = true;
    const districts = districtData?.results || [];
    if (!schoolMetric || !districts.length || !schoolCoverageComplete) return undefined;
    Promise.all(districts.map(async (district) => {
      const result = await getJson(`/districts/${district.slug}/statistics/?sector=education&limit=200`);
      const record = Array.isArray(result?.records) ? result.records.find((item) => item?.source_file === schoolMetric.source.source_file) : null;
      const raw = record?.values?.['Total Schools'];
      return raw === null || raw === undefined || raw === '' ? null : {
        name: district.name,
        value: Number(raw),
        source: record.source_file,
        period: record.period || schoolMetric.source.years?.[0] || null,
      };
    })).then((rows) => {
      if (!alive) return;
      const valid = rows.filter((row) => row && Number.isFinite(row.value));
      if (valid.length !== districts.length) return;
      const ordered = [...valid].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
      setHighlights([
        { label: 'Most schools', ...ordered[0] },
        { label: 'Fewest schools', ...ordered.at(-1) },
      ]);
    }).catch(() => { if (alive) setHighlights([]); });
    return () => { alive = false; };
  }, [districtData, schoolMetric, schoolCoverageComplete]);

  const selectedCoverage = selected?.coverage || districtData?.results?.find((item) => item.slug === selected?.slug)?.coverage;
  const districtCover = Array.isArray(selectedCoverage) ? selectedCoverage : [];
  const selectedSectors = [...new Set(districtCover.map((item) => item.sector))];
  const evCount = stationSource?.aggregates?.charging_station_records;
  const schools = schoolMetric?.metric?.sum;
  const schoolsPeriod = schoolMetric?.source?.years?.[0] || 'Period not stated';
  const healthMonths = healthSource?.aggregates?.monthly_observation_counts || [];
  const healthPeriod = healthSource ? `${healthSource.period || 'Period not stated'} · ${healthMonths.length} monthly summaries` : null;
  const yearsShown = [...new Set(agriSources.flatMap((source) => source.years || []))].sort();
  const evApiPeriod = stationSource ? SourcePeriod(stationSource) : 'Period unavailable';

  return <div className="overview-page">
    <section className="overview-hero">
      <div>
        <p className="eyebrow">Telangana · statewide view</p>
        <h2>One state.<br /><span>Many signals.</span></h2>
        <p className="overview-lede">A connected view of Telangana’s districts and development data, grounded in the records currently available.</p>
      </div>
      <div className="hero-meta">
        <span className={`api-indicator ${apiError ? 'offline' : loading ? 'pending' : ''}`} />
        <div><strong>{apiError ? 'Data service unavailable' : loading ? 'Connecting to data' : 'Live data connection'}</strong>
          <span>{apiError ? 'The overview could not load current API data.' : 'Values and periods are read from the Django API.'}</span></div>
      </div>
      <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
    </section>

    {apiError && <div className="api-error" role="alert">{apiError}. Start the Django API to view state data.</div>}

    <section className="kpi-grid" aria-label="State overview indicators">
      <MetricTile icon="⌖" label="Current district boundaries" value={formatApiNumber(stateData?.districts_in_current_boundary)} period="Current boundary" footnote="District shapes available from the supplied shapefile" />
      <MetricTile icon="▤" label="Total schools" value={formatApiNumber(schools)} period={schoolMetric ? schoolsPeriod : 'Period unavailable'} footnote={schoolMetric ? `${formatApiNumber(schoolMetric.metric.observations)} district records in the source` : 'No matching state aggregate in the API'} />
      <MetricTile icon="ϟ" label="EV station records" value={formatApiNumber(evCount)} period={evApiPeriod} footnote={stationSource ? `${formatApiNumber(stationSource.aggregates?.districts_covered)} districts mapped · ${formatApiNumber(stationSource.source_rows)} source rows` : 'No matching state aggregate in the API'} />
      <MetricTile icon="◷" label="Health data summaries" value={formatApiNumber(healthSource?.imported_records)} period={healthPeriod || 'Period unavailable'} footnote="District-month aggregates only; no individual records" />
    </section>

    <section className="overview-main-grid">
      <article className="surface map-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">Explore by district</p><h3>Telangana district map</h3></div>
          <span className="map-badge">{districtData?.count || '—'} districts</span>
        </div>
        <DistrictMap geojson={geojson} selected={selected} setSelected={(properties) => {
          const district = districtData?.results?.find((item) => item.slug === properties.slug);
          setSelected(district || properties);
        }} />
        <div className="map-caption"><span className="map-key" /> Select a boundary to see its available data coverage</div>
        <div className="selected-district">
          <div className="selected-heading"><div><span className="eyebrow">Selected district</span><h4>{selected?.name || (loading ? 'Loading districts…' : 'Data unavailable')}</h4></div><span className="coverage-count">{selectedSectors.length} sectors</span></div>
          <div className="coverage-tags">{selectedSectors.length ? selectedSectors.map((sector) => <span key={sector}>{sector.replaceAll('_', ' ')}</span>) : <span className="muted-tag">No mapped sector records</span>}</div>
        </div>
      </article>

      <article className="surface highlights-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">District highlights</p><h3>Where values stand out</h3></div>
          <span className="period-pill">Source-based</span>
        </div>
        <p className="panel-description">High and low values are shown only when the same source indicator covers all current districts.</p>
        <div className="highlight-group">
          <div className="highlight-source"><span className="highlight-dot green" /> <span>Total schools · {schoolMetric?.source?.years?.[0] || 'period not stated'}</span></div>
          {schoolCoverageComplete && highlights.length ? highlights.map((item) => <div className="highlight-row" key={item.label}>
            <div><span className="highlight-label">{item.label}</span><strong>{item.name}</strong></div><span className="highlight-value">{fmt.format(item.value)}</span>
          </div>) : <div className="highlight-unavailable">{schoolMetric ? 'District ranking unavailable: source coverage or comparable values are incomplete.' : 'Data unavailable'}</div>}
        </div>
        <div className="highlight-group ev-highlight-group">
          <div className="highlight-source"><span className="highlight-dot amber" /> <span>EV station records · {evApiPeriod}</span></div>
          {evHighlights.length ? evHighlights.map((item) => <div className="highlight-row" key={item.label}>
            <div><span className="highlight-label">{item.label}</span><strong>{item.name}</strong></div><span className="highlight-value">{fmt.format(item.value)}</span>
          </div>) : <div className="highlight-unavailable">Data unavailable</div>}
          <p className="micro-note">Counts are source records mapped to districts, not a deduplicated infrastructure inventory.</p>
        </div>
      </article>
    </section>

    <section className="chart-grid">
      <article className="surface chart-panel">
        <div className="panel-heading"><div><p className="eyebrow">Agriculture</p><h3>Horticulture area by crop</h3></div><span className="period-pill">{agricultureData.year || 'Data unavailable'}</span></div>
        <p className="panel-description">Largest crop and season entries from the latest available area measure. Source total rows are omitted to avoid mixing totals with component crops.</p>
        {agricultureData.rows.length ? <>
          <div className="chart-unit">{agricultureData.unit}</div>
          <div className="chart-wrap"><ResponsiveContainer width="100%" height={260}>
            <BarChart data={agricultureData.rows} layout="vertical" margin={{ top: 4, right: 20, bottom: 4, left: 12 }}>
              <CartesianGrid stroke="#e8eee8" horizontal={false} />
              <XAxis type="number" tickLine={false} axisLine={false} tick={{ fill: '#85948c', fontSize: 11 }} tickFormatter={(v) => fmt.format(v)} />
              <YAxis type="category" dataKey="crop" width={104} tickLine={false} axisLine={false} tick={{ fill: '#596a61', fontSize: 11 }} />
              <ChartTooltip content={<TopTooltip />} cursor={{ fill: '#f1f5ef' }} />
              <Bar dataKey="area" name="Area" radius={[0, 6, 6, 0]} barSize={17}>
                {agricultureData.rows.map((row, index) => <Cell key={row.crop} fill={COLORS[index % COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer></div>
          <div className="chart-footnote">{agricultureData.unit} · mapped district records · Available years: {yearsShown.length ? yearsShown.join(' · ') : 'Period unavailable'}</div>
        </> : <ChartEmpty>Area-by-crop aggregate unavailable from the API.</ChartEmpty>}
      </article>

      <article className="surface chart-panel vital-panel">
        <div className="panel-heading"><div><p className="eyebrow">Population & vital records</p><h3>Birth and death registrations</h3></div><span className="period-pill">{SourcePeriod(birthSource)}</span></div>
        <p className="panel-description">District-level totals from the source workbook. These are registration counts, not population estimates.</p>
        {vitalRows.length ? <>
          <div className="chart-wrap"><ResponsiveContainer width="100%" height={258}>
            <BarChart data={vitalRows} margin={{ top: 16, right: 8, bottom: 2, left: 0 }}>
              <CartesianGrid stroke="#e8eee8" vertical={false} />
              <XAxis dataKey="event" tickLine={false} axisLine={false} tick={{ fill: '#596a61', fontSize: 12 }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fill: '#85948c', fontSize: 11 }} tickFormatter={(v) => fmt.format(v)} />
              <ChartTooltip content={<TopTooltip />} cursor={{ fill: '#f1f5ef' }} />
              <Bar dataKey="value" name="Source count" radius={[6, 6, 0, 0]} barSize={46}>
                {vitalRows.map((row, index) => <Cell key={row.event} fill={index === 0 ? '#df8d73' : '#73936c'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer></div>
          <div className="chart-footnote">Source period not supplied; totals are not annualized. Source totals do not reconcile with sex counts in some districts.</div>
        </> : <ChartEmpty>Birth/death state aggregates unavailable from the API.</ChartEmpty>}
      </article>
    </section>

    <section className="surface indicator-panel">
      <div className="panel-heading indicator-heading"><div><p className="eyebrow">Data coverage</p><h3>Development indicators in view</h3></div><span className="coverage-overview">{stateData ? `${Object.keys(sectors).length} source sectors` : 'Data unavailable'}</span></div>
      <div className="indicator-list">
        <IndicatorRow name="Population records" value={vitalRows.length ? 'Birth/death registrations available' : 'Data unavailable'} period={SourcePeriod(birthSource)} note="Registration counts only; no population totals" state={vitalRows.length ? 'available' : 'missing'} />
        <IndicatorRow name="Education" value={schools !== null && schools !== undefined ? `${formatApiNumber(schools)} total schools` : 'Data unavailable'} period={schoolMetric?.source?.years?.[0] || 'Period unavailable'} note={schoolMetric ? `${formatApiNumber(schoolMetric.metric.observations)} mapped district rows` : 'No state aggregate available'} state={schoolMetric ? 'available' : 'missing'} />
        <IndicatorRow name="Literacy" value="Data unavailable" period="Period not stated" note="District rates exist, but no comparable state rate is supplied" state="partial" />
        <IndicatorRow name="Health" value={healthSource?.imported_records !== null && healthSource?.imported_records !== undefined ? `${formatApiNumber(healthSource.imported_records)} district-month summaries` : 'Data unavailable'} period={healthSource?.period || 'Period unavailable'} note="Aggregated observation counts; no health outcome rate" state={healthSource ? 'available' : 'missing'} />
        <IndicatorRow name="Agriculture" value={agricultureData.rows.length ? 'Horticulture area measures' : 'Data unavailable'} period={yearsShown.join(' · ') || 'Period unavailable'} note={agricultureData.unit || 'Area unit unavailable'} state={agricultureData.rows.length ? 'available' : 'missing'} />
        <IndicatorRow name="Crop statistics" value="Data unavailable" period="Period not stated" note="District matrix has no year or unit metadata; national crop data is excluded" state="partial" />
        <IndicatorRow name="Rainfall" value="Data unavailable" period="Period unavailable" note="Source file is a Git LFS pointer without its data payload" state="missing" />
        <IndicatorRow name="EV infrastructure" value={evCount !== null && evCount !== undefined ? `${formatApiNumber(evCount)} mapped station records` : 'Data unavailable'} period={evApiPeriod} note={stationSource ? `${formatApiNumber(stationSource.aggregates?.districts_covered)} districts mapped from ${formatApiNumber(stationSource.source_rows)} source rows` : 'No state aggregate available'} state={stationSource ? 'available' : 'missing'} />
      </div>
    </section>

    <section className="overview-links">
      <div><p className="eyebrow">Continue exploring</p><h3>Take the state view further</h3></div>
      <Link to="/comparison" className="quick-link"><span className="quick-link-icon">↔</span><span><strong>District comparison</strong><small>Compare available indicators across districts</small></span><span className="quick-arrow">↗</span></Link>
      <Link to="/rankings" className="quick-link"><span className="quick-link-icon">↟</span><span><strong>District rankings</strong><small>Explore rankings where source coverage supports them</small></span><span className="quick-arrow">↗</span></Link>
    </section>
  </div>;
}

function IndicatorRow({ name, value, period, note, state }) {
  return <div className="indicator-row">
    <span className={`indicator-status ${state}`} aria-hidden="true" />
    <strong>{name}</strong>
    <span className={`indicator-value ${value === 'Data unavailable' ? 'muted' : ''}`}>{value}</span>
    <span className="indicator-period">{period}</span>
    <span className="indicator-note">{note}</span>
  </div>;
}
