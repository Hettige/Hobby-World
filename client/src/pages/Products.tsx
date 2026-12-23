import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { ErrorText, Field, Form, formatDate, Modal, Options, PageHead, useUser } from '../ui.tsx';
import { CONDITIONS, money, WARRANTIES } from '../../../shared/constants.ts';
import { Picture } from '../art.tsx';

const level = (p: any) => (p.stock === 0 ? 'Out of stock' : p.stock <= p.reorderLevel ? 'Low' : 'In stock');

export function Products() {
  const owner = useUser().role === 'owner';
  const { data, error, reload } = useData<any[]>('/products');
  const { data: categories, reload: reloadCategories } = useData<any[]>('/products/categories');
  const [params] = useSearchParams();
  const [editing, setEditing] = useState<any>();
  const [stock, setStock] = useState<any>();
  const rows = params.get('low') ? data?.filter((p) => level(p) !== 'In stock') : data;

  async function remove(p: any) {
    if (!confirm(`Remove "${p.name}" from sale? Past bills keep it.`)) return;
    try { await api(`/products/${p.id}`, 'DELETE'); reload(); } catch (e: any) { alert(e.message); }
  }

  return (
    <>
      <PageHead title="Stock" sub={params.get('low') ? 'Items at or below their reorder level' : 'Everything the shop sells'}>
        {owner && <button onClick={async () => {
          const name = prompt('New category name');
          if (name) try { await api('/products/categories', 'POST', { name }); reloadCategories(); } catch (e: any) { alert(e.message); }
        }}>New category</button>}
        {owner && <button className="primary" onClick={() => setEditing({ published: 1, condition: 'new', stock: 1, reorderLevel: 2, warrantyMonths: 0 })}>Add item</button>}
      </PageHead>
      <ErrorText>{error}</ErrorText>
      <DataTable rows={rows} exportName="stock" empty="No items found." columns={[
        { label: 'Item', value: (p) => p.name, render: (p) => <span className="person"><Picture id={p.id} name={p.name} category={p.category} image={p.image} /><span><strong>{p.name}</strong><small>{p.model}</small></span></span> },
        { label: 'Item number', value: (p) => p.itemNo },
        { label: 'Category', value: (p) => p.category, filter: 'select' },
        { label: 'Condition', value: (p) => CONDITIONS[p.condition as keyof typeof CONDITIONS], filter: 'select' },
        { label: 'Level', value: level, filter: 'select', render: (p) => <span className={`badge ${p.stock === 0 ? 's-declined' : level(p) === 'Low' ? 's-in_progress' : 's-completed'}`}>{level(p)}</span> },
        { label: 'Added', value: (p) => p.createdAt.slice(0, 10), filter: 'date', hidden: true },
        { label: 'In stock', value: (p) => p.stock, render: (p) => <>{p.stock}{Number(p.reserved) > 0 && <small>{Number(p.reserved)} reserved</small>}</> },
        { label: 'Price', value: (p) => p.price, render: (p) => money(p.price) },
      ]} actions={owner ? (p: any) => <>
        <button onClick={() => setEditing(p)}>Edit</button>
        <button onClick={() => setStock(p)}>Stock ±</button>
        <button onClick={() => remove(p)}>Remove</button>
      </> : undefined} />
      {editing && categories && <Editor onChange={reload} product={editing} categories={categories} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); reload(); }} />}
      {stock && <Adjust product={stock} onClose={() => setStock(undefined)} onSaved={() => { setStock(undefined); reload(); }} />}
    </>
  );
}

