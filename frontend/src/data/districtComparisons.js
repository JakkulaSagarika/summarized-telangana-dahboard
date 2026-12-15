export const comparableSectors = [
  { key: 'birth_death', label: 'Births and Deaths' },
  { key: 'crop_analytics', label: 'Crop Analytics' },
  { key: 'education', label: 'Education' },
  { key: 'health', label: 'Health' },
  { key: 'literacy', label: 'Literacy' },
  { key: 'ev_stations', label: 'Mobility / EV Charging' },
  { key: 'rainfall', label: 'Rainfall' },
  { key: 'agriculture', label: 'Agriculture' },
  { key: 'construction_workers_welfare', label: 'Construction Workers Welfare' },
];

export function metricOptions(sector, visualizations) {
  if (sector === 'birth_death') return [
    { key: 'birth_male', label: 'Male birth registrations', unit: 'Source registrations', period: 'Not stated' },
    { key: 'birth_female', label: 'Female birth registrations', unit: 'Source registrations', period: 'Not stated' },
    { key: 'death_male', label: 'Male death registrations', unit: 'Source registrations', period: 'Not stated' },
    { key: 'death_female', label: 'Female death registrations', unit: 'Source registrations', period: 'Not stated' },
  ];
  if (sector === 'literacy') return [{ key: 'male', label: 'Male literacy rate', unit: '%', period: 'Not stated' }, { key: 'female', label: 'Female literacy rate', unit: '%', period: 'Not stated' }];
  if (sector === 'health') return [{ key: 'count', label: 'Source rows represented', unit: 'Source rows', period: visualizations?.health_period || 'Monthly source period' }];
  if (sector === 'ev_stations') return [{ key: 'count', label: 'Mapped EV station records', unit: 'Source records', period: visualizations?.ev_station_period || 'Not stated' }];
  if (sector === 'rainfall') return [{ key: 'rainfall', label: 'Mean mandal rainfall total', unit: 'Source unit unspecified', period: visualizations?.agriculture_climate?.periods?.at(-1)?.period || 'Not available' }];
  if (sector === 'education' || sector === 'crop_analytics') {
    const groups = sector === 'education' ? visualizations?.education_indicators_by_district : visualizations?.crop_matrix_by_district;
    return (groups || []).map((item) => ({ key: item.key, label: `${item.metric} · ${item.period}`, unit: item.unit, period: item.period }));
  }
  if (sector === 'construction_workers_welfare') return [];
  const latest = visualizations?.agriculture_climate?.periods?.at(-1);
  if (!latest) return [];
  return [
    { key: 'production', label: 'Crop production', unit: latest.production_unit, period: latest.period },
    { key: 'crop_area', label: 'Reported crop area', unit: latest.area_unit, period: latest.period },
    { key: 'rainfall', label: 'Mean mandal rainfall total', unit: 'Source unit unspecified', period: latest.period },
  ];
}

export function comparisonRows({ sector, metric, period, visualizations, districts }) {
  let sourceRows = [];
  let unit = '';
  let reportingPeriod = '';
  let source = '';
  if (sector === 'birth_death') {
    const isDeath = metric.startsWith('death_');
    sourceRows = isDeath ? visualizations?.death_registrations_by_sex || [] : visualizations?.birth_registrations_by_sex || [];
    metric = metric.endsWith('_male') ? 'male' : 'female';
    unit = 'Source registrations';
    reportingPeriod = 'Not stated';
    source = isDeath ? 'Death registrations source' : 'Birth registrations source';
  } else if (sector === 'literacy') {
    sourceRows = visualizations?.literacy_by_district || [];
    unit = '%';
    reportingPeriod = 'Not stated';
    source = 'District literacy source';
  } else if (sector === 'health') {
    sourceRows = visualizations?.health_observations_by_district?.rows || [];
    unit = 'Source rows';
    reportingPeriod = visualizations?.health_period || 'Monthly period not stated';
    source = 'Health district-month aggregate';
  } else if (sector === 'ev_stations') {
    const sourceFile = visualizations?.ev_station_source;
    sourceRows = districts.map((district) => {
      const coverage = district.coverage?.find((item) => item.source_file === sourceFile);
      return coverage ? { district: district.name, count: Number(coverage.record_count) } : { district: district.name, count: null };
    });
    unit = 'Mapped source records';
    reportingPeriod = visualizations?.ev_station_period || 'Not stated';
    source = sourceFile?.split('/').at(-1) || 'EV source unavailable';
  } else if (sector === 'education' || sector === 'crop_analytics') {
    const groups = sector === 'education' ? visualizations?.education_indicators_by_district : visualizations?.crop_matrix_by_district;
    const group = groups?.find((item) => item.key === metric);
    sourceRows = group?.rows || [];
    unit = group?.unit || 'Source unit not stated';
    reportingPeriod = group?.period || 'Reporting period not stated';
    source = group?.source || 'Source unavailable';
  } else if (sector === 'construction_workers_welfare') {
    unit = 'Unavailable';
    reportingPeriod = 'No compatible district-level period';
    source = sector === 'construction_workers_welfare' ? 'State-level source only; district comparison unavailable' : 'No validated shared comparison definition';
  } else if (sector === 'rainfall') {
    const selectedPeriod = visualizations?.agriculture_climate?.periods?.find((item) => item.period === period);
    sourceRows = selectedPeriod?.rows || [];
    unit = 'Source unit unspecified';
    reportingPeriod = selectedPeriod?.period || period || 'Period unavailable';
    source = 'Rainfall source; mean across mapped mandals';
  } else {
    const selectedPeriod = visualizations?.agriculture_climate?.periods?.find((item) => item.period === period);
    sourceRows = selectedPeriod?.rows || [];
    unit = metric === 'production' ? selectedPeriod?.production_unit : metric === 'crop_area' ? selectedPeriod?.area_unit : 'Source unit unspecified';
    reportingPeriod = selectedPeriod?.period || period || 'Period unavailable';
    source = 'Agriculture and rainfall source records';
  }
  return districts.map((district) => {
    const record = sourceRows.find((row) => row.district === district.name);
    const raw = record?.[metric];
    const value = raw === null || raw === undefined || raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
    return { district: district.name, slug: district.slug, value, unit, period: reportingPeriod, source };
  });
}
