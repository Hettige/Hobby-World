import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { Icon } from '../icons.tsx';
import { Empty, ErrorText, Modal, PageHead, useUser } from '../ui.tsx';
import { money, PAYMENTS, WARRANTIES } from '../../../shared/constants.ts';
import { Receipt } from './Sales.tsx';
import { Picture } from '../art.tsx';

interface Line { productId: number; name: string; itemNo: string; qty: number; price: number; warrantyMonths: number; serial: string; max: number }

export function Pos() {
  const [params, setParams] = useSearchParams();
  const orderId = Number(params.get('order')) || 0;
  const { data: orders } = useData<any[]>('/orders');
  const { data: products, error, reload } = useData<any[]>('/products');
  const order = orders?.find((o) => o.id === orderId && ['new', 'ready'].includes(o.status));
  if (!products || (orderId && !orders)) return <ErrorText>{error}</ErrorText>;
  return <Till key={order?.id ?? 0} products={products} order={order} onSold={() => { setParams({}); reload(); }} />;
}

function Till({ products, order, onSold }: { products: any[]; order?: any; onSold: () => void }) {
  const owner = useUser().role === 'owner';
  const free = (p: any) => p.stock - p.reserved + (order?.items.find((i: any) => i.productId === p.id)?.qty ?? 0);
  const [lines, setLines] = useState<Line[]>(() => (order?.items ?? []).flatMap((i: any) => {
    const p = products.find((x) => x.id === i.productId);
    return p ? [{ productId: p.id, name: p.name, itemNo: p.itemNo, qty: i.qty, price: i.price, warrantyMonths: p.warrantyMonths, serial: '', max: free(p) }] : [];
  }));
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [customer, setCustomer] = useState({ name: order?.name ?? '', phone: order?.phone ?? '', email: order?.email ?? '' });
  const [discount, setDiscount] = useState('');
  const [paid, setPaid] = useState('');
  const [method, setMethod] = useState(order?.fulfilment === 'delivery' ? 'transfer' : 'cash');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>();

  const shown = products.filter((p) => (!category || p.category === category) && `${p.name} ${p.itemNo} ${p.model}`.toLowerCase().includes(search.toLowerCase()));
  const subtotal = lines.reduce((n, l) => n + Math.round(l.price * 100) * l.qty, 0) / 100;
  const fee = Number(order?.deliveryFee ?? 0);
  const total = Math.max(0, subtotal - Number(discount || 0)) + fee;
  const change = paid ? Number(paid) - total : 0;

  const add = (p: any) => setLines((all) => {
    const found = all.find((l) => l.productId === p.id);
    if (found) return all.map((l) => (l === found ? { ...l, qty: Math.min(l.qty + 1, l.max) } : l));
    return [...all, { productId: p.id, name: p.name, itemNo: p.itemNo, qty: 1, price: p.price, warrantyMonths: p.warrantyMonths, serial: '', max: free(p) }];
  });
  const change_ = (id: number, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.productId === id ? { ...l, ...patch } : l)));

  /** A scanner types the item number and presses Enter. */
  function scan() {
    const exact = products.find((p) => p.itemNo.toLowerCase() === search.trim().toLowerCase()) ?? (shown.length === 1 ? shown[0] : undefined);
    if (exact && free(exact) > 0) { add(exact); setSearch(''); }
  }

  async function sell() {
    setBusy(true); setError('');
    try {
      const sale = await api('/sales', 'POST', {
        items: lines, customerName: customer.name, customerPhone: customer.phone, customerEmail: customer.email, discount, paid, method, orderId: order?.id,
      });
      setDone(sale);
      setLines([]); setDiscount(''); setPaid(''); setCustomer({ name: '', phone: '', email: '' });
    } catch (e: any) { setError(e.message); }
    setBusy(false);
  }

  return (
    <>
      <PageHead title="New sale" sub={order ? `${order.fulfilment === 'delivery' ? 'Delivering' : 'Collecting'} online order ${order.code}` : 'Scan or pick items, then confirm'} />
      <div className="till">
        <section className="card">
          <div className="filter-bar">
            <label className="search"><span>Item number or name</span>
              <input type="search" autoFocus value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && scan()} /></label>
            <label><span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All</option>{[...new Set(products.map((p) => p.category))].sort().map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <div className="pick-grid">
            {shown.map((p) => (
              <button key={p.id} disabled={free(p) < 1} onClick={() => add(p)}>
                <Picture id={p.id} name={p.name} category={p.category} image={p.image} />
                <strong>{p.name}</strong>
                <small>{p.itemNo}</small>
                <b>{money(p.price)}</b>
                <small>{free(p) > 0 ? `${free(p)} available` : 'None available'}</small>
              </button>
            ))}
          </div>
          {!shown.length && <Empty>No items match.</Empty>}
        </section>

        <section className="card bill">
          <h2>Bill</h2>
          {!lines.length && <Empty>No items yet.</Empty>}
          {lines.map((l) => (
            <div key={l.productId} className="bill-line">
              <div className="card-head"><strong>{l.name}</strong>
                <button className="ghost" onClick={() => setLines(lines.filter((x) => x !== l))} aria-label={`Remove ${l.name}`}><Icon name="trash" size={16} /></button></div>
              <div className="row">
                <label><span>Qty</span><input type="number" min="1" max={l.max} value={l.qty} onChange={(e) => change_(l.productId, { qty: Math.min(l.max, Math.max(1, Math.floor(Number(e.target.value)) || 1)) })} /></label>
                <label><span>Price</span><input type="number" min="0" step="0.01" value={l.price} disabled={!owner || !!order} onChange={(e) => change_(l.productId, { price: Number(e.target.value) })} /></label>
                <label><span>Warranty</span><select value={l.warrantyMonths} onChange={(e) => change_(l.productId, { warrantyMonths: Number(e.target.value) })}>
                  {Object.entries(WARRANTIES).sort((a, b) => Number(a[0]) - Number(b[0])).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select></label>
              </div>
              <input placeholder="Serial number (optional)" value={l.serial} maxLength={60} onChange={(e) => change_(l.productId, { serial: e.target.value })} />
            </div>
          ))}
          <div className="row">
            <label className="field"><span>Customer name</span><input value={customer.name} maxLength={100} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} /></label>
            <label className="field"><span>Mobile number</span><input value={customer.phone} maxLength={20} inputMode="tel" onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} /></label>
          </div>
          <label className="field"><span>Email for the receipt (optional)</span><input type="email" value={customer.email} maxLength={120} onChange={(e) => setCustomer({ ...customer, email: e.target.value })} /></label>
          <div className="row">
            <label className="field"><span>Discount (Rs)</span><input type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
            <label className="field"><span>Payment</span><select value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(PAYMENTS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
            {method === 'cash' && <label className="field"><span>Cash given</span><input type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} /></label>}
          </div>
          {fee > 0 && <p className="total small">Includes delivery <strong>{money(fee)}</strong></p>}
          <p className="total">Total <strong>{money(total)}</strong></p>
          {method === 'cash' && paid !== '' && <p className="total small">{change >= 0 ? 'Balance to give' : 'Still to pay'} <strong>{money(Math.abs(change))}</strong></p>}
          <ErrorText>{error}</ErrorText>
          <button className="primary wide" disabled={busy || !lines.length} onClick={sell}>{busy ? 'Saving…' : 'Confirm sale'}</button>
        </section>
      </div>
      {done && (
        <Modal title="Sale saved" onClose={() => { setDone(undefined); onSold(); }}>
          <Receipt sale={done} />
        </Modal>
      )}
    </>
  );
}
