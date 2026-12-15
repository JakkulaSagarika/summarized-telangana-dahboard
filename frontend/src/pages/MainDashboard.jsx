import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import L from 'leaflet';
import { GeoJSON, MapContainer, useMap } from 'react-leaflet';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, PolarAngleAxis,
  PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip,
  XAxis, YAxis,
} from 'recharts';
import { dashboardSectors, districtCoverageForSector } from '../data/dashboardSectors.js';
import HomeVisualizations from '../components/HomeVisualizations.jsx';
import 'leaflet/dist/leaflet.css';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const chartColors = { district: '#287c70', state: '#e8b65b', grid: '#dfe6dd', text: '#66766f' };

async function getJson(path) {
  const response = await fetch(`${API_BASE}${path}`);
  if (!response.ok) {
    let message = `Could not load portal data (${response.status}).`;
    try { message = (await response.json())?.error?.message || message; } catch { /* Keep the status message. */ }
    throw new Error(message);
  }
  return response.json();
}

const fmt = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
  ? 'Unavailable' : number.format(Number(value));

function getSources(stats, sourceKey) {
  return Array.isArray(stats?.sectors?.[sourceKey]) ? stats.sectors[sourceKey] : [];
}

function sumSources(sources) {
  return sources.reduce((sum, source) => sum + (Number(source.imported_records) || 0), 0);
}

function sourcePeriod(source) {
  if (!source) return 'Period unavailable';
  if (Array.isArray(source.years) && source.years.length) return source.years.join(', ');
  return source.period || 'Period not stated';
}

function latestHorticultureArea(sources) {
  return sources.flatMap((source) => (source.aggregates?.metrics || []).map((metric) => ({ ...metric, source })))
    .filter((metric) => metric.measure === 'Area' && Number.isFinite(Number(metric.sum))
      && /grand total of horticulture crops/i.test(metric.crop_name || ''))
    .sort((a, b) => String(b.period || '').localeCompare(String(a.period || '')))[0] || null;
}

function educationMetric(sources) {
  return sources.flatMap((source) => (source.aggregates?.metrics || []).map((metric) => ({ ...metric, source })))
    .filter((metric) => /total schools/i.test(metric.name || '') && Number.isFinite(Number(metric.sum)))
    .sort((a, b) => String(b.period || '').localeCompare(String(a.period || '')))[0] || null;
}

function workerCount(sources) {
  const rows = sources[0]?.aggregates?.source_records_by_registration_year;
  if (!Array.isArray(rows)) return null;
  return rows.reduce((sum, row) => sum + (Number(row.source_record_count) || 0), 0);
}

function sectorValue(sector, sources) {
  if (!sources.length) return { value: 'No data', period: 'Period unavailable', note: 'No matching state source for this period.' };
  if (sector.key === 'agriculture') {
    const metric = latestHorticultureArea(sources);
    if (metric) return { value: fmt(metric.sum), unit: metric.unit_note || 'Area', period: metric.period || sourcePeriod(metric.source), note: 'Horticulture area reported' };
  }
  if (sector.key === 'education') {
    const metric = educationMetric(sources);
    if (metric) return { value: fmt(metric.sum), unit: 'schools', period: metric.period || sourcePeriod(metric.source), note: metric.name };
  }
  if (sector.key === 'construction_workers_welfare') {
    const total = workerCount(sources);
    if (total !== null) return { value: fmt(total), unit: 'worker rows', period: 'Registration years in source', note: 'Privacy-safe year counts' };
  }
  const records = sumSources(sources);
  const period = [...new Set(sources.flatMap((source) => source.years || (source.period ? [source.period] : [])))].join(', ');
  const noun = sector.key === 'health' ? 'district-month summaries'
    : sector.key === 'ev_stations' ? 'station records'
      : sector.key === 'literacy' ? 'district records'
        : sector.key === 'rainfall' ? 'daily records' : 'imported records';
  return { value: fmt(records), unit: noun, period: period || 'Period not stated', note: `${number.format(records)} ${noun}` };
}

function currentCoverage(district, sector, year) {
  return districtCoverageForSector(district, sector.sourceKey, year)
    .reduce((sum, entry) => sum + (Number(entry.record_count) || 0), 0);
}

function isFiniteValue(value) {
  return value !== null && value !== undefined && value !== ''
    && !(typeof value === 'string' && value.trim() === '')
    && Number.isFinite(Number(value));
}

function hasValidRainfallAgricultureObservations(visualizations) {
  return (visualizations?.agriculture_climate?.periods || []).some((period) =>
    (period.rows || []).some((row) => row.district
      && [row.rainfall, row.production, row.crop_area].every(isFiniteValue)
      && Number(row.rainfall) >= 0 && Number(row.production) >= 0 && Number(row.crop_area) > 0));
}

