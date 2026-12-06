import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { dashboardSectors } from '../data/dashboardSectors.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const formatNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const fmt = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
  ? 'Unavailable' : formatNumber.format(Number(value));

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
  const sector = dashboardSectors.find((item) => item.key === sectorKey);
  const [statistics, setStatistics] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [selectedYear, setSelectedYear] = useState('');
  const [tablePage, setTablePage] = useState(0);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableError, setTableError] = useState('');
  const [districtDetail, setDistrictDetail] = useState(null);
  const [loading, setLoading] = useState(Boolean(sectorKey || districtSlug));
  const [error, setError] = useState('');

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
    if (districtSlug) requests.push(getJson(`/districts/${encodeURIComponent(districtSlug)}/statistics/${sector ? `?sector=${encodeURIComponent(sector.key)}` : ''}`));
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
  }, [sectorKey, districtSlug]);

  const availableYears = catalog?.results?.find((item) => item.key === sectorKey)?.available_years || [];
useEffect(() => {
  if (
    !sector ||
    districtSlug ||
    (availableYears.length > 0 &&
      (!selectedYear || !availableYears.includes(selectedYear)))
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

  if (!sectorKey && !districtSlug) return <section className="welcome">
    <p className="eyebrow">Telangana · District data</p><h2>District analytics</h2>
    <p className="intro">Choose a sector from the Telangana 360° dashboard to explore its existing state source and district coverage.</p>
    <div className="sector-explorer-links">{dashboardSectors.map((item) => <Link key={item.key} to={`/districts?sector=${item.key}`} style={{ '--sector-color': item.color }}><span>{item.icon}</span>{item.label}<b>↗</b></Link>)}</div>
  </section>;

  if ((sectorKey && !sector) || (districtSlug && !/^[a-z0-9-]+$/i.test(districtSlug))) return <section className="welcome" role="alert">
    <p className="eyebrow">Telangana · Data explorer</p><h2>Selection unavailable</h2><p className="intro">This sector or district could not be found.</p><Link to="/districts">Open all district analytics</Link>
  </section>;

  const district = districtDetail?.district;
  const districtRecords = districtDetail?.records || [];
  return <section className="sector-dashboard-page">
    <div className="sector-dashboard-top"><div><p className="eyebrow">Telangana · District Analytics</p><h2>{district?.name || sector?.label || 'District Analytics'}</h2>
      <p>{district ? `Source records available for ${district.name}${sector ? ` · ${sector.label}` : ''}.` : `State source and mapped district coverage for ${sector.label}.`}</p></div>
      <Link to="/" className="text-link">← Telangana 360°</Link></div>
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {loading ? <div className="dashboard-empty" role="status">Loading district source data…</div> : districtSlug ? <>
      <div className="sector-dashboard-stats">
        <article><span>Matched district records</span><strong>{fmt(districtDetail?.pagination?.total_records)}</strong></article>
        <article><span>Sector</span><strong>{sector?.label || 'All sectors'}</strong></article>
        <article><span>District</span><strong>{district?.name || districtSlug}</strong></article>
      </div>
      {districtRecords.length ? <div className="sector-record-list">{districtRecords.slice(0, 20).map((record, index) => <article key={`${record.source_file}-${record.source_row}-${index}`}>
        <span>{record.sector.replaceAll('_', ' ')}</span><strong>{record.source_file.split('/').at(-1)}</strong><small>{record.period || 'Reporting period not stated'}</small>
        <small>{record.source_sheet ? `${record.source_sheet} · ` : ''}source row {record.source_row}</small>
      </article>)}</div> : <div className="dashboard-empty">No source records match this district and sector.</div>}
    </> : <>
      {tableError && <div className="dashboard-error" role="alert">{tableError}</div>}
      <div className="sector-table-toolbar">
  {availableYears.length > 0 && (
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
        {availableYears.map((value) => (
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

    if (isEducation && normalizedKey === 'district') {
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
      read: (record) => record.district || record.source_district_name,
    },
    {
      key: 'period',
      label: 'Reporting Period',
      read: (record) => record.period,
    },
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

