import { NavLink, Route, Routes } from 'react-router-dom';
import Overview from './pages/Overview.jsx';
import DistrictAnalytics from './pages/DistrictAnalytics.jsx';
import Places from './pages/Places.jsx';
import Comparison from './pages/Comparison.jsx';
import Rankings from './pages/Rankings.jsx';

const nav = [
  ['/', 'State overview'],
  ['/districts', 'District analytics'],
  ['/places', 'Places & attractions'],
  ['/comparison', 'District comparison'],
  ['/rankings', 'District rankings'],
];

export default function App() {
  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="/">TS<span>AP</span></a><div><p className="eyebrow">Government data, made navigable</p><h1>Telangana State Analytics Portal</h1></div></header>
    <nav className="navigation" aria-label="Main navigation">{nav.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}</nav>
    <main><Routes>
      <Route path="/" element={<Overview />} />
      <Route path="/districts" element={<DistrictAnalytics />} />
      <Route path="/places" element={<Places />} />
      <Route path="/comparison" element={<Comparison />} />
      <Route path="/rankings" element={<Rankings />} />
      <Route path="*" element={<Overview />} />
    </Routes></main>
    <footer>Telangana State Analytics Portal <span>· Statewide data overview</span></footer>
  </div>;
}
