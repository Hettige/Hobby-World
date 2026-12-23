import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, useData } from './api.ts';
import { Icon } from './icons.tsx';
import type { IconName } from './icons.tsx';
import { Avatar, UserContext } from './ui.tsx';
import { ROLES } from '../../shared/constants.ts';
import type { User } from '../../shared/constants.ts';
import { Shop, Track } from './pages/Shop.tsx';
import { StoreLayout } from './pages/Store.tsx';
import { Product } from './pages/Product.tsx';
import { Login } from './pages/Login.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Pos } from './pages/Pos.tsx';
import { Sales, Warranty } from './pages/Sales.tsx';
import { Products } from './pages/Products.tsx';
import { Orders } from './pages/Orders.tsx';
import { DayClose } from './pages/DayClose.tsx';
import { Reports } from './pages/Reports.tsx';
import { Account, Audit, Notifications, PasswordForm, Reviews, Settings, Users } from './pages/Admin.tsx';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<StoreLayout><Shop /></StoreLayout>} />
      <Route path="/product/:id" element={<StoreLayout><Product /></StoreLayout>} />
      <Route path="/track" element={<StoreLayout><Track /></StoreLayout>} />
      <Route path="/staff/*" element={<Staff />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function Staff() {
  const [user, setUser] = useState<User | null>();
  const refresh = useCallback(() => { api<User>('/auth/me').then(setUser, () => setUser(null)); }, []);
  useEffect(() => {
    refresh();
    const out = () => setUser(null);
    window.addEventListener('signed-out', out);
    return () => window.removeEventListener('signed-out', out);
  }, [refresh]);

  if (user === undefined) return <div className="staff center muted">Loading…</div>;
  if (!user) return <Login onLogin={setUser} />;
  if (user.mustChange) return (
    <div className="staff center"><div className="card narrow">
      <h1>Choose a new password</h1>
      <p className="muted">Your password is temporary. Set your own to continue.</p>
      <PasswordForm onDone={refresh} />
    </div></div>
  );
  return <UserContext.Provider value={{ user, refresh }}><Shell key={user.id} user={user} onLogout={() => setUser(null)} /></UserContext.Provider>;
}

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { data, reload } = useData('/notifications');
  const location = useLocation();
  const navigate = useNavigate();
  const owner = user.role === 'owner';
  useEffect(() => { reload(); document.querySelector('.tabbar .active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [location.pathname, reload]);
  useEffect(() => { const t = setInterval(reload, 15000); return () => clearInterval(t); }, [reload]);

  const nav: [string, string, IconName, boolean, number?][] = [
    ['/staff', 'Dashboard', 'dashboard', true], ['/staff/sales', 'Bills', 'receipt', true],
    ['/staff/products', 'Stock', 'box', true], ['/staff/orders', 'Orders', 'bag', true, data?.orders],
    ['/staff/warranty', 'Warranty', 'shield', true], ['/staff/day', 'Day close', 'cash', true], ['/staff/reports', 'Reports', 'chart', true],
    ['/staff/reviews', 'Reviews', 'bell', owner], ['/staff/users', 'Staff', 'users', owner], ['/staff/settings', 'Settings', 'settings', owner], ['/staff/audit', 'Log', 'file', owner],
  ];
  async function logout() { await api('/auth/logout', 'POST'); navigate('/staff'); onLogout(); }

  return (
    <div className="staff console">
      <header className="console-head">
        <div className="console-bar">
          <Link to="/staff" className="console-brand"><img src="/logo.jpg" alt="Hobby World" /><span><strong>PIT STOP</strong><small>Shop console</small></span></Link>
          <div className="spacer" />
          <Link className="button sell" to="/staff/sell"><Icon name="cart" /><span>New sale</span></Link>
          <a className="square" href="/" target="_blank" rel="noreferrer" title="Online store" aria-label="Online store"><Icon name="bag" /></a>
          <Link className="square" to="/staff/notifications" aria-label="Notifications" title="Notifications"><Icon name="bell" />{data?.unread > 0 && <span className="count">{data.unread}</span>}</Link>
          <Link to="/staff/account" className="who"><Avatar name={user.name} /><span><strong>{user.name}</strong><small>{ROLES[user.role]}</small></span></Link>
          <button className="square" onClick={logout} aria-label="Sign out" title="Sign out"><Icon name="logout" /></button>
        </div>
        <nav className="tabbar">
          {nav.filter((n) => n[3]).map(([to, label, icon, , count]) => (
            <NavLink key={to} to={to} end={to === '/staff'}><Icon name={icon} />{label}{!!count && <span className="count">{count}</span>}</NavLink>
          ))}
        </nav>
      </header>
      <main>
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="sell" element={<Pos />} />
            <Route path="sales" element={<Sales />} />
            <Route path="products" element={<Products />} />
            <Route path="orders" element={<Orders onChange={reload} />} />
            <Route path="warranty" element={<Warranty />} />
            <Route path="day" element={<DayClose />} />
            <Route path="reports" element={<Reports />} />
            <Route path="notifications" element={<Notifications data={data} reload={reload} />} />
            <Route path="account" element={<Account />} />
            {owner && <Route path="reviews" element={<Reviews />} />}
            {owner && <Route path="users" element={<Users />} />}
            {owner && <Route path="settings" element={<Settings />} />}
            {owner && <Route path="audit" element={<Audit />} />}
            <Route path="*" element={<Navigate to="/staff" replace />} />
          </Routes>
      </main>
    </div>
  );
}
