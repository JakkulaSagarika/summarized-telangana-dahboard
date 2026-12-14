const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

async function getJson(path) {
  const response = await fetch(`${API_BASE}${path}`);
  if (!response.ok) {
    let message = `Could not load sector comparison data (${response.status}).`;
    try { message = (await response.json())?.error?.message || message; } catch { /* Keep the status message. */ }
    throw new Error(message);
  }
  return response.json();
}

export async function fetchDistricts() {
  const result = await getJson('/districts/');
  return result.results || [];
}

export async function fetchDashboardVisualizations() {
  const result = await getJson('/statistics/?include_visualizations=true&visualizations_only=true');
  return result.visualizations || {};
}

export async function fetchSectorRecords(sector) {
  const limit = 500;
  const first = await getJson(`/statistics/?sector=${encodeURIComponent(sector)}&include_records=true&limit=${limit}&offset=0`);
  const records = first.records || [];
  const total = Number(first.pagination?.total_records) || records.length;
  if (records.length >= total) return records;

  const offsets = [];
  for (let offset = records.length; offset < total; offset += limit) offsets.push(offset);
  const pages = await Promise.all(offsets.map((offset) =>
    getJson(`/statistics/?sector=${encodeURIComponent(sector)}&include_records=true&limit=${limit}&offset=${offset}`)));
  return records.concat(...pages.map((page) => page.records || []));
}

export async function fetchSectorConnectionsInputs() {
  const [districts, visualizations, education, literacy] = await Promise.allSettled([
    fetchDistricts(),
    fetchDashboardVisualizations(),
    fetchSectorRecords('education'),
    fetchSectorRecords('literacy'),
  ]);
  const valueOrError = (result, fallback) => result.status === 'fulfilled'
    ? { value: result.value, error: '' }
    : { value: fallback, error: result.reason?.message || 'The source data could not be loaded.' };

  return {
    districts: valueOrError(districts, []),
    visualizations: valueOrError(visualizations, {}),
    education: valueOrError(education, []),
    literacy: valueOrError(literacy, []),
  };
}
