import { useState } from 'react';
import { useData } from '../api.ts';
import { Icon } from '../icons.tsx';
import { Empty, ErrorText, PageHead, useUser } from '../ui.tsx';
import { PAYMENTS, REPORTS, reportsFor } from '../../../shared/constants.ts';

const PRESETS: [string, () => [string, string]][] = (() => {
  const iso = (d: Date) => d.toLocaleDateString('en-CA');
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), q = Math.floor(m / 3) * 3;
  const range = (a: number, b: number, year = y): [string, string] => [iso(new Date(year, a, 1)), iso(new Date(year, b, 0))];
  return [
    ['All time', () => ['', '']], ['This month', () => range(m, m + 1)], ['Last month', () => range(m - 1, m)],
    ['This quarter', () => range(q, q + 3)], ['This year', () => range(0, 12)], ['Last year', () => range(0, 12, y - 1)],
  ];
})();

export function Reports() {
  const user = useUser();
  const [query, setQuery] = useState<Record<string, string>>({ type: 'summary' });
  const params = new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString();
  const { data, error } = useData(`/reports/data?${params}`);
  const { data: people } = useData<any[]>('/reports/people');
  const set = (patch: Record<string, string>) => setQuery((q) => ({ ...q, ...patch }));
  const { data: categories } = useData<any[]>('/products/categories');
  const stockOnly = query.type === 'stock' || query.type === 'low';
  const select = (key: string, label: string, options: [string, string][]) => (
    <label><span>{label}</span>
      <select value={query[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })}>
        <option value="">All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  // Ignore a preview that still belongs to the previous report type.
  const report = data?.type === query.type ? data : undefined;

  return (
    <>
      <PageHead title="Reports" sub="Choose a report, set the filters, then download it" />
      <div className="tabs">
        {reportsFor(user.role).map((t) => <button key={t} className={query.type === t ? 'on' : ''} onClick={() => setQuery({ type: t })}>{REPORTS[t]}</button>)}
      </div>
      <section className="card">
        <div className="filter-bar">
          {!stockOnly && <>
            <label><span>Period</span>
              <select value="" onChange={(e) => { const [from, to] = PRESETS[Number(e.target.value)][1](); set({ from, to }); }}>
                <option value="" disabled>Quick pick…</option>
                {PRESETS.map(([label], i) => <option key={label} value={i}>{label}</option>)}
              </select>
            </label>
            <label><span>From</span><input type="date" value={query.from ?? ''} onChange={(e) => set({ from: e.target.value })} /></label>
            <label><span>To</span><input type="date" value={query.to ?? ''} onChange={(e) => set({ to: e.target.value })} /></label>
          </>}
          {query.type !== 'days' && select('categoryId', 'Category', (categories ?? []).map((c) => [String(c.id), c.name]))}
          {!stockOnly && query.type !== 'days' && <>
            {select('method', 'Payment', Object.entries(PAYMENTS))}
            {select('cashierId', 'Cashier', (people ?? []).map((p) => [String(p.id), p.name]))}
          </>}
        </div>
        <div className="table-tools">
          <span className="muted">Download as</span>
          {[['pdf', 'PDF'], ['xlsx', 'Excel'], ['csv', 'CSV']].map(([format, label]) => (
            <a key={format} className={`button ${format === 'pdf' ? 'primary' : ''}`} href={`/api/reports/file?${params}&format=${format}`}>
              <Icon name="file" size={16} />{label}
            </a>
          ))}
          <button onClick={() => setQuery({ type: query.type })}>Clear filters</button>
        </div>
      </section>
      <ErrorText>{error}</ErrorText>
      {report && !error && (
        <section className="card report">
          <header>
            <img src="/logo.jpg" alt="R/C Hobby World" />
            <div><h2>{report.title}</h2><small>Generated {report.generatedAt} by {report.generatedBy}</small>
              <small>{report.filters.length ? report.filters.join(' · ') : 'No filters applied'}</small></div>
          </header>
          <div className="figures">
            {report.summary.map(([label, value]: [string, string]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}
          </div>
          {report.sections.map((s: any) => (
            <div key={s.title} className="table-wrap">
              <h3>{s.title}</h3>
              <table>
                <thead><tr>{s.columns.map((c: string) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>{s.rows.slice(0, 50).map((r: any[], i: number) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
              </table>
              {!s.rows.length && <Empty>No records match these filters.</Empty>}
              {s.rows.length > 50 && <p className="muted">Showing 50 of {s.rows.length} rows. The downloaded file has all of them.</p>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
