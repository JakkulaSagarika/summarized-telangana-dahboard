import MainDashboard from './MainDashboard.jsx';

/** The Overview route reuses the complete portal dashboard without homepage-only charts. */
export default function Overview({ year, setYear, onYearsChange }) {
  return <MainDashboard year={year} setYear={setYear} onYearsChange={onYearsChange} showVisualizations={false} />;
}
