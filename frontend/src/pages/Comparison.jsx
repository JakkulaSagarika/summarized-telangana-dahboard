import { useEffect, useMemo, useState } from 'react';
import {
  PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip,
} from 'recharts';
import { comparisonRows, comparableSectors, metricOptions } from '../data/districtComparisons.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const numberFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

async function fetchJson(path) {
  const response = await fetch(`${API_BASE}${path}`);
  if (!response.ok) throw new Error(`Could not load comparison data (${response.status}).`);
  return response.json();
}

function districtColor(district, districts) {
  const index = Math.max(0, districts.findIndex((item) => item.slug === district.slug));
  const hue = Math.round((index * 137.508) % 360);
  const saturation = 57 + (index % 3) * 5;
  const lightness = 37 + (index % 2) * 5;
  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}

function normalizeSector(sector, option, rows, selectedDistricts) {
  const values = rows.filter((row) => row.value !== null && Number.isFinite(row.value));
  const basis = new Set(values.map((row) => JSON.stringify([row.unit, row.period, row.source])));
  if (!option || values.length < 2 || basis.size !== 1) {
    return { sector, option, rows, normalized: null, reason: !option ? 'No district-level indicator is available.' : basis.size > 1 ? 'Selected districts do not share the same source, unit, and reporting period.' : values.length < 2 ? 'Fewer than two selected districts have values for this indicator.' : '' };
  }
  const min = Math.min(...values.map((row) => row.value));
  const max = Math.max(...values.map((row) => row.value));
  if (min === max) {
    return { sector, option, rows, normalized: null, reason: 'Selected districts have the same value, so there is no comparison range to normalize.' };
  }
  const range = max - min;
  const normalized = rows.map((row) => ({
    ...row,
    normalized: row.value === null ? null : Math.round(((row.value - min) / range) * 1000) / 10,
  }));
  return { sector, option, rows: normalized, normalized, reason: '' };
}

function RadarDetailsTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const axis = payload[0]?.payload;
  if (!axis) return null;
  const detail = axis.details || [];
  return <div className="comparison-radar-tooltip">
    <strong>{axis.axis}</strong>
    {detail.map((item) => <div key={item.slug} className="comparison-radar-tooltip-row">
      <span><i style={{ background: item.color }} />{item.district}</span>
      {item.value === null ? <small>Unavailable</small> : <small>{numberFormat.format(item.value)} {item.unit} · score {percentFormat.format(item.normalized)}/100</small>}
      <small>{item.period || 'Reporting period not stated'} · {item.source || 'Source unavailable'}</small>
    </div>)}
  </div>;
}

