import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Scatter, ScatterChart,
  Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts';
import { fetchSectorConnectionsInputs } from '../services/sectorConnections.js';

const COLORS = { teal: '#287c70', gold: '#e8b65b', blue: '#6686a7', grid: '#e3e9e2', text: '#728179' };
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const fmt = (value) => Number.isFinite(Number(value)) ? number.format(Number(value)) : 'Unavailable';

function numericValue(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(String(value).replace(/,/g, '').replace(/%$/, '').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function comparisonNumber(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  const normalized = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
  if (normalized === '') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function ChartCard({ eyebrow, title, className = '', children }) {
  return <article className={`state-viz-panel home-viz-panel connections-card ${className}`}>
    <div className="section-heading"><div><span className="section-eyebrow">{eyebrow}</span><h2>{title}</h2></div></div>
    {children}
  </article>;
}

function DataNotice({ kind = 'status', children }) {
  return <div className="home-viz-notice connections-notice" role={kind}>{children}</div>;
}

function sourcePeriod(record) {
  const text = String(record.period || record.values?.['Academic Year'] || record.values?.['Dropout Data Year'] || '');
  const match = text.match(/20\d{2}(?:-\d{2})?/);
  return match?.[0] || '';
}

function rank(values) {
  const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = Array(values.length);
  for (let start = 0; start < sorted.length;) {
    let end = start + 1;
    while (end < sorted.length && sorted[end].value === sorted[start].value) end += 1;
    const averageRank = (start + 1 + end) / 2;
    for (let index = start; index < end; index += 1) ranks[sorted[index].index] = averageRank;
    start = end;
  }
  return ranks;
}

function spearman(rows) {
  const x = rank(rows.map((row) => row.rainfall));
  const y = rank(rows.map((row) => row.production));
  const xMean = x.reduce((sum, value) => sum + value, 0) / x.length;
  const yMean = y.reduce((sum, value) => sum + value, 0) / y.length;
  const covariance = x.reduce((sum, value, index) => sum + (value - xMean) * (y[index] - yMean), 0);
  const xVariance = x.reduce((sum, value) => sum + (value - xMean) ** 2, 0);
  const yVariance = y.reduce((sum, value) => sum + (value - yMean) ** 2, 0);
  if (!xVariance || !yVariance) return null;
  return covariance / Math.sqrt(xVariance * yVariance);
}

function DistrictFilter({ districts, selectedDistricts, onChange }) {
  const allSelected = selectedDistricts.length === 0;
  const selected = new Set(selectedDistricts);
  return <details className="connections-district-filter">
    <summary>Districts: {allSelected ? 'All districts' : `${selectedDistricts.length} selected`}</summary>
    <fieldset>
      <legend>Choose all districts, one district, or multiple districts</legend>
      <label><input type="checkbox" checked={allSelected} onChange={() => onChange([])} /> All districts</label>
      <div className="connections-district-list">{districts.map((district) => <label key={district.slug}>
        <input type="checkbox" checked={selected.has(district.name)}
          onChange={(event) => onChange(event.target.checked
            ? [...selectedDistricts, district.name]
            : selectedDistricts.filter((name) => name !== district.name))} />
        {district.name}
      </label>)}</div>
      {!allSelected && <button className="connections-clear-filter" type="button" onClick={() => onChange([])}>Clear district selection</button>}
    </fieldset>
  </details>;
}

function ClimateTooltip({ active, payload, productionUnit, areaUnit }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return <div className="home-viz-tooltip"><strong>{row.district}</strong>
    <span>Mean mandal rainfall total: {fmt(row.rainfall)} (source units unspecified)</span>
    <span>Crop production: {fmt(row.production)} {productionUnit}</span>
    <span>Reported crop area: {fmt(row.crop_area)} {areaUnit}</span>
    <span>Mandal readings: {fmt(row.rainfall_mandals)}; mean observed days: {fmt(row.average_observed_days)}</span>
  </div>;
}

function RainfallAgriculture({ visualization, error, loading, districts, selectedDistricts }) {
  const periods = visualization?.agriculture_climate?.periods || [];
  const [period, setPeriod] = useState('');
  const selectedPeriod = periods.find((item) => item.period === period) || periods.at(-1);
  const selectedNames = selectedDistricts.length ? new Set(selectedDistricts) : null;
  const rows = (selectedPeriod?.rows || []).flatMap((row) => {
    const rainfall = comparisonNumber(row.rainfall);
    const production = comparisonNumber(row.production);
    const cropArea = comparisonNumber(row.crop_area);
    if (!row.district || (selectedNames && !selectedNames.has(row.district))
      || rainfall === null || production === null || cropArea === null
      || rainfall < 0 || production < 0 || cropArea <= 0) return [];
    return [{ ...row, rainfall, production, crop_area: cropArea }];
  });
  const denominator = selectedDistricts.length || districts.length;
  const matchedCount = rows.length;
  const coverage = denominator ? matchedCount / denominator : 0;
  const unitIsConsistent = selectedPeriod?.production_unit && selectedPeriod.production_unit !== 'Mixed or unspecified source units';
  const hasVariation = rows.length >= 2
    && new Set(rows.map((row) => row.rainfall)).size > 1
    && new Set(rows.map((row) => row.production)).size > 1;
  const correlationAllowed = rows.length >= 10 && coverage >= 0.8 && unitIsConsistent && hasVariation;
  const correlation = correlationAllowed ? spearman(rows) : null;
  const transformed = rows;

  return <ChartCard eyebrow="Climate and livelihoods" title="Rainfall and Agriculture" className="connections-card-wide">
    <div className="connections-controls">
      <label className="home-viz-select">Compatible reporting period
        <select aria-label="Rainfall and agriculture reporting period" value={selectedPeriod?.period || ''} onChange={(event) => setPeriod(event.target.value)}>
          {periods.map((item) => <option key={item.period} value={item.period}>{item.period}</option>)}
        </select>
      </label>
    </div>
    {loading ? <DataNotice>Loading matched rainfall and agriculture data…</DataNotice>
      : error ? <DataNotice kind="alert">Rainfall and agriculture data could not be loaded: {error}</DataNotice>
        : !periods.length ? <DataNotice>No compatible reporting periods are currently available from the source data.</DataNotice>
          : !rows.length ? <DataNotice>No matched district observations are available for this period and district selection.</DataNotice>
            : <>
              <p className="connections-chart-description">Each point is a district. Rainfall is the mean of fiscal-year mandal rainfall totals; production and area are source-reported agriculture sums.</p>
              <div className="home-viz-chart connections-chart">
                <ResponsiveContainer width="100%" height={340}>
                  <ScatterChart margin={{ top: 16, right: 24, bottom: 34, left: 14 }}>
                    <CartesianGrid stroke={COLORS.grid} />
                    <XAxis type="number" dataKey="rainfall" name="Mean mandal rainfall total" tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: 'Mean mandal rainfall total (source units unspecified)', position: 'insideBottom', offset: -22, fill: COLORS.text, fontSize: 9 }} />
                    <YAxis type="number" dataKey="production" name="Crop production" tickFormatter={fmt} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: `Production (${selectedPeriod.production_unit})`, angle: -90, position: 'insideLeft', fill: COLORS.text, fontSize: 9 }} />
                    <ZAxis type="number" dataKey="crop_area" name="Reported crop area" range={[55, 420]} />
                    <Tooltip content={<ClimateTooltip productionUnit={selectedPeriod.production_unit} areaUnit={selectedPeriod.area_unit} />} />
                    <Legend />
                    <Scatter name="District" data={transformed} fill={COLORS.teal} fillOpacity={0.72} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <div className="connections-summary-grid">
                <div><span>Matched districts</span><strong>{matchedCount}{denominator ? ` / ${denominator}` : ''}</strong></div>
                <div><span>Rainfall units</span><strong>Unspecified</strong></div>
                <div><span>Production units</span><strong>{selectedPeriod.production_unit || 'Unspecified'}</strong></div>
                <div><span>Crop area units</span><strong>{selectedPeriod.area_unit || 'Unspecified'}</strong></div>
              </div>
              <div className="connections-correlation" aria-live="polite">
                {correlation !== null
                  ? <><strong>Spearman rank correlation (ρ): {correlation.toFixed(2)}</strong><span>Sample size n = {rows.length}. This describes an association in the selected district observations; it does not show that rainfall causes production changes.</span></>
                  : <><strong>Correlation not calculated</strong><span>It requires at least 10 complete matched districts, at least 80% coverage of the current selection, consistent production units, and variation in both measures. Current sample: n = {rows.length}.</span></>}
              </div>
              <p className="connections-footnote">{selectedPeriod.period}. The source does not specify rainfall units. Conflicting rainfall district/mandal/day readings were excluded upstream ({fmt(selectedPeriod.ambiguous_rainfall_day_keys_excluded)} ambiguous keys); unresolved districts are not included. Aggregated production also reflects district crop mix; crop-area sum is not unique cultivated land.</p>
            </>}
  </ChartCard>;
}

