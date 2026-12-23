import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { Empty, ErrorText, Field, Form, formatDate, Modal, PageHead, useUser } from '../ui.tsx';
import { money, PAYMENTS, WARRANTIES } from '../../../shared/constants.ts';

export function Receipt({ sale }: { sale: any }) {
  const { data: shop } = useData('/shop/info');
  const [emailed, setEmailed] = useState('');
  return (
    <>
      <div className="receipt">
        <header>
          <img src="/logo.jpg" alt="" />
          <strong>{shop?.shopName}</strong>
          <small>{shop?.address}</small><small>{shop?.phone}</small>
        </header>
        {sale.voided ? <p className="error">CANCELLED: {sale.voidReason}</p> : null}
        <p>Bill <b>{sale.billNo}</b><br />{formatDate(sale.createdAt)} {sale.createdAt.slice(11, 16)} · {sale.cashier}
          {(sale.customerName || sale.customerPhone) && <><br />{sale.customerName} {sale.customerPhone}</>}</p>
        <table>
          <tbody>{sale.items.map((i: any) => (
            <tr key={i.id}>
              <td>{i.name}<small>{i.qty} × {money(i.price)} · {i.itemNo}{i.serial && ` · ${i.serial}`} · {WARRANTIES[i.warrantyMonths]}</small></td>
              <td className="num">{money(i.qty * i.price)}</td>
            </tr>
          ))}</tbody>
          <tfoot>
            <tr><td>Sub total</td><td className="num">{money(sale.subtotal)}</td></tr>
            {sale.discount > 0 && <tr><td>Discount</td><td className="num">{money(sale.discount)}</td></tr>}
            {sale.deliveryFee > 0 && <tr><td>Delivery</td><td className="num">{money(sale.deliveryFee)}</td></tr>}
            <tr className="grand"><td>Total</td><td className="num">{money(sale.total)}</td></tr>
            <tr><td>{PAYMENTS[sale.method as keyof typeof PAYMENTS]}</td><td className="num">{money(sale.paid)}</td></tr>
            <tr><td>Balance</td><td className="num">{money(sale.paid - sale.total)}</td></tr>
          </tfoot>
        </table>
        <p className="foot">{shop?.billFooter}</p>
        {!sale.voided && (
          <section className="slip">
            <header><strong>{shop?.shopName}</strong><small>{shop?.phone}</small></header>
            <p><b>Warranty slip</b> · Bill {sale.billNo} · {formatDate(sale.createdAt)}
              {(sale.customerName || sale.customerPhone) && <><br />{sale.customerName} {sale.customerPhone}</>}</p>
            {sale.items.map((i: any) => (
              <p key={i.id}>{i.name}<small>{i.itemNo}{i.serial && ` · Serial ${i.serial}`} · Qty {i.qty}<br />
                {i.warrantyMonths ? `${WARRANTIES[i.warrantyMonths]} warranty, valid until ${formatDate(i.expires)}` : 'No warranty'}</small></p>
            ))}
            <p className="terms">{shop?.warrantyTerms}</p>
            <p className="sign">Shop signature and seal</p>
          </section>
        )}
      </div>
      <div className="actions no-print">
        <button className="primary" onClick={() => window.print()}>Print bill and warranty slip</button>
        <a className="button" href={`/api/sales/${sale.id}/pdf`}>Download PDF</a>
      </div>
      {!sale.voided && <Form className="inline-form no-print" submit="Email receipt" onSubmit={async (_, v) => { await api(`/sales/${sale.id}/email`, 'POST', v); setEmailed(v.email); }}>
        <Field label="Customer email"><input type="email" name="email" required maxLength={120} defaultValue={sale.customerEmail} /></Field>
      </Form>}
      {emailed && <p className="notice no-print">Receipt queued for {emailed}.</p>}
    </>
  );
}