function MapBounds({ data }) {
  const map = useMap();
  useEffect(() => {
    if (!data?.features?.length) return;
    const bounds = L.geoJSON(data).getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [14, 14] });
  }, [data, map]);
  return null;
}

function TelanganaMap({ data, selectedSlug, onSelect, error, loading }) {
  const geoLayer = useRef(null);
  if (error) return <div className="map-state" role="status">District map unavailable: {error}</div>;
  if (loading) return <div className="map-state" role="status">Loading district boundaries…</div>;
  if (!data?.features?.length) return <div className="map-state" role="status">No district boundary data is available.</div>;
  return <MapContainer className="main-telangana-map" center={[17.9, 79.1]} zoom={6} scrollWheelZoom={true} zoomControl>
    <MapBounds data={data} />
    <GeoJSON ref={geoLayer} key={`${data.features.length}-${selectedSlug || ''}`} data={data}
      style={(feature) => ({
        color: feature?.properties?.slug === selectedSlug ? '#173f3a' : '#287c70',
        weight: feature?.properties?.slug === selectedSlug ? 2.6 : 1.15,
        fillColor: feature?.properties?.slug === selectedSlug ? '#e8b65b' : '#8fc5b4',
        fillOpacity: feature?.properties?.slug === selectedSlug ? 0.88 : 0.64,
      })}
      onEachFeature={(feature, layer) => {
        const properties = feature?.properties || {};
        layer.bindTooltip(properties.name || 'District', { sticky: true, direction: 'top' });
        layer.on({
          mouseover: () => layer.setStyle({ weight: 2.4, fillOpacity: 0.9 }),
          mouseout: () => geoLayer.current?.resetStyle(layer),
          click: () => onSelect(properties.slug),
        });
      }} />
  </MapContainer>;
}

function SectionHeading({ eyebrow, title, action }) {
  return <div className="section-heading"><div><span className="section-eyebrow">{eyebrow}</span><h2>{title}</h2></div>{action}</div>;
}

function LoadingPanel({ children }) {
  return <div className="dashboard-empty" role="status">{children}</div>;
}