function EducationLiteracy({ educationRecords, literacyRecords, educationError, literacyError, selectedDistricts, districtCount, loading }) {
  const [year, setYear] = useState('');
  const [indicator, setIndicator] = useState('');
  const years = [...new Set(educationRecords.map(sourcePeriod).filter(Boolean))].sort((a, b) => b.localeCompare(a));
  const selectedYear = years.includes(year) ? year : years[0] || '';
  const metricOptions = useMemo(() => {
    const names = new Set();
    for (const record of educationRecords) {
      if (sourcePeriod(record) !== selectedYear) continue;
      for (const [key, value] of Object.entries(record.values || {})) {
        if (/school|enrollment|college|seat|dropout/i.test(key) && !/estimated|count note|source/i.test(key) && numericValue(value) !== null) names.add(key);
      }
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [educationRecords, selectedYear]);
  const selectedMetric = metricOptions.includes(indicator) ? indicator
    : metricOptions.find((item) => /primary schools enrollment/i.test(item)) || metricOptions[0] || '';
  const selectedNames = selectedDistricts.length ? new Set(selectedDistricts) : null;
  const educationRows = useMemo(() => {
    if (!selectedYear || !selectedMetric) return [];
    const grouped = new Map();
    for (const record of educationRecords) {
      if (sourcePeriod(record) !== selectedYear || !record.district || (selectedNames && !selectedNames.has(record.district))) continue;
      const value = numericValue(record.values?.[selectedMetric]);
      if (value === null) continue;
      if (!grouped.has(record.district)) grouped.set(record.district, new Set());
      grouped.get(record.district).add(value);
    }
    return [...grouped].flatMap(([district, values]) => values.size === 1 ? [{ district, value: [...values][0] }] : [])
      .sort((a, b) => a.district.localeCompare(b.district));
  }, [educationRecords, selectedYear, selectedMetric, selectedDistricts]);
  const literacyRows = useMemo(() => {
    const grouped = new Map();
    for (const record of literacyRecords) {
      if (!record.district || (selectedNames && !selectedNames.has(record.district))) continue;
      const male = numericValue(record.values?.['Literacy Rate Males']);
      const female = numericValue(record.values?.['Literacy Rate Females']);
      if (male === null || female === null || male < 0 || male > 100 || female < 0 || female > 100) continue;
      const row = { district: record.district, male, female };
      if (!grouped.has(record.district)) grouped.set(record.district, new Set());
      grouped.get(record.district).add(JSON.stringify(row));
    }
    return [...grouped.values()].flatMap((rows) => rows.size === 1 ? [JSON.parse([...rows][0])] : [])
      .sort((a, b) => a.district.localeCompare(b.district));
  }, [literacyRecords, selectedDistricts]);

  return <ChartCard eyebrow="Learning and attainment" title="Education and Literacy" className="connections-card-wide">
    <div className="connections-controls">
      <label className="home-viz-select">Education reporting year
        <select aria-label="Education reporting year" value={selectedYear} onChange={(event) => setYear(event.target.value)}>
          {years.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className="home-viz-select">Education indicator
        <select aria-label="Education indicator" value={selectedMetric} onChange={(event) => setIndicator(event.target.value)}>
          {metricOptions.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
    </div>
    <p className="connections-chart-description">District indicators are shown in separate charts because enrollment/school counts and literacy percentages use different scales. Literacy is undated; the selected education year is not assigned to it and no year-matched correlation is calculated.</p>
    <div className="connections-subcharts">
      <section className="connections-subchart" aria-label={`Education indicator ${selectedMetric || 'unavailable'} in ${selectedYear || 'unavailable'}`}>
        <h3>{selectedMetric || 'Education indicator'} · {selectedYear || 'year unavailable'}</h3>
        {loading ? <DataNotice>Loading education source records…</DataNotice>
          : educationError ? <DataNotice kind="alert">Education records could not be loaded: {educationError}</DataNotice>
          : !educationRecords.length ? <DataNotice>No education records are currently available.</DataNotice>
            : !educationRows.length ? <DataNotice>No unambiguous district values are available for this indicator and year.</DataNotice>
              : <><div className="connections-chart connections-bar-chart">
                <ResponsiveContainer width="100%" height={Math.max(260, educationRows.length * 23)}>
                  <BarChart data={educationRows} layout="vertical" margin={{ top: 8, right: 18, bottom: 8, left: 6 }}>
                    <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                    <XAxis type="number" tickFormatter={fmt} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: selectedMetric, position: 'insideBottom', offset: -4, fill: COLORS.text, fontSize: 8 }} />
                    <YAxis type="category" dataKey="district" width={132} tick={{ fill: COLORS.text, fontSize: 8 }} interval={0} />
                    <Tooltip formatter={(value) => [fmt(value), selectedMetric]} />
                    <Bar dataKey="value" name={selectedMetric} fill={COLORS.blue} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div><p className="connections-footnote">Available district values: {educationRows.length}{districtCount ? ` / ${districtCount}` : ''}. Unreported or ambiguous values are omitted, not treated as zero.</p></>}
      </section>
      <section className="connections-subchart" aria-label="Literacy rates by district, reporting year unavailable">
        <h3>Literacy rates by district · reporting year unavailable</h3>
        {loading ? <DataNotice>Loading literacy source records…</DataNotice>
          : literacyError ? <DataNotice kind="alert">Literacy records could not be loaded: {literacyError}</DataNotice>
          : !literacyRecords.length ? <DataNotice>No literacy records are currently available.</DataNotice>
            : !literacyRows.length ? <DataNotice>No valid district literacy rates match this district selection.</DataNotice>
              : <><div className="connections-chart connections-bar-chart">
                <ResponsiveContainer width="100%" height={Math.max(260, literacyRows.length * 23)}>
                  <BarChart data={literacyRows} layout="vertical" margin={{ top: 8, right: 18, bottom: 8, left: 6 }}>
                    <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: 'Literacy rate (%)', position: 'insideBottom', offset: -4, fill: COLORS.text, fontSize: 8 }} />
                    <YAxis type="category" dataKey="district" width={132} tick={{ fill: COLORS.text, fontSize: 8 }} interval={0} />
                    <Tooltip formatter={(value, name) => [`${fmt(value)}%`, name === 'male' ? 'Male literacy rate' : 'Female literacy rate']} />
                    <Legend />
                    <Bar dataKey="male" name="Male literacy rate" fill={COLORS.teal} />
                    <Bar dataKey="female" name="Female literacy rate" fill={COLORS.gold} />
                  </BarChart>
                </ResponsiveContainer>
              </div><p className="connections-footnote">Available district values: {literacyRows.length}{districtCount ? ` / ${districtCount}` : ''}. The source has no reporting year.</p></>}
      </section>
    </div>
  </ChartCard>;
}

