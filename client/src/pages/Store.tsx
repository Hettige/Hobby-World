// Shared frame of the online store: header, footer and the sliding basket.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { Art, Picture } from '../art.tsx';
import { Icon } from '../icons.tsx';
import { Field, Form } from '../ui.tsx';
import { money } from '../../../shared/constants.ts';

interface Store {
  shop: any; products: any[]; loaded: boolean;
  inBasket: (id: number) => number; add: (product: any, qty?: number, from?: Element | null) => void; openCart: () => void;
}
const StoreContext = createContext<Store>(null!);
export const useStore = () => useContext(StoreContext);
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const most = (p: any) => Math.min(10, p.available);

export const Stars = ({ value, count }: { value: number; count?: number }) => (
  <span className="stars" role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
    <i style={{ ['--fill' as any]: `${(value / 5) * 100}%` }}>★★★★★</i>
    {count !== undefined && <em>({count})</em>}
  </span>
);

/** What the customer does after ordering, for collection or for delivery. */
export function HowToPay({ shop, code, total, delivery }: { shop: any; code: string; total: number; delivery: boolean }) {
  if (!delivery) return <p className="muted">We hold the items for you. Pay {money(total)} at the shop when you collect.<br />{shop?.address} · {shop?.openingHours}</p>;
  if (!shop) return null;
  const message = encodeURIComponent(`Hello, here is my payment slip for order ${code} (${money(total)}).`);
  return (
    <div className="pay-box">
      <p><strong>1.</strong> Transfer <b>{money(total)}</b> to:</p>
      <dl>
        <dt>Bank</dt><dd>{shop.bankName} {shop.bankBranch && `· ${shop.bankBranch}`}</dd>
        <dt>Name</dt><dd>{shop.accountName}</dd>
        <dt>Account</dt><dd><b>{shop.accountNumber}</b></dd>
        <dt>Reference</dt><dd><b>{code}</b></dd>
      </dl>
      <p><strong>2.</strong> Send a photo of the slip on WhatsApp.</p>
      <a className="button whatsapp wide" href={`https://wa.me/${shop.whatsapp}?text=${message}`} target="_blank" rel="noreferrer">Send slip on WhatsApp</a>
      <p className="muted small">{shop.deliveryNote}</p>
    </div>
  );
}