function SectorConstellation({ comparisonAvailability }) {
  const navigate = useNavigate();
  const [selectedSector, setSelectedSector] = useState(null);
  const cx = 180;
  const cy = 183;
  const points = dashboardSectors.map((sector, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2 / dashboardSectors.length);
    return { ...sector, x: cx + Math.cos(angle) * 132, y: cy + Math.sin(angle) * 143 };
  });
  const comparisons = [
    ...(comparisonAvailability.rainfallAgriculture ? [{ from: 'rainfall', to: 'agriculture', type: 'supported', label: 'Supported comparison: Rainfall and Agriculture. Select either sector, then activate the other to open its analytics.' }] : []),
    ...(comparisonAvailability.educationLiteracy ? [{ from: 'education', to: 'literacy', type: 'supported', label: 'Supported comparison: Education and Literacy. Select either sector, then activate the other to open its analytics.' }] : []),
    { from: 'rainfall', to: 'crop_analytics', type: 'potential', label: 'Potential comparison only: Rainfall and Crop Analytics. Reporting periods and district coverage need validation; no comparison is established.' },
  ];
  const supportedPartners = selectedSector
    ? comparisons.filter((item) => item.type === 'supported' && (item.from === selectedSector || item.to === selectedSector))
      .map((item) => item.from === selectedSector ? item.to : item.from)
    : [];
  const comparisonFor = (left, right) => comparisons.find((item) =>
    (item.from === left && item.to === right) || (item.from === right && item.to === left));
  const sectorLabel = (key) => dashboardSectors.find((item) => item.key === key)?.label || key;
  const onSectorActivate = (sector) => {
    const isSupportedRelated = supportedPartners.includes(sector.key);
    if (selectedSector === sector.key || isSupportedRelated) {
      navigate(`/districts?sector=${sector.key}`);
      return;
    }
    setSelectedSector(sector.key);
  };
  const labelLines = {
    'Birth & Death': ['Birth & Death'], 'EV Stations': ['EV Stations'],
    'Construction Workers Welfare': ['Construction', 'Workers Welfare'], 'Crop Analytics': ['Crop Analytics'],
  };
  return <>
    <div className="constellation-visual" role="group" aria-label="Telangana Development Network" aria-describedby="network-legend">
    <svg className="constellation-lines" viewBox="0 0 360 365" aria-hidden="true">
      <circle cx={cx} cy={cy} r="139" className="constellation-orbit" />
      <circle cx={cx} cy={cy} r="102" className="constellation-orbit faint" />
      {comparisons.map((comparison) => {
        const from = points.find((sector) => sector.key === comparison.from);
        const to = points.find((sector) => sector.key === comparison.to);
        const isActive = comparison.type === 'supported' && (selectedSector === from.key || selectedSector === to.key);
        return <line key={`${comparison.from}-${comparison.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y}
          className={`network-connection network-connection-${comparison.type}${isActive ? ' is-active' : ''}`} />;
      })}
    </svg>
    <div className="constellation-center" aria-label="Telangana, central node"><strong>TS</strong><span>TELANGANA</span></div>
    {points.map((sector) => {
      const lines = labelLines[sector.label] || [sector.label];
      const isSelected = selectedSector === sector.key;
      const isRelated = supportedPartners.includes(sector.key);
      const potential = selectedSector && comparisonFor(selectedSector, sector.key)?.type === 'potential';
      const relationshipHints = comparisons.filter((item) => item.from === sector.key || item.to === sector.key)
        .map((item) => `${item.type === 'supported' ? 'Supported comparison' : 'Potential comparison'} with ${sectorLabel(item.from === sector.key ? item.to : item.from)}${item.type === 'potential' ? ' (validation needed)' : ''}`);
      const tooltip = [
        isRelated
          ? `Supported comparison with ${sectorLabel(selectedSector)}. Activate to open ${sector.label} analytics.`
          : potential
            ? `Potential relationship with ${sectorLabel(selectedSector)}; more data and validation are needed. Activate to select ${sector.label}.`
            : `${sector.label}. Activate to highlight this sector${isSelected ? ' again to open its analytics' : ''}.`,
        ...relationshipHints,
      ].join(' · ');
      return <button type="button" key={sector.key}
        className={`constellation-node${isSelected ? ' is-selected' : ''}${isRelated ? ' is-related' : ''}${selectedSector && !isSelected && !isRelated ? ' is-muted' : ''}`}
        aria-label={tooltip} aria-pressed={isSelected} title={tooltip}
        onClick={() => onSectorActivate(sector)}
        style={{ left: `${(sector.x / 360) * 100}%`, top: `${(sector.y / 365) * 100}%`, '--sector-color': sector.color }}>
        <span className="constellation-node-dot" aria-hidden="true">{sector.icon}</span>
        <span className="constellation-label">{lines.map((line) => <span key={line}>{line}</span>)}</span>
      </button>;
    })}
    </div>
    <div className="network-legend" id="network-legend" aria-label="Connection legend">
      <span><i className="network-legend-line is-supported" />Supported comparison</span>
      <span><i className="network-legend-line is-potential" />Potential; validation needed</span>
      <span><i className="network-legend-line is-independent" />No line: no comparison shown</span>
    </div>
    <p className="constellation-note" aria-live="polite">{selectedSector
      ? `${sectorLabel(selectedSector)} selected${supportedPartners.length ? ` · related: ${supportedPartners.map(sectorLabel).join(', ')}` : ' · no supported comparison shown'}. Select it again to open its analytics, or select a supported related sector to open that sector's analytics.`
      : 'Select a sector to highlight it and see supported comparisons. Select it again to open its analytics.'}</p>
  </>;
}

function SectorKpiCard({ sector, sources, year }) {
  const metric = sectorValue(sector, sources);
  return <Link to={`/districts?sector=${sector.key}`} className="sector-kpi-card" style={{ '--sector-color': sector.color }}>
    <span className="sector-kpi-icon" aria-hidden="true">{sector.icon}</span>
    <span className="sector-kpi-title">{sector.label}</span>
    <strong>{metric.value}</strong>
    <span className="sector-kpi-unit">{metric.unit || metric.note}</span>
    <span className="sector-kpi-period">{year || metric.period}</span>
  </Link>;
}

function InsightCarousel({ cards, loading, error }) {
  return <div className="insight-carousel" aria-label="Telangana state insights">
    {loading && <LoadingPanel>Loading source-backed insights…</LoadingPanel>}
    {!loading && error && <LoadingPanel>Insights unavailable: {error}</LoadingPanel>}
    {!loading && !error && !cards.length && <LoadingPanel>No validated insight is available for this reporting period.</LoadingPanel>}
    {!loading && !error && cards.map((card) => <article className="insight-card" key={card.title}>
      <span className="insight-category">{card.category}</span><h3>{card.title}</h3><p>{card.description}</p>
      <div className="insight-stat"><strong>{card.stat}</strong><span>{card.statLabel}</span></div>
    </article>)}
  </div>;
}

function DistrictFingerprint({ districts, selectedSlug, onSelect, year }) {
  const selected = districts.find((district) => district.slug === selectedSlug);
  const data = dashboardSectors.map((sector) => {
    const values = districts.map((district) => currentCoverage(district, sector, year));
    const maximum = Math.max(...values, 0);
    const stateAverage = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
    const raw = selected ? currentCoverage(selected, sector, year) : 0;
    const hasCoverage = maximum > 0;
    return {
      sector: sector.label.replace('Construction Workers Welfare', 'Workers'),
      district: hasCoverage ? Math.round((raw / maximum) * 100) : null,
      state: hasCoverage ? Math.round((stateAverage / maximum) * 100) : null,
      hasCoverage,
    };
  });
  const hasData = data.some((item) => item.hasCoverage);
  return <div className="fingerprint-content">
    <label className="district-select-label">District
      <select value={selectedSlug} onChange={(event) => onSelect(event.target.value)} disabled={!districts.length}>
        {districts.map((district) => <option key={district.slug} value={district.slug}>{district.name}</option>)}
      </select>
    </label>
    {!districts.length ? <LoadingPanel>District coverage is unavailable.</LoadingPanel> : !hasData
      ? <LoadingPanel>No comparable source coverage is available for this reporting period.</LoadingPanel>
      : <div className="radar-wrap" role="img" aria-label={`Normalized sector data coverage for ${selected?.name || 'selected district'} compared with Telangana average`}>
        <ResponsiveContainer width="100%" height="100%"><RadarChart data={data} outerRadius="66%">
          <PolarGrid stroke={chartColors.grid} />
          <PolarAngleAxis dataKey="sector" tick={{ fill: chartColors.text, fontSize: 8 }} />
          <PolarRadiusAxis angle={90} domain={[0, 100]} tickCount={3} axisLine={false} tick={{ fill: chartColors.text, fontSize: 7 }} />
          <Radar name={selected?.name || 'Selected district'} dataKey="district" stroke={chartColors.district} fill={chartColors.district} fillOpacity={0.18} strokeWidth={2} connectNulls={false} />
          <Radar name="Telangana average" dataKey="state" stroke={chartColors.state} fill={chartColors.state} fillOpacity={0.1} strokeWidth={2} strokeDasharray="5 3" connectNulls={false} />
          <Legend wrapperStyle={{ fontSize: 8 }} />
          <Tooltip formatter={(value) => value === null ? 'Unavailable' : `${value}/100 of sector maximum`} />
        </RadarChart></ResponsiveContainer>
      </div>}
    <p className="radar-note">0–100 shows mapped source-record coverage relative to the highest district in each sector. This is data coverage, not a development score.</p>
  </div>;
}

function VisualizationPanel({ eyebrow, title, children, className = '' }) {
  return <article className={`state-viz-panel ${className}`}><SectionHeading eyebrow={eyebrow} title={title} />{children}</article>;
}

function LiteracyComparison({ rows, loading, error }) {
  const sorted = [...rows].sort((a, b) => b.rate - a.rate);
  const best = sorted[0];
  const lowest = sorted.at(-1);
  if (loading) return <LoadingPanel>Comparing available district literacy rates…</LoadingPanel>;
  if (error) return <LoadingPanel>District literacy comparison unavailable: {error}</LoadingPanel>;
  if (!rows.length) return <LoadingPanel>No comparable district literacy values are available.</LoadingPanel>;
  return <>
    <div className="literacy-extremes">
      <div><span>Highest reported female literacy</span><strong>{best.name} · {fmt(best.rate)}%</strong></div>
      <div><span>Lowest reported female literacy</span><strong>{lowest.name} · {fmt(lowest.rate)}%</strong></div>
    </div>
    <div className="viz-chart literacy-chart" role="img" aria-label="Female literacy rate by district, source units shown as percent">
      <ResponsiveContainer width="100%" height={Math.max(270, rows.length * 17)}><BarChart data={sorted} layout="vertical" margin={{ top: 4, right: 22, bottom: 4, left: 4 }}>
        <CartesianGrid stroke={chartColors.grid} horizontal={false} />
        <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: chartColors.text, fontSize: 9 }} />
        <YAxis type="category" dataKey="name" width={91} tick={{ fill: chartColors.text, fontSize: 8 }} interval={0} />
        <Tooltip formatter={(value) => [`${fmt(value)}%`, 'Female literacy rate']} />
        <Bar dataKey="rate" name="Female literacy rate" radius={[0, 4, 4, 0]}>
          {sorted.map((row, index) => <Cell key={row.slug} fill={index === 0 || index === sorted.length - 1 ? '#287c70' : '#91b9a5'} />)}
        </Bar>
      </BarChart></ResponsiveContainer>
    </div>
    <p className="viz-source-note">Source field: Literacy Rate Females. The dataset does not state a reporting year.</p>
  </>;
}

