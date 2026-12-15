import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { comparisonRows, comparableSectors, metricOptions } from '../data/districtComparisons.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const format = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const colors = ['#287c70', '#6686a7', '#9b79ad', '#d47d62', '#82a36e', '#e8b65b'];

async function fetchJson(path) {
  const response = await fetch(`${API_BASE}${path}`);
  if (!response.ok) throw new Error(`Could not load ranking data (${response.status}).`);
  return response.json();
}

export default function Rankings() {
  const [districts, setDistricts] = useState([]);
  const [visualizations, setVisualizations] = useState(null);
  const [sector, setSector] = useState('literacy');
  const [metric, setMetric] = useState('male');
  const [period, setPeriod] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchJson('/districts/'),
      fetchJson('/statistics/?include_visualizations=true&visualizations_only=true'),
    ]).then(([districtResult, visualResult]) => {
      if (!active) return;
      setDistricts(districtResult.results || []);
      setVisualizations(visualResult.visualizations || {});
    }).catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const rankingSectors = comparableSectors;
  const availableMetrics = metricOptions(sector, visualizations);
  const periods = visualizations?.agriculture_climate?.periods || [];
  const selectedPeriod = periods.find((item) => item.period === period) || periods.at(-1);
  const rows = useMemo(() => comparisonRows({ sector, metric, period: selectedPeriod?.period, visualizations, districts })
    .filter((row) => row.value !== null)
    .sort((a, b) => b.value - a.value || a.district.localeCompare(b.district)),
  [sector, metric, selectedPeriod?.period, visualizations, districts]);

  const changeSector = (value) => {
    setSector(value);
    setMetric(metricOptions(value, visualizations)[0]?.key || '');
    if (['agriculture', 'rainfall'].includes(value)) setPeriod(periods.at(-1)?.period || '');
  };
  const metricLabel = availableMetrics.find((item) => item.key === metric)?.label || 'Indicator';
  const unit = rows[0]?.unit || 'Not stated';
  const caveat = sector === 'literacy'
    ? 'Higher literacy rate is generally favorable. The source does not state a reporting year, so this is a source snapshot, not a trend.'
    : sector === 'birth_death'
      ? 'Absolute source counts are shown; no population adjustment or outcome interpretation is made.'
    : sector === 'health' || sector === 'ev_stations'
      ? 'This ranks mapped source-record coverage only. It is not a measure of health outcomes or operating infrastructure.'
    : sector === 'agriculture'
        ? 'These are absolute source-reported values; they are not normalized for district area or cultivated land.'
    : sector === 'rainfall'
      ? 'Values use the same source method and period, but rainfall units are unspecified and the ranking is not a desirability score.'
        : 'This ranks mapped source-record coverage only. It is not a measure of health outcomes or operating infrastructure.';

  return <section className="sector-dashboard-page">
    <div className="sector-dashboard-top"><div><p className="eyebrow">Telangana · District data</p><h2>District rankings</h2>
      <p>Rankings use only indicators with a shared source definition and reporting basis. Missing values are excluded.</p></div></div>
    <p className="viz-source-note">All nine sectors are selectable. A ranking is produced only where the imported source supports a shared district measure and period; state-only or incompatible sectors return an explicit unavailable message.</p>
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    <div className="sector-table-toolbar ranking-filters">
      <label>Sector
        <select value={sector} onChange={(event) => changeSector(event.target.value)}>
          {rankingSectors.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>
      {availableMetrics.length > 0 && <label>Indicator
        <select value={metric} onChange={(event) => setMetric(event.target.value)}>{availableMetrics.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select>
      </label>}
      {['agriculture', 'rainfall'].includes(sector) && <label>Reporting period
        <select value={selectedPeriod?.period || ''} onChange={(event) => setPeriod(event.target.value)}>{periods.map((item) => <option key={item.period} value={item.period}>{item.period}</option>)}</select>
      </label>}
    </div>
    {loading ? <div className="dashboard-empty" role="status">Loading comparable district values…</div>
      : !rows.length ? <div className="dashboard-empty">{sector === 'construction_workers_welfare'
        ? 'Ranking unavailable — Construction Workers Welfare records are statewide and have no verified district mapping.'
        : ['education', 'crop_analytics'].includes(sector)
          ? 'Ranking unavailable — comparable district-level data is not available for this sector.'
          : 'No districts have compatible values for this indicator and period.'}</div> : <>
        <article className="three-column-panel ranking-chart-panel">
          <div className="section-heading"><div><span className="section-eyebrow">{metricLabel}</span><h2>{rows[0].period || 'Reporting period not stated'}</h2></div></div>
          <p className="viz-source-note">Unit: {unit} · Source: {rows[0].source}</p>
          <div className="district-chart-wrap"><ResponsiveContainer width="100%" height={Math.max(330, Math.min(rows.length * 31, 760))}>
            <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 28, bottom: 20, left: 14 }}>
              <CartesianGrid stroke="#dfe6dd" horizontal={false} />
              <XAxis type="number" tick={{ fill: '#66766f', fontSize: 9 }} />
              <YAxis type="category" dataKey="district" width={142} tick={{ fill: '#66766f', fontSize: 9 }} />
              <Tooltip formatter={(value) => [`${format.format(value)} ${unit}`, metricLabel]} />
              <Bar dataKey="value" name={metricLabel} radius={[0, 4, 4, 0]}>
                {rows.map((row, index) => <Cell key={row.slug} fill={colors[index % colors.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer></div>
          <p className="viz-source-note">{caveat}</p>
        </article>
        <div className="sector-data-table-scroll"><table className="sector-data-table">
          <thead><tr><th>Rank</th><th>District</th><th>Value</th><th>Unit</th><th>Period</th><th>Source</th></tr></thead>
          <tbody>{rows.map((row, index) => <tr key={row.slug}><td>{index + 1}</td><td>{row.district}</td><td>{format.format(row.value)}</td><td>{row.unit}</td><td>{row.period}</td><td>{row.source}</td></tr>)}</tbody>
        </table></div>
      </>}
  </section>;
}
