import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { ErrorText, formatDate, Modal, PageHead } from '../ui.tsx';
import { money, ORDER_STATUSES } from '../../../shared/constants.ts';
import type { OrderStatus } from '../../../shared/constants.ts';

const tone: Record<OrderStatus, string> = { new: 's-assigned', ready: 's-in_progress', collected: 's-completed', cancelled: 's-declined' };

export function Orders({ onChange }: { onChange: () => void }) {
  const { data, error, reload } = useData<any[]>('/orders');
  const [open, setOpen] = useState<number>();
  const navigate = useNavigate();
  const order = data?.find((o) => o.id === open);
  const delivery = order?.fulfilment === 'delivery';
  const awaiting = delivery && !order.paidAt;

  async function paid() {
    if (!confirm(`Have you seen ${money(order.total)} in the bank account for order ${order.code}?`)) return;
    try { await api(`/orders/${order.id}/paid`, 'POST'); } catch (e: any) { alert(e.message); }
    reload(); onChange();
  }

  async function move(status: 'ready' | 'cancelled') {
    if (status === 'cancelled' && !confirm(`Cancel order ${order.code}?`)) return;
    try { await api(`/orders/${order.id}/status`, 'POST', { status }); } catch (e: any) { alert(e.message); }
    reload(); onChange();
  }

  return (
    <>
      <PageHead title="Online orders" sub="Items are held until the order is completed or cancelled" />
      <ErrorText>{error}</ErrorText>
      <DataTable rows={data} exportName="online-orders" empty="No orders yet." onRowClick={(o) => setOpen(o.id)} columns={[
        { label: 'Code', value: (o) => o.code, render: (o) => <button className="link">{o.code}</button> },
        { label: 'Customer', value: (o) => o.name },
        { label: 'Phone', value: (o) => o.phone },
        { label: 'Placed', value: (o) => o.createdAt.slice(0, 10), filter: 'date', render: (o) => formatDate(o.createdAt) },
        { label: 'Status', value: (o) => ORDER_STATUSES[o.status as OrderStatus], filter: 'select', render: (o) => <span className={`badge ${tone[o.status as OrderStatus]}`}>{ORDER_STATUSES[o.status as OrderStatus]}</span> },
        { label: 'Method', value: (o) => (o.fulfilment === 'delivery' ? 'Delivery' : 'Collect'), filter: 'select' },
        { label: 'Payment', value: (o) => (o.paidAt ? 'Received' : o.fulfilment === 'delivery' ? 'Awaiting slip' : 'At the shop'), filter: 'select' },
        { label: 'Total', value: (o) => o.total, render: (o) => money(o.total) },
      ]} />
      {order && (
        <Modal title={`Order ${order.code}`} onClose={() => setOpen(undefined)}>
          <p><span className={`badge ${tone[order.status as OrderStatus]}`}>{ORDER_STATUSES[order.status as OrderStatus]}</span></p>
          <p><strong>{order.name}</strong> · {order.phone}{order.email && ` · ${order.email}`}</p>
          {delivery && <p><strong>Deliver to:</strong> {order.address}<br />{order.paidAt ? `Transfer received ${formatDate(order.paidAt)}` : 'Waiting for the bank transfer slip on WhatsApp'}</p>}
          {order.note && <p className="notice">{order.note}</p>}
          <ul className="list">{order.items.map((i: any) => <li key={i.productId}><div>{i.qty} × {i.name}</div><span>{money(i.qty * i.price)}</span></li>)}</ul>
          {delivery && <p>Includes delivery {money(order.deliveryFee)}</p>}
          <p className="total">Total <strong>{money(order.total)}</strong></p>
          {['new', 'ready'].includes(order.status) && (
            <div className="actions">
              {awaiting && <button className="primary" onClick={paid}>Payment received</button>}
              {!awaiting && <button className="primary" onClick={() => navigate(`/staff/sell?order=${order.id}`)}>{delivery ? 'Make bill and complete' : 'Collect and pay'}</button>}
              {!awaiting && order.status === 'new' && <button onClick={() => move('ready')}>{delivery ? 'Mark sent' : 'Mark ready'}</button>}
              <button onClick={() => move('cancelled')}>Cancel order</button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