function DistrictCoverageComparison({ districts, sectorKey, setSectorKey, year }) {
  const sector = dashboardSectors.find((item) => item.key === sectorKey) || dashboardSectors[0];
  const rows = districts.map((district) => ({
    name: district.name,
    slug: district.slug,
    records: currentCoverage(district, sector, year),
  })).filter((row) => row.records > 0).sort((a, b) => b.records - a.records);
  return <>
    <label className="district-select-label">Sector
      <select value={sector.key} onChange={(event) => setSectorKey(event.target.value)}>
        {dashboardSectors.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
      </select>
    </label>
    {!rows.length ? <LoadingPanel>No district records match this sector and reporting period.</LoadingPanel>
      : <div className="viz-chart district-coverage-chart" role="img" aria-label={`District source-record coverage for ${sector.label}`}>
        <ResponsiveContainer width="100%" height={Math.max(270, rows.length * 17)}><BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 2 }}>
          <CartesianGrid stroke={chartColors.grid} horizontal={false} />
          <XAxis type="number" tick={{ fill: chartColors.text, fontSize: 9 }} tickFormatter={(value) => number.format(value)} />
          <YAxis type="category" dataKey="name" width={88} tick={{ fill: chartColors.text, fontSize: 8 }} interval={0} />
          <Tooltip formatter={(value) => [number.format(value), 'Mapped source records']} />
          <Bar dataKey="records" name="Mapped source records" fill={sector.color} radius={[0, 4, 4, 0]} />
        </BarChart></ResponsiveContainer>
      </div>}
    <p className="viz-source-note">Record counts measure source coverage only; they do not indicate district performance.</p>
  </>;
}

