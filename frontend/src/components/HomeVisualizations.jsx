import { useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts';

const COLORS = {
  male: '#287c70', female: '#e8b65b', grid: '#e3e9e2', text: '#728179',
  pie: ['#287c70', '#e8b65b', '#6686a7', '#9b79ad', '#d47d62', '#82a36e', '#5b9da0', '#a9b6a5'],
};
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const fmt = (value) => Number.isFinite(Number(value)) ? number.format(Number(value)) : 'Unavailable';

function ChartCard({ eyebrow, title, control = null, children, className = '' }) {
  return <article className={`state-viz-panel home-viz-panel ${className}`}>
    <div className="section-heading"><div><span className="section-eyebrow">{eyebrow}</span><h2>{title}</h2></div>{control}</div>
    {children}
  </article>;
}

function DataNotice({ loading, error, children }) {
  return <div className="home-viz-notice" role={error ? 'alert' : 'status'}>
    {loading ? 'Loading source data…' : error ? `Visualization data unavailable: ${error}` : children}
  </div>;
}

function TopControl({ value, onChange }) {
  return <label className="home-viz-select">Show
    <select aria-label="Districts to display" value={value} onChange={(event) => onChange(Number(event.target.value))}>
      <option value={5}>Top 5</option><option value={8}>Top 8</option>
    </select>
  </label>;
}

function RecordTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return <div className="home-viz-tooltip"><strong>{label || payload[0]?.payload?.district}</strong>
    {payload.map((item) => <span key={item.dataKey}>{item.name}: {fmt(item.value)}</span>)}
  </div>;
}

function BubbleTooltip({ active, payload }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return <div className="home-viz-tooltip"><strong>{row.district}</strong>
    <span>Mean mandal rainfall total: {fmt(row.rainfall)} (source units unspecified)</span>
    <span>Crop production: {fmt(row.production)} {row.productionUnit}</span>
    <span>Reported crop area: {fmt(row.crop_area)} {row.areaUnit}</span>
    <span>Mandal readings: {fmt(row.rainfall_mandals)}; mean observed days: {fmt(row.average_observed_days)}</span>
  </div>;
}

function ShareTooltip({ active, payload, total }) {
  const item = payload?.[0]?.payload;
  if (!active || !item || !total) return null;
  return <div className="home-viz-tooltip"><strong>{item.district}</strong>
    <span>{fmt(item.count)} source rows · {fmt(item.count / total * 100)}%</span>
  </div>;
}

