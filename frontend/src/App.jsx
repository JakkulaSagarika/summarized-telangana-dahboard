import { useCallback, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import Overview from './pages/Overview.jsx';
import MainDashboard from './pages/MainDashboard.jsx';
import DistrictAnalytics from './pages/DistrictAnalytics.jsx';
import Places from './pages/Places.jsx';
import Comparison from './pages/Comparison.jsx';
import Rankings from './pages/Rankings.jsx';

const nav = [
  ['/', 'Home'],
  ['/districts', 'Explore'],
  ['/rankings', 'Ranking'],
  ['/comparison', 'Compare'],
  ['/reports', 'Reports'],
];

export default function App() {
  const location = useLocation();
  const [year, setYear] = useState('');
  const [years, setYears] = useState([]);
  const isDashboard = location.pathname === '/';
  const mergeYears = useCallback((options) => setYears((current) => {
    const merged = [...new Set([...current, ...options])].sort((a, b) => b.localeCompare(a));
    return current.length === merged.length && current.every((value, index) => value === merged[index]) ? current : merged;
  }), []);
  return <div className="app-shell">
    <header className="site-header">
      <Link className="brand-lockup" to="/" aria-label="Telangana 360 home"><span className="brand-mark" aria-hidden="true">T<span>360</span></span><span className="brand-copy"><strong>Telangana Analytics</strong><small>Unified State Intelligence &amp; Development Observatory</small></span></Link>
      <nav className="navigation" aria-label="Main navigation">{nav.map(([to, label]) => <NavLink key={label} to={to} end={to === '/'}>{label}</NavLink>)}</nav>
      {isDashboard && <label className="header-period" htmlFor="reporting-year"><span>REPORTING PERIOD</span><select id="reporting-year" value={year} onChange={(event) => setYear(event.target.value)}><option value="">All available</option>{years.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
      <details className="profile-menu"><summary><span className="profile-avatar" aria-hidden="true">◉</span><span><strong>Public viewer</strong><small>Telangana portal</small></span><span className="profile-chevron">⌄</span></summary><div className="profile-popover">Public analytics view<br /><small>No sign-in required</small></div></details>
    </header>
    <main><Routes>
      <Route path="/" element={<MainDashboard year={year} setYear={setYear} onYearsChange={mergeYears} showVisualizations />} />
      <Route path="/overview" element={<Overview year={year} setYear={setYear} onYearsChange={mergeYears} />} />
      <Route path="/districts" element={<DistrictAnalytics />} />
      <Route path="/places" element={<Places />} />
      <Route path="/comparison" element={<Comparison />} />
      <Route path="/rankings" element={<Rankings />} />
      <Route path="/sector-connections" element={<section className="welcome"><p className="eyebrow">Telangana · Sector connections</p><h2>Sector Connections</h2><p className="intro">The sector connections explorer is coming soon.</p><Link to="/">Return to the dashboard →</Link></section>} />
      <Route path="/reports" element={<section className="welcome"><p className="eyebrow">Telangana · Reports</p><h2>Reports</h2><p className="intro">Report views are ready to be added as validated sector outputs become available.</p></section>} />
      <Route path="*" element={<MainDashboard year={year} setYear={setYear} onYearsChange={mergeYears} showVisualizations />} />
    </Routes></main>
    <footer>Telangana 360° <span>· Statewide data overview</span></footer>
  </div>;
}
