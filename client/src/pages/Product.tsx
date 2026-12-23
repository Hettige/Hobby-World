import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { Picture } from '../art.tsx';
import { Empty, ErrorText, Field, Form, formatDate, Modal } from '../ui.tsx';
import { CONDITIONS, money, WARRANTIES } from '../../../shared/constants.ts';
import { most, Stars, useStore } from './Store.tsx';
import { ProductCard } from './Shop.tsx';

/** Large picture with thumbnails; click to enlarge. */
function Gallery({ product }: { product: any }) {
  const [at, setAt] = useState(0);
  const [zoom, setZoom] = useState(false);
  const photos = product.photos as { id: number; credit: string; source: string }[];
  if (!photos.length) return <div className="gallery"><div className="stage"><Picture id={product.id} name={product.name} category={product.category} /></div></div>;
  const photo = photos[at] ?? photos[0];
  const move = (by: number) => setAt((at + by + photos.length) % photos.length);
  const image = <img key={photo.id} className="picture" src={`/api/shop/photo/${photo.id}`} alt={`${product.name}, picture ${at + 1} of ${photos.length}`} />;
  return (
    <div className="gallery">
      <div className="stage">
        <button className="enlarge" onClick={() => setZoom(true)} aria-label="Enlarge picture">{image}</button>
        {photos.length > 1 && <>
          <button className="arrow left" onClick={() => move(-1)} aria-label="Previous picture">‹</button>
          <button className="arrow right" onClick={() => move(1)} aria-label="Next picture">›</button>
        </>}
      </div>
      {photos.length > 1 && (
        <div className="thumbs">{photos.map((p, i) => (
          <button key={p.id} className={i === at ? 'on' : ''} onClick={() => setAt(i)} aria-label={`Picture ${i + 1}`}>
            <img src={`/api/shop/photo/${p.id}`} alt="" loading="lazy" />
          </button>
        ))}</div>
      )}
      {photo.credit && <p className="credit">Photo: {photo.source ? <a href={photo.source} target="_blank" rel="noreferrer">{photo.credit}</a> : photo.credit}. Illustrative only.</p>}
      {zoom && <Modal title={product.name} onClose={() => setZoom(false)}>{image}</Modal>}
    </div>
  );
}

function Reviews({ product }: { product: any }) {
  const [sent, setSent] = useState(false);
  const [rating, setRating] = useState(0);
  return (
    <section className="panel" id="reviews">
      <h2>Customer reviews</h2>
      {product.reviews > 0
        ? <p className="score"><b>{product.rating.toFixed(1)}</b><Stars value={product.rating} count={product.reviews} /></p>
        : <p className="muted">No reviews yet. Be the first.</p>}
      <ul className="reviews">{product.comments.map((c: any) => (
        <li key={c.id}>
          <Stars value={c.rating} />
          <p>{c.comment}</p>
          <small>{c.name} · {formatDate(c.createdAt)} {!!c.verified && <span className="verified">✓ Bought here</span>}</small>
        </li>
      ))}</ul>
      {sent ? <p className="notice">Thank you. Your review appears once the shop has checked it.</p> : (
        <Form className="review-form" submit="Send review" onSubmit={async (_, v) => { await api(`/shop/products/${product.id}/reviews`, 'POST', { ...v, rating }); setSent(true); }}>
          <h3>Write a review</h3>
          <div className="rate" role="radiogroup" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} role="radio" aria-checked={rating === n} aria-label={`${n} stars`} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}>★</button>)}
          </div>
          <div className="row">
            <Field label="Your name"><input name="name" required maxLength={60} /></Field>
            <Field label="Phone used when buying (optional, not shown)"><input name="phone" maxLength={20} inputMode="tel" /></Field>
          </div>
          <Field label="Your review"><textarea name="comment" required maxLength={800} /></Field>
        </Form>
      )}
    </section>
  );
}

