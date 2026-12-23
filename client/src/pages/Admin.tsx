import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { Empty, ErrorText, Field, Form, formatDate, Modal, Options, PageHead, useUser, UserContext } from '../ui.tsx';
import { useContext } from 'react';
import { ROLES } from '../../../shared/constants.ts';

export function PasswordForm({ onDone }: { onDone: () => void }) {
  return (
    <Form submit="Change password" onSubmit={async (_, v) => { await api('/auth/password', 'PUT', v); onDone(); }}>
      <Field label="Current password"><input type="password" name="current" required autoComplete="current-password" /></Field>
      <Field label="New password (8+ characters, letters and numbers)"><input type="password" name="next" required minLength={8} autoComplete="new-password" /></Field>
    </Form>
  );
}

export function Account() {
  const { user, refresh } = useContext(UserContext);
  const [saved, setSaved] = useState('');
  return (
    <>
      <PageHead title="My account" sub={ROLES[user.role]} />
      {saved && <p className="notice">{saved}</p>}
      <div className="grid two">
        <section className="card">
          <h2>Profile</h2>
          <Form submit="Save profile" onSubmit={async (_, v) => { await api('/auth/profile', 'PUT', v); refresh(); setSaved('Profile saved.'); }}>
            <Field label="Name"><input name="name" required maxLength={100} defaultValue={user.name} /></Field>
            <Field label="Email"><input type="email" name="email" maxLength={120} defaultValue={user.email} /></Field>
            <label className="check"><input type="checkbox" name="emailNotifications" defaultChecked={user.emailNotifications} />Email me my notifications</label>
          </Form>
        </section>
        <section className="card"><h2>Password</h2><PasswordForm onDone={() => setSaved('Password changed.')} /></section>
      </div>
    </>
  );
}

export function Users() {
  const me = useUser();
  const { data, error, reload } = useData<any[]>('/users');
  const [editing, setEditing] = useState<any>();
  return (
    <>
      <PageHead title="Staff" sub="Who can sign in to the point of sale">
        <button className="primary" onClick={() => setEditing({ role: 'cashier', active: true })}>Add person</button>
      </PageHead>
      <ErrorText>{error}</ErrorText>
      <DataTable rows={data} rowClass={(u) => (u.active ? '' : 'dim')} columns={[
        { label: 'Name', value: (u) => u.name },
        { label: 'Username', value: (u) => u.username },
        { label: 'Email', value: (u) => u.email },
        { label: 'Role', value: (u) => ROLES[u.role as keyof typeof ROLES], filter: 'select' },
        { label: 'Status', value: (u) => (u.active ? 'Active' : 'Disabled'), filter: 'select' },
      ]} actions={(u: any) => <button onClick={() => setEditing(u)}>Edit</button>} />
      {editing && (
        <Modal title={editing.id ? `Edit ${editing.name}` : 'Add person'} onClose={() => setEditing(undefined)}>
          <Form submit="Save" onSubmit={async (_, v) => {
            await api(editing.id ? `/users/${editing.id}` : '/users', editing.id ? 'PUT' : 'POST', v);
            setEditing(undefined); reload();
          }}>
            {!editing.id && <Field label="Username"><input name="username" required maxLength={40} /></Field>}
            <Field label="Name"><input name="name" required maxLength={100} defaultValue={editing.name} /></Field>
            <div className="row">
              <Field label="Email"><input type="email" name="email" maxLength={120} defaultValue={editing.email} /></Field>
              <Field label="Role"><select name="role" defaultValue={editing.role}><Options items={ROLES} /></select></Field>
            </div>
            <Field label={editing.id ? 'New temporary password (leave empty to keep)' : 'Temporary password'}>
              <input type="password" name="password" minLength={8} required={!editing.id} autoComplete="new-password" /></Field>
            {editing.id && <label className="check"><input type="checkbox" name="active" defaultChecked={editing.active} disabled={editing.id === me.id} />Can sign in</label>}
            {editing.id === me.id && <input type="hidden" name="active" value="on" />}
          </Form>
        </Modal>
      )}
    </>
  );
}