export function Sales() {
  const owner = useUser().role === 'owner';
  const { data, error, reload } = useData<any[]>('/sales');
  const [params, setParams] = useSearchParams();
  const open = params.get('open');
  return (
    <>
      <PageHead title="Bills" sub="Every sale, newest first. Open a bill to print it." />
      <ErrorText>{error}</ErrorText>
      <DataTable rows={data} exportName="bills" empty="No bills found." onRowClick={(s) => setParams({ open: String(s.id) })} rowClass={(s) => (s.voided ? 'dim' : '')} columns={[
        { label: 'Bill', value: (s) => s.billNo, render: (s) => <button className="link">{s.billNo}</button> },
        { label: 'Date', value: (s) => s.createdAt.slice(0, 10), filter: 'date', render: (s) => `${formatDate(s.createdAt)} ${s.createdAt.slice(11, 16)}` },
        { label: 'Customer', value: (s) => s.customerName || 'Walk-in' },
        { label: 'Mobile', value: (s) => s.customerPhone },
        { label: 'Payment', value: (s) => PAYMENTS[s.method as keyof typeof PAYMENTS], filter: 'select' },
        { label: 'Cashier', value: (s) => s.cashier, filter: 'select' },
        { label: 'Status', value: (s) => (s.voided ? 'Cancelled' : 'Paid'), filter: 'select' },
        { label: 'Units', value: (s) => Number(s.units) },
        { label: 'Total', value: (s) => s.total, render: (s) => <span className={s.voided ? 'struck' : ''}>{money(s.total)}</span> },
      ]} />
      {open && <Bill key={open} id={open} owner={owner} onClose={() => setParams({})} onChange={reload} />}
    </>
  );
}

function Bill({ id, owner, onClose, onChange }: { id: string; owner: boolean; onClose: () => void; onChange: () => void }) {
  const { data, error, reload } = useData(`/sales/${id}`);
  const [voiding, setVoiding] = useState(false);
  return (
    <Modal title={data?.billNo ?? 'Bill'} onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      {data && <Receipt sale={data} />}
      {data && !data.voided && owner && (voiding
        ? <Form className="inline-form no-print" submit="Cancel this bill" onSubmit={async (_, v) => { await api(`/sales/${id}/void`, 'POST', v); setVoiding(false); reload(); onChange(); }}>
            <Field label="Reason (items return to stock)"><input name="reason" required maxLength={200} /></Field>
          </Form>
        : <p className="no-print"><button onClick={() => setVoiding(true)}>Cancel bill…</button></p>)}
    </Modal>
  );
}

export function Warranty() {
  const [rows, setRows] = useState<any[]>();
  const [open, setOpen] = useState<number>();
  return (
    <>
      <PageHead title="Warranty check" sub="Search by bill number, customer mobile, or serial number" />
      <section className="card">
        <Form className="row-form" submit="Check" onSubmit={async (_, v) => setRows(await api(`/warranty?q=${encodeURIComponent(v.q)}`))}>
          <input name="q" required maxLength={60} autoFocus placeholder="HW-000012, 0771234567 or serial" />
        </Form>
      </section>
      {rows && !rows.length && <Empty>Nothing was sold under that number.</Empty>}
      {rows?.map((r) => (
        <section key={r.id} className="card">
          <div className="card-head">
            <h2>{r.name}</h2>
            <span className={`badge ${r.covered ? 's-completed' : 's-declined'}`}>{r.covered ? 'Under warranty' : r.months ? 'Warranty ended' : 'No warranty'}</span>
          </div>
          <p>Sold {formatDate(r.soldAt)} on <button className="link" onClick={() => setOpen(r.saleId)}>{r.billNo}</button>
            {r.months > 0 && ` · valid until ${formatDate(r.expires)}`}</p>
          <p className="muted">{r.customerName} {r.customerPhone} {r.serial && `· ${r.serial}`} · item {r.itemNo}</p>
        </section>
      ))}
      {open && <Bill id={String(open)} owner={false} onClose={() => setOpen(undefined)} onChange={() => {}} />}
    </>
  );
}
