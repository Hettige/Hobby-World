import nodemailer from 'nodemailer';
import { config } from './config.ts';
import { db } from './db.ts';
import { saleInvoice } from './invoice.ts';

type Send = (mail: { from: string; to: string; subject: string; text: string; html: string; attachments?: { filename: string; content: Buffer }[] }) => Promise<unknown>;

let send: Send | null = null;
/** Replaced by the tests so that nothing leaves the machine. */
export const setSender = (s: Send) => { send = s; };

function transport(): Send {
  const { host, port, user, password } = config.smtp;
  const smtp = nodemailer.createTransport({ host, port, secure: port === 465, auth: user ? { user, pass: password } : undefined });
  return (mail) => smtp.sendMail(mail);
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const html = (body: string, url: string) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #dde3f0">
  <div style="background:#1a0d0f;color:#fff;padding:18px 24px;font-size:18px;border-bottom:4px solid #d9a520">Hobby World</div>
  <div style="padding:24px;color:#0f172a"><p>${escape(body)}</p>
    <p><a href="${escape(url)}" style="background:#8c1c13;color:#fff;padding:10px 18px;text-decoration:none;border-radius:6px">Open Hobby World</a></p>
    <p style="color:#64748b;font-size:12px">Sent by Hobby World.</p></div></div>`;

let busy = false;
/** Sends queued mail, giving up on a message after three attempts. */
export async function processOutbox() {
  if (busy || !config.smtp.host) return;
  busy = true;
  try {
    send ??= transport();
    const queued = await db.all(`SELECT id, to_email AS toEmail, subject, body, link, attempts, sale_id AS saleId FROM email_outbox
      WHERE status='queued' ORDER BY id LIMIT 20`);
    for (const m of queued) {
      const url = config.appUrl + m.link;
      try {
        const attachments = m.saleId ? [await saleInvoice(m.saleId)] : undefined;
        await send({ from: config.smtp.from, to: m.toEmail, subject: m.subject, text: `${m.body}\n\n${url}`, html: html(m.body, url), attachments });
        await db.run(`UPDATE email_outbox SET status='sent', sent_at=NOW(), attempts=attempts+1, error='' WHERE id=?`, [m.id]);
      } catch (e: any) {
        await db.run('UPDATE email_outbox SET attempts=attempts+1, status=?, error=? WHERE id=?',
          [m.attempts >= 2 ? 'failed' : 'queued', String(e.message).slice(0, 300), m.id]);
      }
    }
  } finally {
    busy = false;
  }
}