export function Settings() {
  const { data, error } = useData('/shop/info');
  const { data: mail, reload } = useData('/mail');
  const [message, setMessage] = useState('');
  return (
    <>
      <PageHead title="Shop settings" sub="Shown on bills and the online store" />
      <ErrorText>{error}</ErrorText>
      {message && <p className="notice">{message}</p>}
      {data && (
        <section className="card">
          <Form submit="Save" onSubmit={async (_, v) => { await api('/settings', 'PUT', v); setMessage('Shop details saved.'); }}>
            <div className="row">
              <Field label="Shop name"><input name="shopName" required maxLength={60} defaultValue={data.shopName} /></Field>
              <Field label="Phone"><input name="phone" maxLength={40} defaultValue={data.phone} /></Field>
              <Field label="Email"><input type="email" name="email" maxLength={120} defaultValue={data.email} /></Field>
            </div>
            <Field label="Address"><input name="address" maxLength={200} defaultValue={data.address} /></Field>
            <Field label="Opening hours"><input name="openingHours" maxLength={120} defaultValue={data.openingHours} /></Field>
            <Field label="Text at the bottom of bills"><textarea name="billFooter" maxLength={300} defaultValue={data.billFooter} /></Field>
            <Field label="Warranty terms (product pages and warranty slips)"><textarea name="warrantyTerms" maxLength={500} defaultValue={data.warrantyTerms} /></Field>
            <h2>Home delivery and bank transfer</h2>
            <p className="muted">Customers can choose delivery once an account number and a WhatsApp number are filled in. Check them carefully: customers send money to this account.</p>
            <div className="row">
              <Field label="Bank"><input name="bankName" maxLength={80} defaultValue={data.bankName} /></Field>
              <Field label="Branch"><input name="bankBranch" maxLength={60} defaultValue={data.bankBranch} /></Field>
            </div>
            <div className="row">
              <Field label="Account name"><input name="accountName" maxLength={80} defaultValue={data.accountName} /></Field>
              <Field label="Account number"><input name="accountNumber" maxLength={40} defaultValue={data.accountNumber} /></Field>
            </div>
            <div className="row">
              <Field label="WhatsApp for slips (with country code)"><input name="whatsapp" maxLength={15} inputMode="numeric" placeholder="94771234567" defaultValue={data.whatsapp} /></Field>
              <Field label="Delivery fee (Rs)"><input type="number" name="deliveryFee" min="0" step="0.01" defaultValue={data.deliveryFee} /></Field>
            </div>
            <Field label="Delivery note"><textarea name="deliveryNote" maxLength={300} defaultValue={data.deliveryNote} /></Field>
          </Form>
        </section>
      )}
      <div className="card-head">
        <h2>Email delivery</h2>
        <button disabled={!mail?.configured} onClick={async () => {
          try { const r = await api('/mail/test', 'POST'); setMessage(r.status === 'sent' ? 'Test email sent.' : `Not sent: ${r.error}`); }
          catch (e: any) { setMessage(e.message); }
          reload();
        }}>Send me a test</button>
      </div>
      {mail && !mail.configured && <p className="muted">Email is off. Fill in the SMTP settings in <code>.env</code> and restart to switch it on.</p>}
      <DataTable rows={mail?.outbox as any[]} empty="No email has been queued." columns={[
        { label: 'Created', value: (m: any) => m.createdAt, render: (m: any) => formatDate(m.createdAt) },
        { label: 'To', value: (m: any) => m.toEmail },
        { label: 'Subject', value: (m: any) => m.subject },
        { label: 'Status', value: (m: any) => m.status, filter: 'select' },
      ]} />
    </>
  );
}

export function Audit() {
  const { data, error } = useData<any[]>('/audit');
  return (
    <>
      <PageHead title="Activity log" sub="The latest 1,000 recorded actions" />
      <ErrorText>{error}</ErrorText>
      <DataTable rows={data} exportName="activity-log" columns={[
        { label: 'When', value: (a) => a.createdAt, filter: 'date', render: (a) => `${formatDate(a.createdAt)} ${a.createdAt.slice(11, 16)}` },
        { label: 'Who', value: (a) => a.name ?? '—', filter: 'select' },
        { label: 'Action', value: (a) => a.action, filter: 'select' },
        { label: 'Detail', value: (a) => a.detail },
      ]} />
    </>
  );
}

export function Notifications({ data, reload }: { data: any; reload: () => void }) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all');
  const items = data?.items.filter((n: any) => filter === 'all' || (filter === 'unread' ? !n.readAt : n.kind === filter)) ?? [];
  const read = async (id?: number) => { await api('/notifications/read', 'POST', { id }); reload(); };
  return (
    <>
      <PageHead title="Notifications" sub="New online orders and stock warnings">
        <button onClick={() => read()}>Mark all read</button>
        <button onClick={async () => { await api('/notifications/read', 'DELETE'); reload(); }}>Clear read</button>
      </PageHead>
      <div className="tabs">
        {[['all', 'All'], ['unread', 'Unread'], ['order', 'Orders'], ['stock', 'Stock']].map(([key, label]) =>
          <button key={key} className={filter === key ? 'on' : ''} onClick={() => setFilter(key)}>{label}</button>)}
      </div>
      <section className="card">
        {!items.length && <Empty>Nothing here.</Empty>}
        <ul className="list">{items.map((n: any) => (
          <li key={n.id} className={n.readAt ? '' : 'unread'}>
            <button className="link" onClick={() => { if (!n.readAt) read(n.id); navigate(n.link); }}>
              <strong>{n.text}</strong><small>{formatDate(n.createdAt)} {n.createdAt.slice(11, 16)}</small></button>
          </li>
        ))}</ul>
      </section>
    </>
  );
}

export function Reviews() {
  const { data, error, reload } = useData<any[]>('/reviews');
  const set = async (id: number, status: 'published' | 'hidden') => {
    try { await api(`/reviews/${id}`, 'PUT', { status }); } catch (e: any) { alert(e.message); }
    reload();
  };
  const label = (s: string) => (s === 'pending' ? 'Waiting' : s === 'published' ? 'Published' : 'Hidden');
  return (
    <>
      <PageHead title="Reviews" sub="Customer reviews appear online after you publish them" />
      <ErrorText>{error}</ErrorText>
      <DataTable rows={data} empty="No reviews yet." columns={[
        { label: 'When', value: (r) => r.createdAt.slice(0, 10), filter: 'date', render: (r) => formatDate(r.createdAt) },
        { label: 'Item', value: (r) => r.product, filter: 'select' },
        { label: 'Rating', value: (r) => r.rating, render: (r) => '★'.repeat(r.rating) },
        { label: 'Review', value: (r) => r.comment, render: (r) => <>{r.comment}<small>{r.name}{r.verified ? ' · bought here' : ''}</small></> },
        { label: 'Status', value: (r) => label(r.status), filter: 'select' },
      ]} actions={(r: any) => <>
        {r.status !== 'published' && <button onClick={() => set(r.id, 'published')}>Publish</button>}
        {r.status !== 'hidden' && <button onClick={() => set(r.id, 'hidden')}>Hide</button>}
      </>} />
    </>
  );
}
