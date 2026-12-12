import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dashboardSectors } from '../data/dashboardSectors.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const formatNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const fmt = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
  ? 'Unavailable' : formatNumber.format(Number(value));
const chartPalette = ['#287c70', '#e8b65b', '#6686a7', '#9b79ad', '#d47d62', '#82a36e'];

async function getJson(path) {
  const response = await fetch(`${API_BASE}${path}`);
  if (!response.ok) {
    let message = `Could not load analytics data (${response.status}).`;
    try { message = (await response.json())?.error?.message || message; } catch { /* Use the status message. */ }
    throw new Error(message);
  }
  return response.json();
}

export default function DistrictAnalytics() {
  const [params] = useSearchParams();
  const sectorKey = params.get('sector') || '';
  const districtSlug = params.get('district') || '';
  const districtYear = params.get('year') || '';
  const navigate = useNavigate();
  const sector = dashboardSectors.find((item) => item.key === sectorKey);
  const [statistics, setStatistics] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [selectedYear, setSelectedYear] = useState('');
  const [tablePage, setTablePage] = useState(0);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableError, setTableError] = useState('');
  const [districtDetail, setDistrictDetail] = useState(null);
  const [visualizations, setVisualizations] = useState(null);
  const [visualizationError, setVisualizationError] = useState('');
  const [selectedChart, setSelectedChart] = useState(0);
  const [districts, setDistricts] = useState([]);
  const [districtQuery, setDistrictQuery] = useState('');
  const [loading, setLoading] = useState(Boolean(sectorKey || districtSlug));
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getJson('/districts/').then((result) => { if (active) setDistricts(result.results || []); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!sectorKey && !districtSlug) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    setCatalog(null);
    setStatistics(null);
    setDistrictDetail(null);
    const requests = [];
    if (sector && !districtSlug) requests.push(getJson('/sectors/'));
    if (sector && districtSlug) requests.push(getJson(`/statistics/?sector=${encodeURIComponent(sector.key)}`));
    if (districtSlug) {
      const query = new URLSearchParams();
      if (sector) query.set('sector', sector.key);
      if (districtYear) query.set('year', districtYear);
      query.set('limit', '100');
      query.set('offset', String(tablePage * 100));
      requests.push(getJson(`/districts/${encodeURIComponent(districtSlug)}/statistics/${query.size ? `?${query}` : ''}`));
    }
    Promise.all(requests).then((results) => {
      if (!active) return;
      let index = 0;
      if (sector && !districtSlug) {
        const nextCatalog = results[index++];
        setCatalog(nextCatalog);
        const years = nextCatalog?.results?.find((item) => item.key === sector.key)?.available_years || [];
        setSelectedYear(years.slice().sort((a, b) => b.localeCompare(a))[0] || '');
        setTablePage(0);
      } else setCatalog(null);
      if (sector && districtSlug) setStatistics(results[index++]);
      if (districtSlug) setDistrictDetail(results[index]);
    }).catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [sectorKey, districtSlug, districtYear, tablePage]);

  useEffect(() => {
    if (!districtSlug) { setVisualizations(null); return undefined; }
    let active = true;
    setVisualizations(null);
    setVisualizationError('');
    const query = new URLSearchParams();
    if (districtYear) query.set('year', districtYear);
    getJson(`/districts/${encodeURIComponent(districtSlug)}/visualizations/${query.size ? `?${query}` : ''}`)
      .then((result) => { if (active) setVisualizations(result); })
      .catch((err) => { if (active) setVisualizationError(err.message); });
    return () => { active = false; };
  }, [districtSlug, districtYear]);

  const catalogYears = catalog?.results?.find((item) => item.key === sectorKey)?.available_years || [];