function UnavailableCard({ type, title, children }) {
  return <article className="state-viz-panel home-viz-panel connections-card connections-unavailable-card">
    <div className="section-heading"><div><span className="section-eyebrow">Comparison unavailable</span><h2>{title}</h2></div><span className="connections-status-pill">Data needed</span></div>
    <div className="connections-unavailable-body"><span className="connections-unavailable-icon" aria-hidden="true">{type === 'population' ? '∅' : '↗'}</span><div>{children}</div></div>
  </article>;
}

function EvDistrictChart({ districts, visualization, selectedDistricts, error, loading }) {
  const sourceFile = visualization?.ev_station_source;
  const names = selectedDistricts.length ? new Set(selectedDistricts) : null;
  const rows = districts.flatMap((district) => {
    if (names && !names.has(district.name)) return [];
    const coverage = (district.coverage || []).find((item) => item.source_file === sourceFile && item.sector === 'mobility');
    return coverage?.record_count ? [{ district: district.name, count: Number(coverage.record_count) }] : [];
  }).sort((a, b) => b.count - a.count || a.district.localeCompare(b.district));
  if (loading) return <DataNotice>Loading validated district mappings…</DataNotice>;
  if (error) return <DataNotice kind="alert">District mapping information could not be loaded: {error}</DataNotice>;
  if (!sourceFile || !rows.length) return <DataNotice>No validated district-mapped EV station records are available for this selection.</DataNotice>;
  return <>
    <p className="connections-chart-description">Mapped source records by canonical district. These are not deduplicated infrastructure totals; source district labels that could not be validated are excluded.</p>
    <div className="connections-chart connections-bar-chart">
      <ResponsiveContainer width="100%" height={Math.max(220, rows.length * 22)}>
        <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 18, bottom: 8, left: 6 }}>
          <CartesianGrid stroke={COLORS.grid} horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: 'Mapped station source records', position: 'insideBottom', offset: -4, fill: COLORS.text, fontSize: 8 }} />
          <YAxis type="category" dataKey="district" width={132} tick={{ fill: COLORS.text, fontSize: 8 }} interval={0} />
          <Tooltip formatter={(value) => [fmt(value), 'Mapped station source records']} />
          <Bar dataKey="count" name="Mapped station source records" fill={COLORS.teal} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <p className="connections-footnote">{visualization?.ev_station_period || 'Reporting period from source metadata'} · District mappings with unresolved or invalid source labels are omitted.</p>
  </>;
}