export default function HomeVisualizations({ data, districts = [], loading, error }) {
  const [demographicLimit, setDemographicLimit] = useState(8);
  const [stationLimit, setStationLimit] = useState(8);
  const [climatePeriod, setClimatePeriod] = useState('');
  const births = data?.birth_registrations_by_sex || [];
  const literacy = data?.literacy_by_district || [];
  const climatePeriods = data?.agriculture_climate?.periods || [];
  const selectedClimatePeriod = climatePeriods.find((item) => item.period === climatePeriod) || climatePeriods.at(-1);
  const health = data?.health_observations_by_district;
  const healthTotal = health?.total_source_rows || 0;
  const healthSlices = useMemo(() => {
    const rows = health?.rows || [];
    if (!rows.length) return [];
    const leading = rows.slice(0, 7);
    const other = rows.slice(7).reduce((sum, item) => sum + item.count, 0);
    return other ? [...leading, { district: 'Other districts', count: other }] : leading;
  }, [health]);
  const evRows = useMemo(() => {
    const evSource = data?.ev_station_source;
    if (!evSource || !districts.length) return [];
    return districts.map((district) => {
      const item = (district.coverage || []).find((coverage) => coverage.source_file === evSource);
      return item && Number(item.record_count) > 0
        ? { district: district.name, count: Number(item.record_count) }
        : null;
    }).filter(Boolean).sort((a, b) => b.count - a.count || a.district.localeCompare(b.district));
  }, [data?.ev_station_source, districts]);

  return <section className="home-visualizations" aria-label="Homepage visualizations">
    <div className="home-viz-heading"><span className="section-eyebrow">State evidence</span><h2>State Visualizations</h2></div>
    <div className="home-viz-grid">
      <ChartCard eyebrow="State demographics" title="Birth registrations by sex" className="home-demographics-card" control={<TopControl value={demographicLimit} onChange={setDemographicLimit} />}>
        <p className="home-viz-description">Male and female district birth registrations; top districts ranked by their combined sex counts. The source does not state a reporting year.</p>
        {births.length ? <div className="home-viz-chart"><ResponsiveContainer width="100%" height={315}>
          <BarChart data={births.slice(0, demographicLimit)} margin={{ top: 12, right: 14, bottom: 50, left: 6 }}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis dataKey="district" angle={-42} textAnchor="end" height={66} interval={0} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: 'District', position: 'insideBottom', offset: -45, fill: COLORS.text, fontSize: 10 }} />
            <YAxis tickFormatter={fmt} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: 'Birth registrations', angle: -90, position: 'insideLeft', fill: COLORS.text, fontSize: 10 }} />
            <Tooltip content={<RecordTooltip />} /><Legend />
            <Bar dataKey="male" name="Male registrations" stackId="births" fill={COLORS.male} />
            <Bar dataKey="female" name="Female registrations" stackId="births" fill={COLORS.female} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer></div> : <DataNotice loading={loading} error={error}>No valid district male/female birth-registration records are available.</DataNotice>}
      </ChartCard>

      <ChartCard eyebrow="Human development" title="Literacy rates by district" className="home-literacy-card">
        <p className="home-viz-description">District comparison of source-reported male and female literacy rates. No reporting year is supplied.</p>
        {literacy.length ? <div className="home-viz-chart"><ResponsiveContainer width="100%" height={315}>
          <AreaChart data={literacy} margin={{ top: 12, right: 14, bottom: 50, left: 4 }}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis dataKey="district" angle={-42} textAnchor="end" height={66} interval={1} tick={{ fill: COLORS.text, fontSize: 8 }} label={{ value: 'District', position: 'insideBottom', offset: -45, fill: COLORS.text, fontSize: 10 }} />
            <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: 'Literacy rate (%)', angle: -90, position: 'insideLeft', fill: COLORS.text, fontSize: 10 }} />
            <Tooltip formatter={(value) => [`${fmt(value)}%`]} /><Legend />
            <Area type="monotone" dataKey="male" name="Male literacy rate" stroke={COLORS.male} fill={COLORS.male} fillOpacity={0.24} strokeWidth={2} />
            <Area type="monotone" dataKey="female" name="Female literacy rate" stroke={COLORS.female} fill={COLORS.female} fillOpacity={0.24} strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer></div> : <DataNotice loading={loading} error={error}>No comparable male/female district literacy rates are available.</DataNotice>}
      </ChartCard>

      <ChartCard eyebrow="Agriculture & climate" title="Rainfall, crop production & area" className="home-climate-card" control={<label className="home-viz-select">Fiscal year
          <select aria-label="Agriculture and climate fiscal year" value={selectedClimatePeriod?.period || ''} onChange={(event) => setClimatePeriod(event.target.value)}>
            {climatePeriods.map((item) => <option key={item.period} value={item.period}>{item.period}</option>)}
          </select>
        </label>}>
        <p className="home-viz-description">Each bubble is a district. X is mean fiscal-year rainfall total across mapped mandals (source unit unspecified); Y is crop production; size is summed reported crop area.</p>
        {selectedClimatePeriod?.rows?.length ? <>
          <div className="home-viz-chart"><ResponsiveContainer width="100%" height={315}>
            <ScatterChart margin={{ top: 14, right: 24, bottom: 30, left: 8 }}>
              <CartesianGrid stroke={COLORS.grid} />
              <XAxis type="number" dataKey="rainfall" name="Mean mandal rainfall total" tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: 'Mean mandal rainfall total (source units unspecified)', position: 'insideBottom', offset: -18, fill: COLORS.text, fontSize: 9 }} />
              <YAxis type="number" dataKey="production" name="Crop production" tickFormatter={fmt} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: `Production (${selectedClimatePeriod.production_unit})`, angle: -90, position: 'insideLeft', fill: COLORS.text, fontSize: 9 }} />
              <ZAxis type="number" dataKey="crop_area" name="Reported crop area" range={[55, 460]} />
              <Tooltip content={<BubbleTooltip />} /><Legend />
              <Scatter name="District" data={selectedClimatePeriod.rows.map((row) => ({ ...row, productionUnit: selectedClimatePeriod.production_unit, areaUnit: selectedClimatePeriod.area_unit }))} fill={COLORS.male} fillOpacity={0.72} />
            </ScatterChart>
          </ResponsiveContainer></div>
          <p className="home-viz-footnote">{selectedClimatePeriod.period} · crop production: {selectedClimatePeriod.production_unit} · crop-area sum: {selectedClimatePeriod.area_unit} · {selectedClimatePeriod.districts_matched} matched districts. Crop area is not unique cultivated land.</p>
        </> : <DataNotice loading={loading} error={error}>{data?.agriculture_climate?.note || 'No district has valid matched rainfall, production, and crop-area values.'}</DataNotice>}
      </ChartCard>

      <ChartCard eyebrow="Public welfare & health" title="Health source rows by district" className="home-health-card">
        <p className="home-viz-description">Share of underlying source rows represented by the health district-month aggregates. {data?.health_period ? `${data.health_period}. ` : ''}This is not a facility or patient-outcome distribution.</p>
        {healthSlices.length ? <div className="home-health-layout">
          <div className="home-donut-wrap"><ResponsiveContainer width="100%" height={245}>
            <PieChart>
              <Pie data={healthSlices} dataKey="count" nameKey="district" innerRadius="62%" outerRadius="84%" paddingAngle={2} stroke="none">
                {healthSlices.map((slice, index) => <Cell key={slice.district} fill={COLORS.pie[index % COLORS.pie.length]} />)}
              </Pie>
              <Tooltip content={<ShareTooltip total={healthTotal} />} />
            </PieChart>
          </ResponsiveContainer><div className="home-donut-center"><strong>{fmt(healthTotal)}</strong><span>source rows</span></div></div>
          <div className="home-donut-legend">{healthSlices.map((slice, index) => <div key={slice.district}><i style={{ background: COLORS.pie[index % COLORS.pie.length] }} /><span>{slice.district}</span><strong>{fmt(slice.count / healthTotal * 100)}%</strong></div>)}</div>
        </div> : <DataNotice loading={loading} error={error}>No district health aggregates are available to calculate source-row shares.</DataNotice>}
        <div className="home-support-metric"><span>Construction worker registrations</span><strong>{data?.construction_worker_registrations === null || data?.construction_worker_registrations === undefined ? 'Unavailable' : fmt(data.construction_worker_registrations)}</strong><small>{data?.construction_worker_period || 'Source registration-year counts'} · {fmt(data?.construction_worker_unclassified_rows || 0)} source rows lack a registration year; separate from health.</small></div>
      </ChartCard>

      <ChartCard eyebrow="Infrastructure & modernization" title="EV charging station records by district" className="home-ev-card" control={<TopControl value={stationLimit} onChange={setStationLimit} />}>
        <p className="home-viz-description">Top districts by mapped EV station source records{data?.ev_station_period ? ` · ${data.ev_station_period}` : ''}. These counts are not deduplicated infrastructure inventory totals.</p>
        {evRows.length ? <div className="home-viz-chart"><ResponsiveContainer width="100%" height={315}>
          <BarChart data={evRows.slice(0, stationLimit)} layout="vertical" margin={{ top: 8, right: 22, bottom: 22, left: 8 }}>
            <CartesianGrid stroke={COLORS.grid} horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={{ fill: COLORS.text, fontSize: 9 }} label={{ value: 'Mapped EV station source records', position: 'insideBottom', offset: -12, fill: COLORS.text, fontSize: 9 }} />
            <YAxis type="category" dataKey="district" width={112} tick={{ fill: COLORS.text, fontSize: 9 }} />
            <Tooltip content={<RecordTooltip />} /><Legend />
            <Bar dataKey="count" name="Mapped station records" fill={COLORS.male} radius={[0, 5, 5, 0]} barSize={20} />
          </BarChart>
        </ResponsiveContainer></div> : <DataNotice loading={loading} error={error}>No district-mapped EV station records are available.</DataNotice>}
      </ChartCard>
    </div>
  </section>;
}