/** Sends a copy of the product picture flying into the basket button. */
function fly(from: Element | null | undefined) {
  const to = document.querySelector('.cart-button');
  if (!from || !to || still()) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const ghost = from.cloneNode(true) as HTMLElement;
  ghost.classList.add('ghost-picture');
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.append(ghost);
  ghost.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(.08)`, opacity: 0.4 },
  ], { duration: 650, easing: 'cubic-bezier(.5,-0.2,.4,1)' }).onfinish = () => ghost.remove();
}

function Stepper({ qty, max, name, onChange }: { qty: number; max: number; name: string; onChange: (qty: number) => void }) {
  return (
    <span className="stepper">
      <button type="button" onClick={() => onChange(qty - 1)} aria-label={`One less ${name}`}>−</button>
      <b>{qty}</b>
      <button type="button" onClick={() => onChange(qty + 1)} disabled={qty >= max} aria-label={`One more ${name}`}>+</button>
    </span>
  );
}

/** Slides in from the right; lists the basket, then takes the customer's details. */
function Cart({ shop, lines, total, onSet, onPlaced, onClose }: {
  shop: any; lines: any[]; total: number; onSet: (id: number, qty: number) => void; onPlaced: () => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const [step, setStep] = useState<'basket' | 'details'>('basket');
  const [delivery, setDelivery] = useState(false);
  const [placed, setPlaced] = useState<any>();
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); }, []);
  const close = () => { setClosing(true); setTimeout(onClose, still() ? 0 : 230); };
  const current = placed ? 'done' : lines.length ? step : 'basket';
  const fee = delivery ? shop?.deliveryFee ?? 0 : 0;

  return (
    <dialog ref={ref} className={`cart ${closing ? 'closing' : ''}`} aria-label="Your basket"
      onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => e.target === ref.current && close()}>
      <div className="cart-body">
        <header>
          <h2>{current === 'done' ? 'Order placed' : current === 'details' ? 'Your details' : 'Your basket'}</h2>
          <button className="icon-button" onClick={close} aria-label="Close basket">✕</button>
        </header>
        {current !== 'done' && !!lines.length && (
          <ol className="steps"><li className="on">Basket</li><li className={current === 'details' ? 'on' : ''}>Details</li><li>{delivery ? 'Pay and receive' : 'Collect'}</li></ol>
        )}

        {current === 'done' ? (
          <div className="cart-scroll placed">
            <span className="tick">✓</span>
            <p>Your order code is</p>
            <p className="code">{placed.code}</p>
            <HowToPay shop={shop} code={placed.code} total={placed.total} delivery={placed.fulfilment === 'delivery'} />
            <Link className="button cta wide" to={`/track?code=${placed.code}`} onClick={close}>Track this order</Link>
          </div>
        ) : !lines.length ? (
          <div className="cart-scroll placed">
            <span className="empty-art"><Art kind="box" /></span>
            <h3>Your basket is empty</h3>
            <p className="muted">Add something you like and it will appear here.</p>
            <button className="cta" onClick={close}>Keep shopping</button>
          </div>
        ) : current === 'basket' ? (
          <>
            <ul className="cart-scroll cart-lines">
              {lines.map((l) => (
                <li key={l.id}>
                  <Picture id={l.id} name={l.name} category={l.category} image={l.image} />
                  <div>
                    <strong>{l.name}</strong>
                    <small>{money(l.price)}</small>
                    <Stepper qty={l.qty} max={most(l)} name={l.name} onChange={(q) => onSet(l.id, q)} />
                  </div>
                  <div className="line-end">
                    <button className="icon-button" onClick={() => onSet(l.id, 0)} aria-label={`Remove ${l.name}`}><Icon name="trash" size={16} /></button>
                    <b>{money(l.price * l.qty)}</b>
                  </div>
                </li>
              ))}
            </ul>
            <div className="cart-foot">
              <p><span>Total</span><strong>{money(total)}</strong></p>
              <small>Nothing is charged online.</small>
              <button className="cta wide" onClick={() => setStep('details')}>Continue</button>
            </div>
          </>
        ) : (
          <div className="cart-scroll">
            <div className="choices" role="radiogroup" aria-label="How to get your order">
              <button role="radio" aria-checked={!delivery} className={delivery ? '' : 'on'} onClick={() => setDelivery(false)}>
                <strong>Collect at the shop</strong><small>Reserve now, pay there</small></button>
              <button role="radio" aria-checked={delivery} className={delivery ? 'on' : ''} disabled={!shop?.canDeliver} onClick={() => setDelivery(true)}>
                <strong>Home delivery</strong><small>{shop?.canDeliver ? `Bank transfer · ${money(shop.deliveryFee)}` : 'Not available yet'}</small></button>
            </div>
            <Form submit={`${delivery ? 'Order' : 'Reserve'} for ${money(total + fee)}`} onSubmit={async (_, v) => {
              setPlaced(await api('/shop/orders', 'POST', { ...v, fulfilment: delivery ? 'delivery' : 'pickup', items: lines.map((l) => ({ id: l.id, qty: l.qty })) }));
              onPlaced();
            }}>
              <Field label="Your name"><input name="name" required maxLength={100} autoComplete="name" autoFocus /></Field>
              <Field label="Phone number"><input name="phone" required maxLength={20} autoComplete="tel" inputMode="tel" /></Field>
              <Field label="Email (for your receipt)"><input type="email" name="email" maxLength={120} autoComplete="email" /></Field>
              {delivery && <Field label="Delivery address"><textarea name="address" required maxLength={300} autoComplete="street-address" /></Field>}
              <Field label="Note (optional)"><textarea name="note" maxLength={500} /></Field>
            </Form>
            <button className="text-button" onClick={() => setStep('basket')}>← Back to basket</button>
          </div>
        )}
      </div>
    </dialog>
  );
}

export function StoreLayout({ children }: { children: ReactNode }) {
  const { data: shop } = useData('/shop/info');
  const { data, reload } = useData<any[]>('/shop/products');
  const [cart, setCart] = useState(false);
  const [toast, setToast] = useState('');
  // The basket stays on this device between visits.
  const [basket, setBasket] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('hw-basket') ?? '{}'); } catch { return {}; }
  });
  useEffect(() => localStorage.setItem('hw-basket', JSON.stringify(basket)), [basket]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t); }, [toast]);

  const products = data ?? [];
  const lines = products.filter((p) => basket[p.id]).map((p) => ({ ...p, qty: basket[p.id] }));
  const total = lines.reduce((n, l) => n + l.price * l.qty, 0);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const set = (id: number, qty: number) => setBasket((b) => {
    const next: Record<string, number> = { ...b, [id]: qty };
    if (qty <= 0) delete next[id];
    return next;
  });
  const store: Store = {
    shop, products, loaded: !!data, openCart: () => setCart(true),
    inBasket: (id) => basket[id] ?? 0,
    add: (p, qty = 1, from) => {
      fly(from);
      set(p.id, Math.min(most(p), (basket[p.id] ?? 0) + qty));
      setToast(`${p.name} added to your basket`);
    },
  };

  return (
    <StoreContext.Provider value={store}>
      <div className="store">
        <header className="store-head">
          <Link to="/" className="logo"><img src="/logo.jpg" alt={shop?.shopName ?? 'Hobby World'} /></Link>
          <Link to="/track" className="head-link"><Icon name="bag" /><span>Track order</span></Link>
          <Link to="/staff" className="staff-button"><Icon name="shield" /><span>Staff login</span></Link>
          <button className="cart-button" onClick={() => setCart(true)} aria-label={`Basket, ${count} items`}>
            <Icon name="cart" size={20} /><span>Basket</span>
            <b key={count} className={count ? 'bump' : ''}>{count}</b>
          </button>
        </header>
        <main>{children}</main>
        <footer>
          <img src="/logo.jpg" alt="" />
          <div><strong>{shop?.shopName}</strong><span>{shop?.address}</span><span>{shop?.openingHours}</span></div>
          <div><strong>Call us</strong><span>{shop?.phone}</span>{shop?.email && <span>{shop.email}</span>}</div>
          <div><strong>For staff</strong><Link to="/staff">Staff login</Link><Link to="/track">Track an order</Link></div>
        </footer>
        {cart && <Cart shop={shop} lines={lines} total={total} onSet={set} onClose={() => setCart(false)} onPlaced={() => { setBasket({}); reload(); }} />}
        <div className="store-toast" role="status">{toast && <p key={toast}>✓ {toast} <button onClick={() => setCart(true)}>View basket</button></p>}</div>
      </div>
    </StoreContext.Provider>
  );
}