function Editor({ product: p, categories, onClose, onSaved, onChange }: { product: any; categories: any[]; onClose: () => void; onSaved: () => void; onChange: () => void }) {
  return (
    <Modal title={p.id ? `Edit ${p.name}` : 'Add item'} onClose={onClose}>
      {p.id && <Pictures product={p} onChange={onChange} />}
      <Form submit="Save" onSubmit={async (data, v) => {
        const files = data.getAll('file') as File[];
        data.delete('file');
        const id = p.id ?? (await api('/products', 'POST', v)).id;
        if (p.id) await api(`/products/${p.id}`, 'PUT', v);
        for (const file of files.filter((f) => f.name)) { const picture = new FormData(); picture.append('file', file); await api(`/products/${id}/images`, 'POST', picture); }
        onSaved();
      }}>
        <Field label="Name"><input name="name" required maxLength={120} defaultValue={p.name} /></Field>
        <div className="row">
          <Field label="Item number"><input name="itemNo" required maxLength={40} defaultValue={p.itemNo} /></Field>
          <Field label="Model"><input name="model" maxLength={80} defaultValue={p.model} /></Field>
        </div>
        <div className="row">
          <Field label="Category"><select name="categoryId" required defaultValue={p.categoryId ?? ''}>
            <option value="" disabled>Choose…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Condition"><select name="condition" defaultValue={p.condition}><Options items={CONDITIONS} /></select></Field>
          <Field label="Warranty"><select name="warrantyMonths" defaultValue={p.warrantyMonths}>
            {Object.entries(WARRANTIES).sort((a, b) => Number(a[0]) - Number(b[0])).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
        </div>
        <div className="row">
          <Field label="Selling price (Rs)"><input type="number" name="price" min="0" step="0.01" required defaultValue={p.price} /></Field>
          <Field label="Cost (Rs)"><input type="number" name="cost" min="0" step="0.01" defaultValue={p.cost} /></Field>
          {!p.id && <Field label="Quantity"><input type="number" name="stock" min="0" defaultValue={p.stock} /></Field>}
          <Field label="Warn when at"><input type="number" name="reorderLevel" min="0" defaultValue={p.reorderLevel} /></Field>
        </div>
        <details>
          <summary>Bought from (second-hand items)</summary>
          <div className="row">
            <Field label="Seller name"><input name="supplierName" maxLength={100} defaultValue={p.supplierName} /></Field>
            <Field label="Seller mobile"><input name="supplierPhone" maxLength={20} defaultValue={p.supplierPhone} /></Field>
            <Field label="Seller NIC"><input name="supplierNic" maxLength={20} defaultValue={p.supplierNic} /></Field>
          </div>
        </details>
        <Field label="Description (shown online)"><textarea name="description" maxLength={1000} defaultValue={p.description} /></Field>
        <Field label="Details for the product page (one per line, such as Scale: 1:10)"><textarea name="details" rows={4} maxLength={1500} defaultValue={p.details} /></Field>
        <Field label={p.id ? 'Add pictures (JPG, PNG or WEBP)' : 'Pictures (JPG, PNG or WEBP)'}><input type="file" name="file" multiple accept=".jpg,.jpeg,.png,.webp" /></Field>
        <label className="check"><input type="checkbox" name="published" defaultChecked={!!p.published} />Show in the online store</label>
      </Form>
    </Modal>
  );
}

/** The pictures of a saved item; the first is its cover. */
function Pictures({ product, onChange }: { product: any; onChange: () => void }) {
  const { data, reload } = useData<any[]>(`/products/${product.id}/images`);
  const act = async (url: string, method: 'POST' | 'DELETE') => {
    try { await api(url, method); } catch (e: any) { alert(e.message); }
    reload(); onChange();
  };
  if (!data?.length) return null;
  return (
    <div className="pictures">{data.map((photo, i) => (
      <figure key={photo.id}>
        <img src={`/api/shop/photo/${photo.id}`} alt={`Picture ${i + 1}`} />
        <figcaption>
          {i === 0 ? <b>Cover</b> : <button type="button" onClick={() => act(`/products/${product.id}/images/${photo.id}/cover`, 'POST')}>Make cover</button>}
          <button type="button" onClick={() => confirm('Delete this picture?') && act(`/products/${product.id}/images/${photo.id}`, 'DELETE')}>Delete</button>
        </figcaption>
      </figure>
    ))}</div>
  );
}

function Adjust({ product, onClose, onSaved }: { product: any; onClose: () => void; onSaved: () => void }) {
  const { data } = useData<any[]>(`/products/${product.id}/moves`);
  return (
    <Modal title={`Stock: ${product.name}`} onClose={onClose}>
      <p>In stock now: <strong>{product.stock}</strong></p>
      <Form submit="Update stock" onSubmit={async (_, v) => { await api(`/products/${product.id}/stock`, 'POST', v); onSaved(); }}>
        <div className="row">
          <Field label="Add (+) or remove (−)"><input type="number" name="qty" required /></Field>
          <Field label="Reason"><input name="reason" required maxLength={200} placeholder="New delivery, damaged…" /></Field>
        </div>
      </Form>
      <h3>History</h3>
      <ul className="list">{data?.map((m) => <li key={m.id}><div><strong>{m.reason}</strong><small>{m.name} · {formatDate(m.createdAt)}</small></div><b>{m.qty > 0 ? `+${m.qty}` : m.qty}</b></li>)}</ul>
    </Modal>
  );
}