function SectorCoverageChart({ districts, year }) {
  const rows = dashboardSectors.map((sector) => ({
    name: sector.label,
    districts: districts.filter((district) => currentCoverage(district, sector, year) > 0).length,
    color: sector.color,
  }));
  return !districts.length ? <LoadingPanel>District coverage is unavailable.</LoadingPanel> :
    <div className="viz-chart compact-coverage-chart" role="img" aria-label="Number of districts with source records in each sector">
      <ResponsiveContainer width="100%" height="285"><BarChart data={rows} layout="vertical" margin={{ top: 4, right: 19, bottom: 4, left: 2 }}>
        <CartesianGrid stroke={chartColors.grid} horizontal={false} />
        <XAxis type="number" domain={[0, Math.max(districts.length, 1)]} tick={{ fill: chartColors.text, fontSize: 9 }} />
        <YAxis type="category" dataKey="name" width={140} tick={{ fill: chartColors.text, fontSize: 8 }} interval={0} />
        <Tooltip formatter={(value) => [`${value} districts`, 'Coverage']} />
        <Bar dataKey="districts" name="Districts covered" radius={[0, 4, 4, 0]}>{rows.map((row) => <Cell key={row.name} fill={row.color} />)}</Bar>
      </BarChart></ResponsiveContainer>
    </div>;
}

function HistoricalTrend({ sources, loading, year }) {
  const data = sources.flatMap((source) => (source.aggregates?.metrics || [])
    .filter((metric) => metric.measure === 'Area' && Number.isFinite(Number(metric.sum))
      && /grand total of horticulture crops/i.test(metric.crop_name || ''))
    .map((metric) => ({ period: metric.period || sourcePeriod(source), value: Number(metric.sum) }))
  ).sort((a, b) => String(a.period).localeCompare(String(b.period)));
  if (loading) return <LoadingPanel>Loading reported time series…</LoadingPanel>;
  if (data.length < 2) return <LoadingPanel>{year ? 'Choose all periods to view the available agriculture history.' : 'Fewer than two comparable historical observations are available.'}</LoadingPanel>;
  return <>
    <div className="viz-chart trend-chart" role="img" aria-label="Horticulture area reported by fiscal year, in acres">
      <ResponsiveContainer width="100%" height={280}><LineChart data={data} margin={{ top: 16, right: 15, bottom: 4, left: 5 }}>
        <CartesianGrid stroke={chartColors.grid} vertical={false} />
        <XAxis dataKey="period" tick={{ fill: chartColors.text, fontSize: 9 }} />
        <YAxis tick={{ fill: chartColors.text, fontSize: 9 }} tickFormatter={(value) => number.format(value)} />
        <Tooltip formatter={(value) => [`${fmt(value)} acres`, 'Horticulture area']} />
        <Line type="monotone" dataKey="value" name="Horticulture area" stroke="#287c70" strokeWidth={2.5} activeDot={{ r: 5 }} dot={{ r: 3, fill: '#e8b65b', stroke: '#287c70' }} />
      </LineChart></ResponsiveContainer>
    </div>
    <p className="viz-source-note">Grand Total Of Horticulture Crops · Area in Acres · source-reported values</p>
  </>;
}

