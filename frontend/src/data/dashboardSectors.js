export const dashboardSectors = [
  { key: 'birth_death', sourceKey: 'births_deaths', label: 'Birth & Death', icon: '♧', color: '#b8645b', periodLabel: 'Source records' },
  { key: 'education', sourceKey: 'education', label: 'Education', icon: '⌂', color: '#7285b5', periodLabel: 'Schools reported' },
  { key: 'ev_stations', sourceKey: 'mobility', label: 'EV Stations', icon: 'ϟ', color: '#2d8e91', periodLabel: 'Station records' },
  { key: 'literacy', sourceKey: 'literacy', label: 'Literacy', icon: 'Aa', color: '#9572a8', periodLabel: 'District rates' },
  { key: 'rainfall', sourceKey: 'rainfall', label: 'Rainfall', icon: '☂', color: '#5488ad', periodLabel: 'Daily records' },
  { key: 'agriculture', sourceKey: 'agriculture', label: 'Agriculture', icon: '❋', color: '#6d9460', periodLabel: 'Area reported' },
  { key: 'health', sourceKey: 'health', label: 'Healthcare', icon: '♡', color: '#cb7269', periodLabel: 'Monthly summaries' },
  { key: 'construction_workers_welfare', sourceKey: 'construction_workers_welfare', label: 'Construction Workers Welfare', icon: '⚒', color: '#ba8a43', periodLabel: 'Registrations counted' },
  { key: 'crop_analytics', sourceKey: 'crops_district', label: 'Crop Analytics', icon: '◈', color: '#ac7d52', periodLabel: 'District records' },
];

export const sectorByKey = Object.fromEntries(dashboardSectors.map((sector) => [sector.key, sector]));

export function districtCoverageForSector(district, sourceKey, year = '') {
  const coverage = (district?.coverage || []).filter((row) => row.sector === sourceKey);
  if (!year) return coverage;
  return coverage.filter((row) => (row.years || []).some((period) => {
    if (period === year || period.startsWith(`${year}-`)) return true;
    if (/^\d{4}-\d{2}$/.test(year)) return period === year;
    const match = period.match(/^(\d{4})-(\d{2})/);
    return Boolean(match && Number(match[1]) + 1 === Number(year) && match[2] === year.slice(-2));
  }));
}