export default function Comparison() {
  const [districts, setDistricts] = useState([]);
  const [visualizations, setVisualizations] = useState(null);
  const [selectedSlugs, setSelectedSlugs] = useState([]);
  const [selectedSectors, setSelectedSectors] = useState(['agriculture', 'education', 'health', 'literacy']);
  const [metrics, setMetrics] = useState({});
  const [periods, setPeriods] = useState({});
  const [districtToAdd, setDistrictToAdd] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchJson('/districts/'),
      fetchJson('/statistics/?include_visualizations=true&visualizations_only=true'),
    ]).then(([districtResult, visualResult]) => {
      if (!active) return;
      const items = districtResult.results || [];
      const data = visualResult.visualizations || {};
      setDistricts(items);
      setVisualizations(data);
      setSelectedSlugs(['hyderabad', 'adilabad'].filter((slug) => items.some((item) => item.slug === slug)));
      setPeriods(Object.fromEntries(['agriculture', 'rainfall'].map((key) => [key, data.agriculture_climate?.periods?.at(-1)?.period || ''])));
      setMetrics(Object.fromEntries(['agriculture', 'education', 'health', 'literacy'].map((key) => [key, metricOptions(key, data)[0]?.key || ''])));
    }).catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedDistricts = useMemo(() => districts.filter((item) => selectedSlugs.includes(item.slug)), [districts, selectedSlugs]);
  const selectedSectorDetails = useMemo(() => selectedSectors.map((key) => {
    const sector = comparableSectors.find((item) => item.key === key);
    const options = metricOptions(key, visualizations);
    const option = options.find((item) => item.key === metrics[key]) || options[0] || null;
    const selectedPeriod = periods[key] || visualizations?.agriculture_climate?.periods?.at(-1)?.period;
    const rows = option ? comparisonRows({ sector: key, metric: option.key, period: selectedPeriod, visualizations, districts: selectedDistricts }) : selectedDistricts.map((district) => ({ district: district.name, slug: district.slug, value: null, unit: 'Unavailable', period: visualizations?.construction_worker_period || 'State-level reporting period not stated', source: visualizations?.construction_worker_source?.split('/').at(-1) || 'State-level source only' }));
    return normalizeSector(sector, option, rows, selectedDistricts);
  }), [selectedSectors, metrics, periods, visualizations, selectedDistricts]);

  const chartSectors = selectedSectorDetails.filter((item) => item.normalized);
  const radarData = useMemo(() => chartSectors.map((sector) => {
    const row = { axis: sector.sector.label };
    selectedDistricts.forEach((district) => {
      const districtRow = sector.normalized.find((item) => item.slug === district.slug);
      row[district.slug] = districtRow?.normalized ?? null;
    });
    row.details = selectedDistricts.map((district) => {
      const districtRow = sector.normalized.find((item) => item.slug === district.slug);
      return { slug: district.slug, district: district.name, value: districtRow?.value ?? null, normalized: districtRow?.normalized ?? null, unit: districtRow?.unit, period: districtRow?.period, source: districtRow?.source, color: districtColor(district, districts) };
    });
    return row;
  }), [chartSectors, selectedDistricts, districts]);

  const tableRows = selectedSectorDetails.flatMap((sector) => sector.rows.map((row) => ({
    ...row,
    sector: sector.sector?.label || 'Selected sector',
    indicator: sector.option?.label || 'District-level indicator unavailable',
    normalized: sector.normalized?.find((item) => item.slug === row.slug)?.normalized ?? null,
    status: row.value === null ? (sector.sector?.key === 'construction_workers_welfare' ? 'State-level only' : 'Unavailable') : sector.normalized ? 'Comparable' : 'Available · not normalized',
    reason: sector.reason,
  })));

  const toggleSector = (key) => {
    setSelectedSectors((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
    const option = metricOptions(key, visualizations)[0];
    if (option && !metrics[key]) setMetrics((current) => ({ ...current, [key]: option.key }));
    if (['agriculture', 'rainfall'].includes(key) && !periods[key]) setPeriods((current) => ({ ...current, [key]: visualizations?.agriculture_climate?.periods?.at(-1)?.period || '' }));
  };
  const addDistrict = () => {
    if (districtToAdd && !selectedSlugs.includes(districtToAdd)) setSelectedSlugs((current) => [...current, districtToAdd]);
    setDistrictToAdd('');
  };

  return <section className="sector-dashboard-page">
    <div className="sector-dashboard-top"><div><p className="eyebrow">Telangana · District data</p><h2>District comparison</h2>
      <p>Compare selected districts across source-compatible sector indicators. Missing values stay unavailable.</p></div></div>
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    <div className="sector-table-toolbar comparison-filters comparison-multi-filters">
      <fieldset className="comparison-selection-group"><legend>Districts <small>Select two or more · all 33 available</small></legend>
        <div className="comparison-district-picker"><select value={districtToAdd} onChange={(event) => setDistrictToAdd(event.target.value)} aria-label="Choose a district to add"><option value="">Choose district…</option>{districts.filter((item) => !selectedSlugs.includes(item.slug)).map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select>
          <button type="button" onClick={addDistrict} disabled={!districtToAdd}>Add district</button><button type="button" onClick={() => setSelectedSlugs(districts.map((item) => item.slug))} disabled={selectedSlugs.length === districts.length}>Select all</button><button type="button" onClick={() => setSelectedSlugs([])} disabled={!selectedSlugs.length}>Clear all</button></div>
        <div className="comparison-selected-districts" aria-label="Selected districts">{selectedDistricts.map((item) => <span key={item.slug}><i style={{ background: districtColor(item, districts) }} />{item.name}<button type="button" aria-label={`Remove ${item.name}`} onClick={() => setSelectedSlugs((current) => current.filter((slug) => slug !== item.slug))}>×</button></span>)}{!selectedDistricts.length && <small>No districts selected</small>}</div>
      </fieldset>
      <fieldset className="comparison-selection-group"><legend>Sectors <small>Select any combination</small></legend>
        <div className="comparison-sector-toggles">{comparableSectors.map((item) => <label key={item.key} className={selectedSectors.includes(item.key) ? 'is-selected' : ''}><input type="checkbox" checked={selectedSectors.includes(item.key)} onChange={() => toggleSector(item.key)} />{item.label}</label>)}</div>
      </fieldset>
    </div>
    <div className="comparison-indicator-controls">{selectedSectorDetails.map((item) => {
      const key = item.sector?.key;
      const options = metricOptions(key, visualizations);
      return <div className="comparison-indicator-control" key={key}><strong>{item.sector?.label}</strong>
        {options.length ? <label>Indicator<select value={item.option?.key || ''} onChange={(event) => setMetrics((current) => ({ ...current, [key]: event.target.value }))}>{options.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label> : <small>{key === 'construction_workers_welfare' ? 'District-wise comparison unavailable: source data is state-level only.' : 'No comparable district indicator is available.'}</small>}
        {['agriculture', 'rainfall'].includes(key) && <label>Reporting period<select value={periods[key] || ''} onChange={(event) => setPeriods((current) => ({ ...current, [key]: event.target.value }))}>{(visualizations?.agriculture_climate?.periods || []).map((period) => <option key={period.period} value={period.period}>{period.period}</option>)}</select></label>}
        {item.reason && <small>{item.reason}</small>}
      </div>;
    })}</div>

    {loading ? <div className="dashboard-empty" role="status">Loading comparable district sources…</div>
      : selectedDistricts.length < 2 ? <div className="dashboard-empty">Select at least two districts to compare.</div>
        : !selectedSectors.length ? <div className="dashboard-empty">Select one or more sectors to build the comparison.</div> : <>
          <article className="three-column-panel comparison-chart-panel">
            <div className="section-heading"><div><span className="section-eyebrow">District development fingerprint</span><h2>Relative comparison across selected indicators</h2></div></div>
            <p className="viz-source-note">Normalization: selected-district min–max scaling within each indicator, source, unit, and reporting period. 0 is the lowest selected value; 100 is the highest. These are relative comparison values, not development scores. Missing values are not plotted. Indicators with no range or an incompatible basis are excluded from the radar and listed below.</p>
            {radarData.length ? <><div className="comparison-radar-legend">{selectedDistricts.map((district) => <span key={district.slug}><i style={{ background: districtColor(district, districts) }} />{district.name}</span>)}</div>
              <div className="comparison-radar-wrap"><ResponsiveContainer width="100%" height="100%"><RadarChart data={radarData} outerRadius="72%">
                <PolarGrid stroke="#dfe6dd" />
                <PolarAngleAxis dataKey="axis" tick={{ fill: '#34534b', fontSize: 11 }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tickCount={6} tick={{ fill: '#66766f', fontSize: 9 }} />
                <Tooltip content={<RadarDetailsTooltip />} />
                {selectedDistricts.map((district) => <Radar key={district.slug} name={district.name} dataKey={district.slug} stroke={districtColor(district, districts)} fill={districtColor(district, districts)} fillOpacity={0.11} strokeWidth={2} connectNulls={false} />)}
              </RadarChart></ResponsiveContainer></div></> : <div className="dashboard-empty">No selected indicators have enough compatible district data and variation for radar normalization. Availability and actual values are shown in the table.</div>}
          </article>
          <div className="sector-data-table-scroll"><table className="sector-data-table comparison-detail-table">
            <thead><tr><th>Sector</th><th>Indicator</th><th>District</th><th>Actual value</th><th>Unit</th><th>Reporting period</th><th>Source</th><th>Normalized value</th><th>Availability</th></tr></thead>
            <tbody>{tableRows.map((row) => <tr key={`${row.sector}-${row.indicator}-${row.slug}`}><td>{row.sector}</td><td>{row.indicator}</td><td>{row.district}</td><td>{row.value === null ? 'Unavailable' : numberFormat.format(row.value)}</td><td>{row.unit || 'Not stated'}</td><td>{row.period || 'Not stated'}</td><td>{row.source || 'Source unavailable'}</td><td>{row.normalized === null ? 'Not normalized' : `${percentFormat.format(row.normalized)} / 100`}</td><td>{row.status}{row.reason && row.status !== 'Comparable' ? ` · ${row.reason}` : ''}</td></tr>)}</tbody>
          </table></div>
          <p className="viz-source-note">Health and EV values are source-coverage counts, not outcome or operating-infrastructure measures. Construction Workers Welfare has only statewide data, so it is never plotted or repeated across districts.</p>
        </>}
  </section>;
}
