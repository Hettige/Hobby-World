import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
import { Picture } from '../art.tsx';
import { Icon } from '../icons.tsx';
import { Empty, Field, Form, formatDate } from '../ui.tsx';
import { CONDITIONS, money, ORDER_STATUSES, WARRANTIES } from '../../../shared/constants.ts';
import type { OrderStatus } from '../../../shared/constants.ts';
import { HowToPay, most, Stars, still, useStore } from './Store.tsx';

export function ProductCard({ p, index = 0 }: { p: any; index?: number }) {
  const { add, inBasket } = useStore();
  return (
    <article className={p.available ? '' : 'sold'} style={{ animationDelay: `${Math.min(index, 11) * 40}ms` }}>
      <Link className="shot" to={`/product/${p.id}`} aria-label={`View ${p.name}`}>
        <Picture id={p.id} name={p.name} category={p.category} image={p.image} />
        <span className="tags">
          {p.condition === 'used' && <i className="tag used">{CONDITIONS.used}</i>}
          {!p.available ? <i className="tag out">Sold out</i> : p.available <= 3 && <i className="tag few">Only {p.available} left</i>}
        </span>
        <span className="peek">View details</span>
      </Link>
      <small>{p.category}</small>
      <h3><Link to={`/product/${p.id}`}>{p.name}</Link></h3>
      {p.reviews > 0 ? <Stars value={p.rating} count={p.reviews} /> : <small>{p.warrantyMonths > 0 ? `${WARRANTIES[p.warrantyMonths]} warranty` : p.model}</small>}
      <div className="buy">
        <strong>{money(p.price)}</strong>
        <button className={`add ${inBasket(p.id) ? 'in' : ''}`} disabled={!p.available || inBasket(p.id) >= most(p)} aria-label={`Add ${p.name} to basket`}
          onClick={(e) => add(p, 1, e.currentTarget.closest('article')?.querySelector('.picture'))}>
          {inBasket(p.id) || <Icon name="plus" size={20} />}
        </button>
      </div>
    </article>
  );
}

export function Shop() {
  const { products, loaded } = useStore();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('new');
  const [inStock, setInStock] = useState(false);
  const [max, setMax] = useState<number | null>(null);
  const navigate = useNavigate();

  const categories = [...new Set(products.map((p) => p.category as string))].sort();
  const shown = products.filter((p) => (!category || p.category === category) && (!inStock || p.available > 0) && (max === null || p.price <= max)
    && `${p.name} ${p.model} ${p.category}`.toLowerCase().includes(search.toLowerCase()));
  if (sort !== 'new') shown.sort((a, b) => (sort === 'low' ? a.price - b.price : sort === 'high' ? b.price - a.price : a.name.localeCompare(b.name)));
  const scroll = () => document.getElementById('products')?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' });
  const browse = (c: string) => { setCategory(c); scroll(); };
  // The slider runs from the cheapest item to the dearest, in steps of a hundred.
  const prices = products.map((p) => p.price as number);
  const lowest = prices.length ? Math.ceil(Math.min(...prices) / 100) * 100 : 0;
  const highest = prices.length ? Math.ceil(Math.max(...prices) / 100) * 100 : 0;
  // Feature three photographed items from different categories.
  const featured = ['RC cars and trucks', 'Drones', 'RC boats and planes', ...categories]
    .map((c) => products.filter((p) => p.category === c && p.image).at(-1)).filter((p, i, all) => p && all.indexOf(p) === i).slice(0, 3);

  return (
    <>
      <section className="banner">
        <div>
          <span className="kicker">RC cars · Drones · Boats · Planes · Spares</span>
          <h1>Gear up for your <em>next run</em></h1>
          <p>Radio-controlled toys and the parts to keep them running. Collect at the shop or get it delivered.</p>
          <button className="cta" onClick={() => browse('')}>Shop now</button>
          <Link className="button outline" to="/track">Track my order</Link>
        </div>
        <div className="banner-art">
          {featured.map((p: any, i) => (
            <button key={p.id} className={`float n${i}`} onClick={() => navigate(`/product/${p.id}`)} aria-label={p.name}>
              <Picture id={p.id} name={p.name} image /><span>{p.name}</span>
            </button>
          ))}
        </div>
      </section>

      <ul className="perks">
        <li><Icon name="shield" size={22} /><div><strong>Warranty slip with every bill</strong><small>Look-up by your mobile number</small></div></li>
        <li><Icon name="cash" size={22} /><div><strong>Pay at the shop or by bank</strong><small>Send the slip on WhatsApp for delivery</small></div></li>
        <li><Icon name="box" size={22} /><div><strong>Spare parts in stock</strong><small>What you see is on the shelf</small></div></li>
      </ul>

      <h2 className="section-title">Shop by category</h2>
      <div className="categories">
        {categories.map((c) => {
          const cover = products.find((p) => p.category === c && p.image) ?? products.find((p) => p.category === c);
          return (
            <button key={c} className={category === c ? 'on' : ''} onClick={() => browse(category === c ? '' : c)}>
              <Picture id={cover.id} name={cover.name} category={c} image={cover.image} />
              <strong>{c}</strong>
              <small>{products.filter((p) => p.category === c).length} items</small>
            </button>
          );
        })}
      </div>

      <div id="products" className="toolbar">
        <h2 className="section-title">{category || 'All products'} <small>{shown.length}</small></h2>
        <label className="shop-search"><span className="sr">Search products</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search cars, drones, spare parts…" />
        </label>
        {category && <button className="chip" onClick={() => setCategory('')}>{category} ✕</button>}
        <label className="price-range">
          <span>{max === null ? 'Any price' : `Up to Rs ${max.toLocaleString('en-LK')}`}</span>
          <input type="range" aria-label="Highest price" min={lowest} max={highest} step={100} value={max ?? highest}
            aria-valuetext={max === null ? 'Any price' : `Up to ${money(max)}`} disabled={!prices.length}
            onChange={(e) => setMax(Number(e.target.value) >= highest ? null : Number(e.target.value))} />
        </label>
        <label><span>Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="new">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="name">Name</option>
          </select>
        </label>
        <label className="switch"><input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} />In stock</label>
      </div>

      <div className="catalogue">{shown.map((p, i) => <ProductCard key={p.id} p={p} index={i} />)}</div>
      {loaded && !shown.length && <Empty>No items match these filters.</Empty>}
    </>
  );
}

