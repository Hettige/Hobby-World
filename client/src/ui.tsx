import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { User } from '../../shared/constants.ts';

export const UserContext = createContext<{ user: User; refresh: () => void }>(null!);
export const useUser = () => useContext(UserContext).user;

export const formatDate = (s?: string | null) =>
  s ? new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const today = () => new Date().toLocaleDateString('en-CA');
export const Avatar = ({ name }: { name: string }) => (
  <span className="avatar" aria-hidden="true" style={{ background: `hsl(${([...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 60)} 62% 38%)` }}>
    {name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
  </span>
);
export const PageHead = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => (
  <header className="page-head">
    <div><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>
    <div className="actions">{children}</div>
  </header>
);
export const ErrorText = ({ children }: { children?: string }) => (children ? <p className="error" role="alert">{children}</p> : null);
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

export function Modal({ title, onClose, children, side }: { title: string; onClose: () => void; children: ReactNode; side?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
    ref.current!.querySelector<HTMLElement>('form input:not([type=hidden]), form select, form textarea')?.focus();
  }, []);
  return (
    <dialog ref={ref} className={side ? 'drawer' : 'modal'} onClose={onClose}>
      <div className="dialog-head"><h2>{title}</h2><button className="ghost" onClick={onClose} aria-label="Close">✕</button></div>
      {children}
    </dialog>
  );
}

/** A form that shows server errors and prevents double submission. */
export function Form({ onSubmit, children, submit, className }: {
  onSubmit: (data: FormData, values: Record<string, string>) => Promise<unknown>;
  children: ReactNode; submit: string; className?: string;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    if (file instanceof File && !file.name) data.delete('file');
    setBusy(true); setError('');
    try { await onSubmit(data, Object.fromEntries(data) as Record<string, string>); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={handle} className={className}>
      {children}
      <ErrorText>{error}</ErrorText>
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : submit}</button>
    </form>
  );
}

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}</label>
);
export const Options = ({ items }: { items: readonly string[] | Record<string, string> }) => (
  <>{(Array.isArray(items) ? items.map((v) => [v, v]) : Object.entries(items)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>
);
