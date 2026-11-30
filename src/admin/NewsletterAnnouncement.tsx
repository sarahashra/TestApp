import { useEffect, useState, type FormEvent } from 'react';

type Result = { success: boolean; message?: string; data?: unknown };
type Props = {
  apiFetch: (url: string, options?: RequestInit) => Promise<Result>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
type Setup = { configured: boolean; count: number };
const endpoint = '/api/admin/subscribers/announcement';

export function NewsletterAnnouncement({ apiFetch, open: controlledOpen, onOpenChange }: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [setup, setSetup] = useState<Setup>();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sendId, setSendId] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (result.success && result.data) setSetup(result.data as Setup);
      else setNotice('Could not load newsletter settings.');
    }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load newsletter settings.'); });
    return () => controller.abort();
  }, [open, apiFetch]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!setup?.configured || !setup.count) return;
    setNotice('');
    if (!confirm) {
      if (!sendId) setSendId(crypto.randomUUID());
      setConfirm(true);
      return;
    }
    setBusy(true);
    try {
      const result = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify({ subject, message, count: setup.count, sendId }) });
      if (!result.success) throw new Error(result.message || 'Could not send the announcement.');
      const { accepted } = result.data as { accepted: number };
      setOpen(false);
      setSubject('');
      setMessage('');
      setSendId('');
      setConfirm(false);
      setNotice('Email provider accepted ' + accepted + ' messages.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not send the announcement.');
    } finally { setBusy(false); }
  }

  if (controlledOpen !== undefined && !open && !notice) return null;

  return <section className="admin-card" style={{ marginBottom: 16 }}>
    {controlledOpen === undefined && !open && <button className="admin-btn" type="button" onClick={() => { setSetup(undefined); setNotice(''); setOpen(true); }}>Send announcement</button>}
    {open && <form className="admin-discount-form" onSubmit={submit}>
      <h2>Send announcement</h2>
      {setup && <p>{setup.count} subscribed recipients</p>}
      {setup && !setup.configured && <p>Email sending is unavailable until a sender and public storefront URL are configured.</p>}
      <label>Subject<input className="admin-input" required maxLength={150} value={subject} readOnly={confirm}
        onChange={event => { setSubject(event.target.value); setSendId(''); }} /></label>
      <label>Message<textarea className="admin-input" required rows={6} maxLength={10000} value={message} readOnly={confirm}
        onChange={event => { setMessage(event.target.value); setSendId(''); }} /></label>
      {confirm && <p>Send this announcement to all {setup?.count} subscribed recipients?</p>}
      <div className="admin-report-controls">
        <button className="admin-btn" disabled={busy || !setup?.configured || !setup.count}>{confirm ? 'Confirm send' : 'Review announcement'}</button>
        <button className="admin-btn" type="button" disabled={busy} onClick={() => {
          if (confirm) setConfirm(false);
          else setOpen(false);
        }}>{confirm ? 'Back' : 'Cancel'}</button>
      </div>
    </form>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