export function Track() {
  const { shop } = useStore();
  const [order, setOrder] = useState<any>();
  const delivery = order?.fulfilment === 'delivery';
  const steps = delivery ? ['Received', 'Paid', 'Sent', 'Completed'] : ['Received', 'Ready', 'Collected'];
  const stage = !order || order.status === 'cancelled' ? -1
    : delivery ? (order.status === 'collected' ? 3 : order.status === 'ready' ? 2 : order.paid ? 1 : 0)
    : ['new', 'ready', 'collected'].indexOf(order.status);
  return (
    <section className="track">
      <h1>Track your order</h1>
      <p className="muted">Enter the code you were given and the phone number you used.</p>
      <Form submit="Show status" onSubmit={async (_, v) => { setOrder(undefined); setOrder(await api(`/shop/track?${new URLSearchParams(v)}`)); }}>
        <Field label="Order code"><input name="code" required maxLength={8} defaultValue={new URLSearchParams(location.search).get('code') ?? ''} /></Field>
        <Field label="Phone number used"><input name="phone" required maxLength={20} inputMode="tel" /></Field>
      </Form>
      {order && (
        <>
          <h2>{order.code}: {ORDER_STATUSES[order.status as OrderStatus]}</h2>
          {stage >= 0 && <ol className="steps">{steps.map((s, i) => <li key={s} className={i <= stage ? 'on' : ''}>{s}</li>)}</ol>}
          <p className="muted">Placed {formatDate(order.createdAt)}{order.bill && ` · Bill ${order.bill}`}</p>
          <ul className="list">
            {order.items.map((i: any) => <li key={i.name}><div>{i.qty} × {i.name}</div><span>{money(i.qty * i.price)}</span></li>)}
            {order.deliveryFee > 0 && <li><div>Delivery</div><span>{money(order.deliveryFee)}</span></li>}
          </ul>
          <p className="total">Total <strong>{money(order.total)}</strong></p>
          {delivery && !order.paid && order.status === 'new' && <HowToPay shop={shop} code={order.code} total={order.total} delivery />}
        </>
      )}
    </section>
  );
}