export default function SectorConnections() {
  const [inputs, setInputs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedDistricts, setSelectedDistricts] = useState([]);

  useEffect(() => {
    let active = true;
    fetchSectorConnectionsInputs().then((result) => {
      if (active) setInputs(result);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const districts = inputs?.districts.value || [];
  const selectedValidDistricts = selectedDistricts.filter((name) => districts.some((district) => district.name === name));
  const visualization = inputs?.visualizations.value || {};
  const healthSummary = visualization.health_observations_by_district;
  const healthRows = healthSummary?.rows || [];
  const healthDataAvailable = healthRows.length > 0 && Number(healthSummary?.total_source_rows) > 0;
  const healthPeriod = typeof visualization.health_period === 'string' ? visualization.health_period.trim() : '';
  const healthAvailabilityMessage = healthDataAvailable
    ? `Health district-month source-row aggregates are available${healthPeriod ? ` for ${healthPeriod}` : ''}. ${healthPeriod ? '' : 'Health reporting period unavailable. '}These are not patient outcomes.`
    : `Health source aggregates are unavailable. ${healthPeriod ? `The API reports ${healthPeriod}, but no usable district aggregates are available.` : 'Health reporting period unavailable.'}`;

  return <section className="sector-connections-page">
    <header className="connections-page-header">
      <div><p className="eyebrow">Telangana · Evidence-led comparison</p><h1>Sector Connections</h1>
        <p>Explore district-level patterns where source periods and coverage allow a careful comparison. Missing data stays missing.</p></div>
      <Link to="/" className="connections-back-link">← Telangana 360°</Link>
    </header>

    <div className="connections-filter-row">
      <div><span className="section-eyebrow">District scope</span><p>Use the same district selection across available comparisons.</p></div>
      {loading ? <span className="connections-filter-loading">Loading district list…</span>
        : inputs?.districts.error ? <span className="connections-filter-error" role="alert">District filters unavailable: {inputs.districts.error}</span>
          : <DistrictFilter districts={districts} selectedDistricts={selectedValidDistricts} onChange={setSelectedDistricts} />}
    </div>

    {loading && <div className="connections-global-status" role="status">Loading comparison sources…</div>}

    <div className="connections-grid">
      <RainfallAgriculture visualization={visualization} error={inputs?.visualizations.error || ''} loading={loading} districts={districts} selectedDistricts={selectedValidDistricts} />
      <EducationLiteracy educationRecords={inputs?.education.value || []} literacyRecords={inputs?.literacy.value || []}
        educationError={inputs?.education.error || ''} literacyError={inputs?.literacy.error || ''} selectedDistricts={selectedValidDistricts} districtCount={selectedValidDistricts.length || districts.length} loading={loading} />
      <UnavailableCard type="population" title="Population and Health">
        <h3>Population dataset unavailable</h3>
        <p>Population observations are not currently available, so population-normalized health rates and correlations cannot be calculated. {healthAvailabilityMessage}</p>
      </UnavailableCard>
      <ChartCard eyebrow="Infrastructure and demographics" title="EV Stations and Population" className="connections-card">
        <div className="connections-population-notice"><strong>Population comparison unavailable</strong><span>A population dataset is not currently available. No population values, rates, or correlations are shown.</span></div>
        <h3 className="connections-subheading">Validated EV station records by district</h3>
        <EvDistrictChart districts={districts} visualization={visualization} selectedDistricts={selectedValidDistricts} error={inputs?.districts.error || ''} loading={loading} />
      </ChartCard>
    </div>
  </section>;
}