export default function MainDashboard({ year, setYear, onYearsChange, showVisualizations = true }) {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [admin, setAdmin] = useState(null);
  const [districts, setDistricts] = useState([]);
  const [boundaries, setBoundaries] = useState(null);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [coverageSector, setCoverageSector] = useState('agriculture');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mapError, setMapError] = useState('');
  const [literacyRows, setLiteracyRows] = useState([]);
  const [literacyLoading, setLiteracyLoading] = useState(true);
  const [literacyError, setLiteracyError] = useState('');
  const [homeVisualizations, setHomeVisualizations] = useState(null);
  const [visualizationsLoading, setVisualizationsLoading] = useState(showVisualizations);
  const [visualizationsError, setVisualizationsError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setStats(null);
    const params = new URLSearchParams();
    if (year) params.set('year', year);
    const query = params.size ? `?${params}` : '';
    Promise.allSettled([
      getJson(`/statistics/${query}`), getJson('/administrative/summary/'), getJson('/districts/'),
    ]).then(([statistics, administrative, districtList]) => {
      if (!active) return;
      const failures = [];
      if (statistics.status === 'fulfilled') setStats(statistics.value);
      else failures.push(`State indicators: ${statistics.reason.message}`);
      if (administrative.status === 'fulfilled') setAdmin(administrative.value);
      else failures.push(`Administrative counts: ${administrative.reason.message}`);
      if (districtList.status === 'fulfilled') {
        const results = districtList.value.results || [];
        setDistricts(results);
        if (!selectedSlug || !results.some((item) => item.slug === selectedSlug)) {
          setSelectedSlug(results.find((item) => item.name === 'Hyderabad')?.slug || results[0]?.slug || '');
        }
      } else failures.push(`District list: ${districtList.reason.message}`);
      setError(failures.join(' '));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year, retry, showVisualizations]);

  useEffect(() => {
    if (!showVisualizations) {
      setHomeVisualizations(null);
      setVisualizationsError('');
      setVisualizationsLoading(false);
      return undefined;
    }
    let active = true;
    setVisualizationsLoading(true);
    setVisualizationsError('');
    getJson('/statistics/?include_visualizations=true&visualizations_only=true')
      .then((result) => { if (active) setHomeVisualizations(result.visualizations || null); })
      .catch((err) => { if (active) setVisualizationsError(err.message); })
      .finally(() => { if (active) setVisualizationsLoading(false); });
    return () => { active = false; };
  }, [showVisualizations, retry]);

  useEffect(() => {
    let active = true;
    getJson('/districts/geojson/').then((data) => {
      if (active) setBoundaries(Array.isArray(data?.features) ? data : null);
    }).catch((err) => { if (active) setMapError(err.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!districts.length) return undefined;
    let active = true;
    setLiteracyLoading(true);
    setLiteracyError('');
    const loadRows = async () => {
      const rows = [];
      const batchSize = 6;
      for (let start = 0; start < districts.length; start += batchSize) {
        const batch = districts.slice(start, start + batchSize);
        const results = await Promise.allSettled(batch.map(async (district) => {
          const detail = await getJson(`/districts/${district.slug}/statistics/?sector=literacy&limit=5`);
          const record = detail.records?.find((entry) => {
            const rate = entry.values?.['Literacy Rate Females'];
            return rate !== null && rate !== undefined && rate !== '' && Number.isFinite(Number(rate));
          });
          return record ? { name: district.name, slug: district.slug, rate: Number(record.values['Literacy Rate Females']) } : null;
        }));
        for (const result of results) {
          if (result.status === 'fulfilled' && result.value) rows.push(result.value);
          else if (result.status === 'rejected') throw result.reason;
        }
      }
      return rows;
    };
    loadRows().then((rows) => { if (active) setLiteracyRows(rows); })
      .catch((err) => { if (active) setLiteracyError(err.message); })
      .finally(() => { if (active) setLiteracyLoading(false); });
    return () => { active = false; };
  }, [districts]);

  const allSources = useMemo(() => Object.entries(stats?.sectors || {}).flatMap(([sourceKey, sources]) =>
    (Array.isArray(sources) ? sources : []).map((source) => ({ ...source, sourceKey }))), [stats]);
  const years = useMemo(() => [...new Set(allSources.flatMap((source) =>
    Array.isArray(source.years) ? source.years : source.period ? [source.period] : []))]
    .flatMap((period) => {
      if (/^\d{4}$/.test(period)) return [period];
      const match = period.match(/^(\d{4})-(\d{2})$/);
      if (!match) return [];
      const nextYear = String((Number(match[1]) + 1) % 100).padStart(2, '0');
      return match[2] === nextYear ? [period] : [match[1]];
    }).sort((a, b) => b.localeCompare(a)), [allSources]);
  useEffect(() => { onYearsChange(years); }, [years, onYearsChange]);

  const sectorCoverage = useMemo(() => dashboardSectors.map((sector) => {
    const counts = districts.map((district) => currentCoverage(district, sector, year));
    return { sector, counts, covered: counts.filter((value) => value > 0).length, records: counts.reduce((sum, value) => sum + value, 0) };
  }), [districts, year]);
  const sectorSources = (sector) => getSources(stats, sector.sourceKey);
  const educationDistrictNames = new Set(districts
    .filter((district) => currentCoverage(district, dashboardSectors[1], year) > 0)
    .map((district) => district.name));
  const literacyDistrictNames = new Set(literacyRows.map((row) => row.name));
  const comparisonAvailability = {
    rainfallAgriculture: hasValidRainfallAgricultureObservations(homeVisualizations),
    educationLiteracy: educationMetric(sectorSources(dashboardSectors[1])) !== null
      && [...educationDistrictNames].some((name) => literacyDistrictNames.has(name)),
  };
  const selectedDistrict = districts.find((district) => district.slug === selectedSlug);
  const administrative = Object.fromEntries((admin?.results || []).map((item) => [item.entity_type, item]));
  const adminKpis = [
    { icon: '⌖', label: 'Total Districts', value: administrative.district?.count, note: 'Current boundary inventory', scope: 'Current' },
    { icon: '▦', label: 'Municipalities', value: administrative.municipality?.count, note: 'Source-listed entity count', scope: 'Source observed' },
    { icon: '⌂', label: 'Gram Panchayats', value: administrative.gram_panchayat?.count, note: 'Source-listed entity count', scope: 'Source observed' },
    { icon: '▥', label: 'Municipal Corporations', value: administrative.municipal_corporation?.count, note: 'Source-listed entity count', scope: 'Source observed' },
  ];

  const evSource = sectorSources(dashboardSectors[2])[0];
  const healthSource = sectorSources(dashboardSectors[6])[0];
  const horticulture = latestHorticultureArea(sectorSources(dashboardSectors[5]));
  const monthCount = healthSource?.aggregates?.monthly_observation_counts?.length || 0;
  const insights = [];
  if (evSource) insights.push({
    category: 'EV infrastructure', title: 'Charging station records are mapped across districts',
    description: 'Source-listed charging records are available in the district coverage inventory.',
    stat: fmt(evSource.imported_records), statLabel: `${fmt(sectorCoverage.find((item) => item.sector.key === 'ev_stations')?.covered)} districts · ${sourcePeriod(evSource)}`,
  });
  if (healthSource) insights.push({
    category: 'Healthcare', title: 'Monthly health summaries are available',
    description: 'Imported observations are aggregated by district and month; they are not health outcome rates.',
    stat: fmt(healthSource.imported_records), statLabel: `${monthCount} reporting months · source summaries`,
  });
  if (horticulture) insights.push({
    category: 'Agriculture', title: 'Horticulture area is reported for the latest available period',
    description: 'The figure is the source total for Grand Total Of Horticulture Crops.',
    stat: `${fmt(horticulture.sum)} ${horticulture.unit_note || ''}`.trim(), statLabel: horticulture.period || sourcePeriod(horticulture.source),
  });
  if (districts.length) {
    const withSectorData = sectorCoverage.filter((item) => item.covered > 0).length;
    insights.push({
      category: 'Data coverage', title: 'District records span multiple sectors',
      description: 'Coverage counts reflect records present in the current district mapping.',
      stat: `${withSectorData}/9`, statLabel: 'sectors with mapped district records',
    });
  }

  const agricultureSources = sectorSources(dashboardSectors[5]);
  const stateKpisLoading = loading && !admin;
  const boundaryCount = boundaries?.features?.length;

  return <div className="main-dashboard">
    <section className="dashboard-hero">
      <div className="hero-atmosphere" aria-hidden="true"><span /><span /><span /></div>
      <div className="hero-content"><span className="hero-kicker">TELANGANA · STATEWIDE INTELLIGENCE</span>
        <h1>One State.<br /><em>Multiple Perspectives.</em></h1>
        <p>Explore Telangana through connected, source-backed development data.</p>
      </div>
      <div className="hero-seal" aria-hidden="true"><span>TS</span><small>STATE<br />INTELLIGENCE</small></div>
      <div className="hero-foot"><span><i className={error ? 'offline' : loading ? 'pending' : ''} />{error ? 'Some data unavailable' : loading ? 'Connecting to data' : 'Live data connection'}</span><span>{stats?.scope || 'Statewide overview'}</span></div>
    </section>

    <div className="dashboard-control-row">
      <div className="reporting-caption"><span className="caption-dot" /> Showing {year || 'all available reporting periods'}</div>
      {error && <div className="dashboard-error" role="alert"><span>Some dashboard data could not be loaded.</span> {error} <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
    </div>

    <div className="state-kpis" aria-label="State administrative indicators">
      {adminKpis.map((item) => <article className="state-kpi" key={item.label}>
        <div className="state-kpi-heading"><span className="state-kpi-icon" aria-hidden="true">{item.icon}</span><span>{item.scope}</span></div>
        <div className="state-kpi-value">{stateKpisLoading ? <span className="skeleton-value" /> : fmt(item.value)}</div>
        <h2>{item.label}</h2><p>{item.note}</p>
      </article>)}
    </div>
    <p className="source-scope-note">Municipality, gram panchayat and corporation totals are source-listed entities; the workbook does not certify completeness.</p>

    <section className="dashboard-three-column" aria-label="Telangana state overview">
      <article className="three-column-panel constellation-panel">
        <SectionHeading eyebrow="Explore connected sectors" title="Sector Constellation" />
        <SectorConstellation comparisonAvailability={comparisonAvailability} />
        <Link className="sector-connections-link" to="/sector-connections">Explore All Sector Connections →</Link>
      </article>

      <article className="three-column-panel main-map-panel">
        <SectionHeading eyebrow={`${boundaryCount || 'Current'} district boundaries`} title="Telangana Map" action={<span className="panel-count">{boundaryCount ? fmt(boundaryCount) : '—'} districts</span>} />
        <div className="main-map-wrap"><TelanganaMap data={boundaries} selectedSlug={selectedSlug} onSelect={(slug) => {
          if (!slug) return;
          setSelectedSlug(slug);
          navigate(`/districts?district=${encodeURIComponent(slug)}`);
        }} error={mapError} loading={!boundaries && !mapError} /></div>
        <div className="map-selection-row"><span>{selectedDistrict ? `${selectedDistrict.name} selected` : loading ? 'Loading districts…' : 'Select a district boundary'}</span>
          {selectedDistrict && <Link to={`/districts?district=${selectedDistrict.slug}`} className="map-open-link">District Analytics ↗</Link>}
        </div>
      </article>

      <div className="right-dashboard-column">
        <article className="three-column-panel insights-panel">
          <SectionHeading eyebrow="Evidence from current sources" title="Telangana State Insights" />
          <InsightCarousel cards={insights} loading={loading} error={error && !stats ? error : ''} />
          <div className="swipe-hint">Swipe to explore <span aria-hidden="true">→</span></div>
        </article>
        <article className="three-column-panel fingerprint-panel">
          <SectionHeading eyebrow="Selected district vs state" title="District Development Fingerprint" />
          <DistrictFingerprint districts={districts} selectedSlug={selectedSlug} onSelect={setSelectedSlug} year={year} />
        </article>
      </div>
    </section>

    <section className="sector-kpi-section" aria-label="Nine sector indicators">
      <div className="sector-kpi-heading"><div><span className="section-eyebrow">Statewide source indicators</span><h2>Sector KPIs</h2></div><span>Values reflect the source and reporting period shown</span></div>
      {loading && !stats ? <LoadingPanel>Loading sector indicators…</LoadingPanel> : error && !stats ? <LoadingPanel>Sector indicators unavailable: {error}</LoadingPanel> :
        <div className="sector-kpi-strip">{dashboardSectors.map((sector) => <SectorKpiCard key={sector.key} sector={sector} sources={sectorSources(sector)} year={year} />)}</div>}
    </section>

    {!showVisualizations && <section className="state-visualizations">
      <SectionHeading eyebrow="District and sector evidence" title="Telangana State Visualizations" />
      <div className="state-viz-grid">
        <VisualizationPanel eyebrow="Highest and lowest" title="District literacy comparison" className="literacy-panel">
          <LiteracyComparison rows={literacyRows} loading={literacyLoading} error={literacyError} />
        </VisualizationPanel>
        <VisualizationPanel eyebrow="District-wise comparison" title="Source record coverage by district" className="district-comparison-panel">
          <DistrictCoverageComparison districts={districts} sectorKey={coverageSector} setSectorKey={setCoverageSector} year={year} />
        </VisualizationPanel>
        <VisualizationPanel eyebrow="Geographic reach" title="Sector-wise district coverage" className="sector-coverage-panel">
          <SectorCoverageChart districts={districts} year={year} />
          <p className="viz-source-note">Mapped districts with at least one source record for the selected reporting period.</p>
        </VisualizationPanel>
        <VisualizationPanel eyebrow="Historical trend" title="Horticulture area by period" className="historical-panel">
          <HistoricalTrend sources={agricultureSources} loading={loading} year={year} />
        </VisualizationPanel>
      </div>
    </section>}
    {showVisualizations && <HomeVisualizations data={homeVisualizations} districts={districts} loading={visualizationsLoading} error={visualizationsError} />}
  </div>;
}