useEffect(() => {
  if (
    !sector ||
    districtSlug ||
    (catalogYears.length > 0 &&
      (!selectedYear || !catalogYears.includes(selectedYear)))
  ) return undefined;
    let active = true;
    setTableLoading(true);
    setStatistics(null);
    setTableError('');
const query = new URLSearchParams({
  sector: sector.key,
  include_records: 'true',
  limit: '100',
  offset: String(tablePage * 100),
});

if (selectedYear) {
  query.set('year', selectedYear);
}
    getJson(`/statistics/?${query}`).then((result) => { if (active) setStatistics(result); })
      .catch((err) => { if (active) setTableError(err.message); })
      .finally(() => { if (active) setTableLoading(false); });
    return () => { active = false; };
  }, [sectorKey, districtSlug, selectedYear, tablePage, catalog]);

  const district = districtDetail?.district;
  const districtRecords = districtDetail?.records || [];
  const districtCoverage = districts.find((item) => item.slug === districtSlug)?.coverage || districtDetail?.coverage || [];
  const districtYears = useMemo(() => [...new Set(districtCoverage.flatMap((entry) => entry.years || []))].sort((a, b) => b.localeCompare(a)), [districtCoverage]);
  const activeAnalytics = sector ? visualizations?.sectors?.[sector.sourceKey] : null;
  const activeKpis = Array.isArray(activeAnalytics?.kpis) ? activeAnalytics.kpis : [];
  const chartOptions = Array.isArray(activeAnalytics?.charts) ? activeAnalytics.charts : [];
  const chart = chartOptions[Math.min(selectedChart, Math.max(chartOptions.length - 1, 0))];
  const chartSeries = Array.isArray(chart?.series) ? chart.series.filter((series) => series?.key) : [];
  const chartData = Array.isArray(chart?.data) ? chart.data.filter((row) => row && typeof row === 'object') : [];
  const chartRenderable = chartData.length > 0 && chartSeries.length > 0;
  useEffect(() => {
    const name = district?.name || districts.find((item) => item.slug === districtSlug)?.name;
    if (name) setDistrictQuery(name);
  }, [district?.name, districtSlug, districts]);
  const chooseDistrict = (value) => {
    setDistrictQuery(value);
    const match = districts.find((item) => item.slug === value || item.name.toLocaleLowerCase() === value.trim().toLocaleLowerCase());
    if (match) navigate(`/districts?district=${encodeURIComponent(match.slug)}`);
  };

  if (!sectorKey && !districtSlug) return <section className="welcome">
    <p className="eyebrow">Telangana · District data</p><h2>District analytics</h2>
    <p className="intro">Select a district to review its available sector coverage, reporting periods and source records.</p>
    <label className="district-select-label">Search districts
      <input list="district-options" value={districtQuery} onChange={(event) => chooseDistrict(event.target.value)} placeholder="Type a district name…" />
      <datalist id="district-options">{districts.map((item) => <option key={item.slug} value={item.name} />)}</datalist>
    </label>
    <div className="sector-explorer-links">{dashboardSectors.map((item) => <Link key={item.key} to={`/districts?sector=${item.key}`} style={{ '--sector-color': item.color }}><span>{item.icon}</span>{item.label}<b>↗</b></Link>)}</div>
  </section>;

  if ((sectorKey && !sector) || (districtSlug && !/^[a-z0-9-]+$/i.test(districtSlug))) return <section className="welcome" role="alert">
    <p className="eyebrow">Telangana · Data explorer</p><h2>Selection unavailable</h2><p className="intro">This sector or district could not be found.</p><Link to="/districts">Open all district analytics</Link>
  </section>;

  const updateFilters = (updates) => {
    const next = new URLSearchParams(params);
    Object.entries(updates).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    setTablePage(0);
    navigate(`/districts?${next.toString()}`);
  };
  return <section className="sector-dashboard-page">
    <div className="sector-dashboard-top"><div><p className="eyebrow">Telangana · District Analytics</p><h2>{district?.name || districts.find((item) => item.slug === districtSlug)?.name || sector?.label || districtSlug || 'District Analytics'}</h2>
      <p>{districtSlug ? `District source coverage for ${district?.name || districts.find((item) => item.slug === districtSlug)?.name || districtSlug}${sector ? ` · ${sector.label}` : ''}. Missing sector records are shown as unavailable.` : sector ? `State source and mapped district coverage for ${sector.label}.` : 'Select a district to view its source coverage.'}</p></div>
      <Link to="/" className="text-link">← Telangana 360°</Link></div>
    <div className="sector-table-toolbar">
      <label className="district-select-label">Search districts
        <input list="district-options" value={districtQuery || district?.name || districtSlug} onChange={(event) => chooseDistrict(event.target.value)} aria-label="Search districts" placeholder="Type a district name…" />
        <datalist id="district-options">{districts.map((item) => <option key={item.slug} value={item.name} />)}</datalist>
      </label>
      <label>Sector
        <select value={sectorKey} onChange={(event) => updateFilters({ sector: event.target.value })} aria-label="Select sector">
          <option value="">All sectors</option>{dashboardSectors.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>
      <label>Reporting period
        <select value={districtYear} onChange={(event) => updateFilters({ year: event.target.value })} aria-label="Select reporting period">
          <option value="">All available</option>{districtYears.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      {(sectorKey || districtYear) && <button type="button" onClick={() => updateFilters({ sector: '', year: '' })}>Clear filters</button>}
    </div>
    <nav className="sector-explorer-links" aria-label="District sectors">{dashboardSectors.map((item) => <Link key={item.key} to={`/districts?district=${encodeURIComponent(districtSlug)}&sector=${encodeURIComponent(item.key)}${districtYear ? `&year=${encodeURIComponent(districtYear)}` : ''}`} style={{ '--sector-color': item.color }}><span>{item.icon}</span>{item.label}<b>↗</b></Link>)}</nav>
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {loading ? <div className="dashboard-empty" role="status">Loading district source data…</div> : districtSlug ? <>
      <div className="sector-dashboard-stats">
        <article><span>Matched district records</span><strong>{fmt(districtDetail?.pagination?.total_records)}</strong></article>
        <article><span>District-level sectors</span><strong>{visualizations?.overview?.available_sectors ?? new Set(districtCoverage.map((item) => item.sector)).size} / {visualizations?.overview?.total_sectors || 9}</strong>
          {visualizations?.overview?.state_only_sectors > 0 && <small>{visualizations.overview.state_only_sectors} additional sector available at state level only</small>}</article>
        <article><span>District</span><strong>{district?.name || districtSlug}</strong></article>
      </div>
      {visualizationError && <div className="dashboard-error" role="alert">District visualizations unavailable: {visualizationError}</div>}
      {!visualizations && !visualizationError ? <div className="dashboard-empty" role="status">Loading district indicators…</div> : visualizations && <>
        <div className="sector-dashboard-stats district-indicator-cards">
          {(sector ? activeKpis.slice(0, 8) : dashboardSectors.flatMap((item) => {
            const kpis = visualizations.sectors?.[item.sourceKey]?.kpis;
            const first = Array.isArray(kpis) ? kpis[0] : null;
            return first ? [{ ...first, label: `${item.label} · ${first.label}` }] : [];
          })).map((metric, index) => <article key={`${sectorKey || 'overview'}-${metric.key || metric.label || 'indicator'}-${index}`}><span>{metric.label || 'Source indicator'}</span><strong>{fmt(metric.value)}{metric.unit === '%' ? '%' : ''}</strong><small>{metric.unit && metric.unit !== '%' ? metric.unit : ''}{metric.period ? ` · ${metric.period}` : ''}</small>{metric.note && <small>{metric.note}</small>}</article>)}
          {!sector && !Object.values(visualizations.sectors || {}).some((item) => Array.isArray(item.kpis) && item.kpis.length) && <div className="dashboard-empty">No comparable indicators are available for this district.</div>}
        </div>
        {sector && <article className="three-column-panel district-chart-panel">
          <div className="section-heading"><div><span className="section-eyebrow">{activeAnalytics?.status === 'state_level_only' ? 'State-level only' : activeAnalytics?.status === 'unavailable' ? 'Data unavailable' : activeAnalytics?.status === 'partial' ? 'Partial district data' : 'District source data'}</span><h2>{sector.label} analytics</h2></div>
            {chartOptions.length > 1 && <label>Indicator
              <select value={selectedChart} onChange={(event) => setSelectedChart(Number(event.target.value))}>{chartOptions.map((item, index) => <option key={`${item?.title || item?.metric || 'indicator'}-${index}`} value={index}>{item?.title || item?.metric || `Indicator ${index + 1}`}</option>)}</select>
            </label>}
          </div>
          {chartRenderable ? <><h3>{chart.title || 'Source indicator'}</h3><p className="viz-source-note">{chart.period || 'Reporting period not stated'} · {chart.unit || 'Unit not stated'}</p>
            <div className="district-chart-wrap"><ResponsiveContainer width="100%" height={310}>
              {chartRenderable && chart.type === 'line' ? <LineChart data={chartData} margin={{ top: 10, right: 18, bottom: 28, left: 4 }}>
                <CartesianGrid stroke="#dfe6dd" vertical={false} /><XAxis dataKey="label" tick={{ fill: '#66766f', fontSize: 9 }} angle={chartData.length > 10 ? -35 : 0} textAnchor={chartData.length > 10 ? 'end' : 'middle'} height={chartData.length > 10 ? 60 : 34} /><YAxis tick={{ fill: '#66766f', fontSize: 9 }} /><Tooltip formatter={(value, name) => [`${fmt(value)} ${chart.unit || 'unit not stated'}`, name]} /><Legend />
                {chartSeries.map((series, index) => <Line key={`${series.key}-${index}`} type="monotone" dataKey={series.key} name={series.label || series.key} stroke={chartPalette[index % chartPalette.length]} strokeWidth={2} dot={false} connectNulls={false} />)}
              </LineChart> : <BarChart data={chartData} margin={{ top: 10, right: 18, bottom: 28, left: 4 }}>
                <CartesianGrid stroke="#dfe6dd" vertical={false} /><XAxis dataKey="label" tick={{ fill: '#66766f', fontSize: 9 }} angle={chartData.length > 8 ? -35 : 0} textAnchor={chartData.length > 8 ? 'end' : 'middle'} height={chartData.length > 8 ? 60 : 34} /><YAxis tick={{ fill: '#66766f', fontSize: 9 }} /><Tooltip formatter={(value, name) => [`${fmt(value)} ${chart.unit || 'unit not stated'}`, name]} /><Legend />
                {chartSeries.map((series, index) => <Bar key={`${series.key}-${index}`} dataKey={series.key} name={series.label || series.key} fill={chartPalette[index % chartPalette.length]} />)}
              </BarChart>}
            </ResponsiveContainer></div>{chart.note && <p className="viz-source-note">{chart.note}</p>}
          </> : <div className="dashboard-empty">{activeAnalytics?.status === 'state_level_only' ? activeAnalytics.message : activeAnalytics?.message || (activeAnalytics?.status === 'unavailable' ? `No ${sector.label.toLowerCase()} indicators are mapped for this district and reporting period.` : 'The source records do not contain enough comparable values to chart this sector.')}</div>}
        </article>}
      </>}
      <h3>Sector coverage and sources</h3>
      <div className="sector-record-list">{dashboardSectors.map((item) => {
        const sources = districtCoverage.filter((entry) => entry.sector === item.sourceKey);
        const sectorAnalytics = visualizations?.sectors?.[item.sourceKey];
        const years = [...new Set(sources.flatMap((entry) => entry.years || []))].sort((a, b) => b.localeCompare(a));
        return <article key={item.key}>
          <span>{item.label}</span>
          {sectorAnalytics?.status === 'state_level_only' ? <><strong>State-level data only</strong><small>{sectorAnalytics.message}</small>{sectorAnalytics.sources?.map((source) => <small key={`${item.key}-${source}`}>Source: {source.split('/').at(-1)}</small>)}</>
            : sources.length ? <><strong>{sources.reduce((sum, entry) => sum + (Number(entry.record_count) || 0), 0).toLocaleString('en-IN')} source records</strong>
            <small>Reporting years: {years.length ? years.join(', ') : 'Not stated'}</small>
            {sources.map((entry) => <small key={`${entry.source_file}-${entry.sector}`}>{entry.source_file.split('/').at(-1)} · {entry.period || (entry.years || []).join(', ') || 'Period not stated'}</small>)}
            <Link to={`/districts?district=${encodeURIComponent(districtSlug)}&sector=${encodeURIComponent(item.key)}${districtYear ? `&year=${encodeURIComponent(districtYear)}` : ''}`}>View {item.label} records ↗</Link></>
            : <><strong>Data unavailable</strong><small>No mapped {item.label.toLowerCase()} source records are available for this district.</small></>}
        </article>;
      })}</div>
      {districtRecords.length ? <><h3>Source records · {sector?.label || 'All sectors'}</h3>
        <SectorDataTable records={districtRecords} sectorKey={sectorKey} selectedYear={districtYear} />
        <div className="sector-table-pagination"><span>Showing {(districtDetail.pagination.offset || 0) + 1}–{Math.min((districtDetail.pagination.offset || 0) + districtDetail.pagination.limit, districtDetail.pagination.total_records)} of {fmt(districtDetail.pagination.total_records)}</span>
          <button type="button" disabled={tablePage === 0 || loading} onClick={() => setTablePage((page) => Math.max(0, page - 1))}>Previous</button>
          <button type="button" disabled={loading || (districtDetail.pagination.offset || 0) + districtDetail.pagination.limit >= districtDetail.pagination.total_records} onClick={() => setTablePage((page) => page + 1)}>Next</button>
        </div>
      </> : <div className="dashboard-empty">{districtDetail?.missing_data || `No source records are available for ${district?.name || districtSlug}; unavailable values are not treated as zero.`}</div>}
    </> : <>
      {tableError && <div className="dashboard-error" role="alert">{tableError}</div>}
      <div className="sector-table-toolbar">
      {catalogYears.length > 0 && (
    <label htmlFor="sector-data-year">
      Reporting year
      <select
        id="sector-data-year"
        value={selectedYear}
        onChange={(event) => {
          setSelectedYear(event.target.value);
          setTablePage(0);
        }}
      >
        {catalogYears.map((value) => (
          <option key={value} value={value}>{value}</option>
        ))}
      </select>
    </label>
  )}

  {statistics?.pagination && (
    <span>{fmt(statistics.pagination.total_records)} records</span>
  )}
</div>
      {!catalog && loading ? <div className="dashboard-empty" role="status">Loading available reporting years…</div>
        : !catalog && error ? <div className="dashboard-empty">Available reporting years could not be loaded. Please retry.</div>
          : !catalog ? <div className="dashboard-empty" role="status">Loading available reporting years…</div>
          : tableLoading && !statistics?.records ? <div className="dashboard-empty" role="status">Loading {sector.label} records for {selectedYear}…</div>
            : statistics?.records?.length ? <>
              <SectorDataTable
  records={statistics.records}
  sectorKey={sectorKey}
  selectedYear={selectedYear}
/>
              <div className="sector-table-pagination"><span>Showing {statistics.pagination.offset + 1}–{Math.min(statistics.pagination.offset + statistics.pagination.limit, statistics.pagination.total_records)} of {fmt(statistics.pagination.total_records)}</span>
                <button type="button" disabled={tablePage === 0 || tableLoading} onClick={() => setTablePage((page) => Math.max(0, page - 1))}>Previous</button>
                <button type="button" disabled={tableLoading || statistics.pagination.offset + statistics.pagination.limit >= statistics.pagination.total_records} onClick={() => setTablePage((page) => page + 1)}>Next</button>
              </div>
            </> : <div className="dashboard-empty">No {sector.label} records are available for {selectedYear}.</div>}
    </>}
  </section>;
}

function displayCell(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function columnLabel(value) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function SectorDataTable({ records, sectorKey, selectedYear }) {
  const fields = [...new Set(records.flatMap((record) => [
    ...Object.keys(record.raw_values || {}),
    ...Object.keys(record.values || {}),
  ]))];

  const isEducation = sectorKey === 'education';
  const normalizedYear = selectedYear.replace(/[–—]/g, '-');

  // Remove duplicate District field from Education tables.
  // Also remove the four unwanted fields for Education 2021-22.
  const visibleFields = fields.filter((key) => {
    const normalizedKey = key.toLowerCase().replace(/[\s_-]/g, '');

    if (['district', 'districts', 'sourcedistrictname'].includes(normalizedKey)) {
      return false;
    }

    if (
      isEducation &&
      normalizedYear === '2021-22' &&
      ['districts', 'countnote', 'dropoutdatayear', 'dropoutdatasource'].includes(normalizedKey)
    ) {
      return false;
    }

    return true;
  });

  const columns = [
    {
      key: 'district',
      label: 'District',
      read: (record) => record.district || record.source_district_name || record.values?.District || record.values?.Districts,
    },
    {
      key: 'period',
      label: 'Reporting Period',
      read: (record) => record.period,
    },
    { key: 'source_file', label: 'Source', read: (record) => record.source_file?.split('/').at(-1) },
    ...visibleFields.map((key) => ({
      key,
      label: columnLabel(key),
      read: (record) => record.values?.[key] ?? record.raw_values?.[key],
    })),
  ];

  return (
    <div className={`sector-data-table-scroll ${isEducation ? 'education-table-scroll' : ''}`}>
      <table className={`sector-data-table ${isEducation ? 'education-data-table' : ''}`}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {records.map((record, index) => (
            <tr key={`${record.source_file}-${record.source_sheet}-${record.source_row}-${index}`}>
              {columns.map((column) => (
                <td key={column.key}>{displayCell(column.read(record))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