export function Product() {
  const { id } = useParams();
  const { shop, products, add, inBasket, openCart } = useStore();
  const { data, error } = useData(`/shop/products/${id}`);
  const [qty, setQty] = useState(1);
  useEffect(() => { window.scrollTo(0, 0); setQty(1); }, [id]);
  if (error) return <div className="panel"><ErrorText>{error}</ErrorText><Link to="/">← Back to the store</Link></div>;
  const p = data?.id === Number(id) ? data : undefined;
  if (!p) return <Empty>Loading…</Empty>;

  const room = Math.max(0, most(p) - inBasket(p.id));
  const related = [...products.filter((x) => x.id !== p.id && x.category === p.category), ...products.filter((x) => x.category !== p.category && x.category === 'Spare parts')].slice(0, 4);
  const put = (from: Element) => add(p, Math.min(qty, room), from.closest('.product')?.querySelector('.stage .picture'));

  return (
    <div className="product" key={p.id}>
      <nav className="crumbs"><Link to="/">Store</Link> / <span>{p.category}</span> / <span>{p.name}</span></nav>
      <div className="product-top">
        <Gallery product={p} />
        <div className="info">
          <small>{p.category}{p.model && ` · ${p.model}`}</small>
          <h1>{p.name}</h1>
          <a href="#reviews" className="rating-link">{p.reviews > 0 ? <Stars value={p.rating} count={p.reviews} /> : 'Be the first to review'}</a>
          <p className="price">{money(p.price)}</p>
          <p className={`stock ${p.available ? p.available <= 3 ? 'few' : '' : 'out'}`}>{!p.available ? 'Sold out' : p.available <= 3 ? `Only ${p.available} left` : 'In stock'}</p>
          <p>{p.description}</p>
          <dl>
            <dt>Condition</dt><dd>{CONDITIONS[p.condition as keyof typeof CONDITIONS]}</dd>
            <dt>Warranty</dt><dd>{WARRANTIES[p.warrantyMonths]}</dd>
          </dl>
          <div className="order-row">
            <label><span className="sr">Quantity</span>
              <select value={qty} onChange={(e) => setQty(Number(e.target.value))} disabled={!room}>
                {Array.from({ length: Math.max(1, room) }, (_, i) => <option key={i} value={i + 1}>Qty {i + 1}</option>)}
              </select>
            </label>
            <button className="cta" disabled={!room} onClick={(e) => put(e.currentTarget)}>{p.available && !room ? 'All in your basket' : 'Add to basket'}</button>
            <button className="cta dark" disabled={!p.available} onClick={(e) => { if (room) put(e.currentTarget); openCart(); }}>Reserve now</button>
          </div>
        </div>
      </div>

      <div className="product-panels">
        {p.details && (
          <section className="panel">
            <h2>Details</h2>
            <ul className="specs">{p.details.split('\n').filter(Boolean).map((line: string) => {
              const [key, ...rest] = line.split(':');
              return rest.length ? <li key={line}><b>{key}</b><span>{rest.join(':').trim()}</span></li> : <li key={line}><span>{line}</span></li>;
            })}</ul>
          </section>
        )}
        <section className="panel">
          <h2>How to buy</h2>
          <div className="ways">
            <div><h3>Collect at the shop</h3><ol><li>Reserve online.</li><li>Visit us: {shop?.address}. {shop?.openingHours}</li><li>Check the item, pay cash or card, and take your bill.</li></ol></div>
            {shop?.canDeliver && <div><h3>Home delivery · {money(shop.deliveryFee)}</h3><ol><li>Order and choose home delivery.</li><li>Transfer the total to the shop bank account.</li><li>Send the slip on WhatsApp (+{shop.whatsapp}).</li><li>{shop.deliveryNote}</li></ol></div>}
          </div>
          <p className="muted">Questions before you buy? Call {shop?.phone}.</p>
        </section>
        <section className="panel">
          <h2>Warranty</h2>
          <p><b>{WARRANTIES[p.warrantyMonths]}</b>{p.warrantyMonths > 0 && ' from the date on your bill.'}</p>
          <p className="muted">{shop?.warrantyTerms}</p>
        </section>
      </div>
      <Reviews product={p} />
      {related.length > 0 && <><h2 className="section-title">You may also need</h2><div className="catalogue">{related.map((r) => <ProductCard key={r.id} p={r} />)}</div></>}
    </div>
  );
}
