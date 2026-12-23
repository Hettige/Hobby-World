import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../api.ts';
import { Picture } from '../art.tsx';
import { Icon } from '../icons.tsx';
import type { IconName } from '../icons.tsx';
import { Empty, ErrorText, formatDate, useUser } from '../ui.tsx';
import { money } from '../../../shared/constants.ts';

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/** One series: daily takings, with a readout for the day under the pointer. */
function Takings({ trend }: { trend: { day: string; total: number; bills: number }[] }) {
  const [over, setOver] = useState(trend.length - 1);
  const max = Math.max(1, ...trend.map((d) => d.total));
  const x = (i: number) => (i / (trend.length - 1)) * 600;
  const y = (v: number) => 150 - (v / max) * 135;
  const line = trend.map((d, i) => `${i ? 'L' : 'M'}${x(i)} ${y(d.total)}`).join(' ');
  const day = trend[over];
  return (
    <figure className="takings">
      <figcaption><span>Last 14 days · peak {short(max)}</span><b>{formatDate(day.day)}: {money(day.total)} · {day.bills} {day.bills === 1 ? 'bill' : 'bills'}</b></figcaption>
      <div className="plot">
        <svg viewBox="0 0 600 150" preserveAspectRatio="none" role="img" aria-label="Sales for the last 14 days">
          {[15, 60, 105, 150].map((g) => <path key={g} d={`M0 ${g}H600`} className="gridline" />)}
          <path d={`${line} L600 150 L0 150Z`} className="area" />
          <path d={line} className="line" />
        </svg>
        <i className="marker" style={{ left: `${x(over) / 6}%`, top: `${y(day.total) / 1.5}%` }} />
        <div className="hits">
          {trend.map((d, i) => <button key={d.day} onMouseEnter={() => setOver(i)} onFocus={() => setOver(i)} aria-label={`${formatDate(d.day)}: ${money(d.total)}`} />)}
        </div>
      </div>
      <div className="days">{trend.map((d, i) => <em key={d.day} className={i === over ? 'on' : ''}>{Number(d.day.slice(8))}</em>)}</div>
    </figure>
  );
}

const Gauge = ({ to, icon, value, label, alert }: { to: string; icon: IconName; value: string | number; label: string; alert?: boolean }) => (
  <Link to={to} className={`gauge ${alert ? 'alert' : ''}`}><Icon name={icon} size={20} /><strong>{value}</strong><span>{label}</span></Link>
);

export function Dashboard() {
  const user = useUser();
  const owner = user.role === 'owner';
  const { data, error } = useData('/dashboard');
  if (!data) return <ErrorText>{error}</ErrorText>;
  const top = Math.max(1, ...data.categories.map((c: any) => c.total));
  const actions: [string, string, IconName, string][] = [
    ['/staff/sell', 'New sale', 'cart', 'Scan and bill'], ['/staff/orders', 'Online orders', 'bag', `${data.orders.fresh} waiting`],
    ['/staff/warranty', 'Warranty', 'shield', 'Check a bill'], ['/staff/day', 'Close day', 'cash', data.closed ? 'Done for today' : 'Count the drawer'],
  ];

  return (
    <>
      <div className="deck">
        <section className="card board">
          <span className="label">Today · {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <p className="big-figure">{money(data.today.total)}</p>
          <p className="muted">{data.today.bills} {data.today.bills === 1 ? 'bill' : 'bills'} · cash {money(data.today.cash)} · card {money(data.today.card)}</p>
          <Takings trend={data.trend} />
        </section>
        <nav className="launch" aria-label="Quick actions">
          {actions.map(([to, label, icon, sub]) => (
            <Link key={to} to={to}><Icon name={icon} size={28} /><strong>{label}</strong><small>{sub}</small></Link>
          ))}
        </nav>
      </div>

      <div className="gauges">
        <Gauge to="/staff/reports" icon="chart" value={money(data.month.total)} label={`This month · ${data.month.bills} bills`} />
        {owner && <Gauge to="/staff/reports" icon="receipt" value={money(data.profit)} label="Gross profit this month" />}
        <Gauge to="/staff/products" icon="box" value={data.stock.units} label={`Units · ${money(data.stock.value)}`} />
        <Gauge to="/staff/orders" icon="bag" value={data.orders.ready} label="Orders ready to collect" />
        <Gauge to="/staff/products?low=1" icon="alert" value={data.low.length} label="Items running low" alert={!!data.low.length} />
      </div>

      <div className="trio">
        <section className="card">
          <div className="card-head"><h2>Restock soon</h2><Link to="/staff/products?low=1">View all</Link></div>
          {!data.low.length && <Empty>Stock levels are fine.</Empty>}
          <ul className="list">{data.low.map((p: any) => (
            <li key={p.id}>
              <div className="person"><Picture id={p.id} name={p.name} category={p.category} image={p.image} /><span><strong>{p.name}</strong><small>{p.itemNo}</small></span></div>
              <span className={`badge ${p.stock ? 's-in_progress' : 's-declined'}`}>{p.stock ? `${p.stock} left` : 'Out'}</span>
            </li>
          ))}</ul>
        </section>
        <section className="card">
          <div className="card-head"><h2>Latest bills</h2><Link to="/staff/sales">View all</Link></div>
          <ul className="list">{data.recent.map((s: any) => (
            <li key={s.id}><Link to={`/staff/sales?open=${s.id}`}><strong>{s.billNo}</strong><small>{s.customerName || 'Walk-in'} · {formatDate(s.createdAt)}</small></Link>
              <span className={s.voided ? 'struck' : ''}>{money(s.total)}</span></li>
          ))}</ul>
        </section>
        <section className="card">
          <h2>Podium, last 30 days</h2>
          {!data.best.length && <Empty>No sales yet.</Empty>}
          <ol className="podium">{data.best.map((p: any, i: number) => (
            <li key={p.name}><b>{i + 1}</b><div><strong>{p.name}</strong><small>{p.units} sold</small></div><span>{money(p.total)}</span></li>
          ))}</ol>
        </section>
      </div>

      <section className="card">
        <h2>Sales by category, last 30 days</h2>
        {!data.categories.length && <Empty>No sales yet.</Empty>}
        <div className="bars">
          {data.categories.map((c: any) => (
            <div key={c.name} title={`${c.units} units`}><span>{c.name}</span><progress max={top} value={c.total} /><em>{money(c.total)}</em></div>
          ))}
        </div>
      </section>
    </>
  );
}
