import { useEffect, useState } from 'react';

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone: string;
  comment: string;
  read: boolean;
  createdAt: string;
}

interface Props {
  apiFetch: (url: string, options?: RequestInit) => Promise<{
    success: boolean;
    message?: string;
    data?: { messages: ContactMessage[] };
  }>;
  onUpdated: () => Promise<void>;
}

const endpoint = '/api/admin/contact';

export function ContactInbox({ apiFetch, onUpdated }: Props) {
  const [messages, setMessages] = useState<ContactMessage[]>();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (result.success && result.data) setMessages(result.data.messages);
      else setError(result.message || 'Could not load contact messages.');
    }).catch(() => { if (!controller.signal.aborted) setError('Could not load contact messages.'); });
    return () => controller.abort();
  }, [apiFetch]);

  async function setRead(message: ContactMessage) {
    setSaving(true);
    setError('');
    try {
      const read = !message.read;
      const response = await apiFetch(endpoint + '/' + encodeURIComponent(message.id), {
        method: 'PATCH',
        body: JSON.stringify({ read }),
      });
      if (!response.success) {
        setError(response.message || 'Could not update this message.');
        return;
      }
      setMessages(current => current?.map(entry => entry.id === message.id ? { ...entry, read } : entry));
      await onUpdated();
    } catch {
      setError('Could not update the inbox.');
    } finally {
      setSaving(false);
    }
  }

  const shown = messages?.filter(message => !unreadOnly || !message.read);

  return <section className="admin-card">
    <div className="admin-section-heading">
      <p>Messages submitted through the storefront contact form.</p>
      <label><input type="checkbox" checked={unreadOnly} onChange={event => setUnreadOnly(event.target.checked)} /> Unread only</label>
    </div>
    {error && <p role="alert">{error}</p>}
    {!messages && !error && <p>Loading messages…</p>}
    {shown?.length === 0 && <p className="admin-empty-state">{unreadOnly ? 'No unread messages.' : 'No contact messages yet.'}</p>}
    {!!shown?.length && <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Sender</th><th>Message</th><th>Received</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{shown.map(message => <tr key={message.id}>
          <td><strong>{message.name}</strong><br /><a href={'mailto:' + message.email}>{message.email}</a>
            {message.phone && <><br />{message.phone}</>}</td>
          <td style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', minWidth: 160 }}>{message.comment}</td>
          <td>{new Date(message.createdAt).toLocaleString()}</td>
          <td><span className={message.read ? 'admin-pill' : 'admin-pill active'}>{message.read ? 'Read' : 'Unread'}</span></td>
          <td><button className="admin-btn admin-btn-outline" type="button" disabled={saving}
            onClick={() => setRead(message)}>{message.read ? 'Mark unread' : 'Mark read'}</button></td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
