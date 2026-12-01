import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ImagePlus, Send, X } from 'lucide-react';
import './ai-chats.css';

const endpoint = '/api/admin/ai-chats';
const filters = [
  ['all', 'All'], ['needs-reply', 'Needs reply'], ['active', 'Active'], ['closed', 'Closed'],
] as const;
type Filter = typeof filters[number][0];
type Status = Exclude<Filter, 'all'>;
type Role = 'customer' | 'user' | 'assistant' | 'admin';
type Customer = { name?: string; email?: string; phone?: string };
type Card = { id: string; name: string | { en: string; ar: string }; image?: string; productUrl: string };
type Message = { id?: string; role: Role; content: string; timestamp: string; imageUrl?: string; agentName?: string; productCards?: Card[] };
type Summary = {
  id: string; createdAt: string; updatedAt: string; customer?: Customer; status: Status;
  messageCount: number; lastMessage: Pick<Message, 'role' | 'content'> | null;
};
type Chat = Pick<Summary, 'id' | 'createdAt' | 'updatedAt' | 'customer' | 'status'> & {
  locale: 'en' | 'ar'; closed: boolean; closedBy?: string; agentJoined?: boolean; messages: Message[];
};
type Insight = { text: string; count: number };
type Inbox = {
  sessions: Summary[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  insights: { analyzedSessions: number; userMessages: number; questionsFound: number; questions: Insight[]; words: Insight[] };
};
type ApiFetch = (path: string, options?: RequestInit) => Promise<{ success: boolean; data?: unknown; message?: string }>;

const statuses: Record<Status, string> = { 'needs-reply': 'Needs reply', active: 'Active', closed: 'Closed' };
const roles: Record<Role, string> = { assistant: 'Assistant', customer: 'Customer', user: 'Customer', admin: 'Admin' };
const format = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
});
const dateLabel = (value: string) => value && Number.isFinite(Date.parse(value))
  ? format.format(new Date(value)).replace(/\b(am|pm)\b/gi, period => period.toUpperCase()) : '—';
const chatPath = (id: string) => endpoint + '/' + encodeURIComponent(id);
const safeUrl = (value?: string) => value && (/^\/(?!\/)[^\s\\]*$/.test(value) || /^https?:\/\/[^\s\\]+$/i.test(value)) ? value : undefined;

function CustomerInfo({ customer }: { customer?: Customer }) {
  if (!customer?.name && !customer?.email && !customer?.phone) return <>—</>;
  return <div className="ai-chat-customer">
    {customer.name && <strong>{customer.name}</strong>}
    {customer.email && <span>{customer.email}</span>}
    {customer.phone && <span>{customer.phone}</span>}
  </div>;
}

function Insights({ data }: { data: Inbox['insights'] }) {
  const stats = [
    ['Analyzed sessions', data.analyzedSessions], ['User messages', data.userMessages], ['Questions found', data.questionsFound],
  ] as const;
  return <section className="admin-card ai-chat-insights" aria-labelledby="ai-chat-insights">
    <h3 id="ai-chat-insights">Customer question &amp; word insights</h3>
    <p>Automatically highlights repeated customer questions and frequently used words from recent chat sessions.</p>
    <div className="ai-chat-insight-stats">
      {stats.map(([name, count]) => <div key={name}><h3>{name}</h3><p>{count}</p></div>)}
    </div>
    {data.questions.length + data.words.length === 0
      ? <p className="ai-chat-insights-empty">Not enough chat messages yet to calculate insights.</p>
      : <div className="ai-chat-breakdown">
        <div>
          <h3>Most asked questions</h3>
          {data.questions.length ? <ol>{data.questions.map(({text, count}) =>
            <li key={text}><span dir="auto">{text}</span><small>{count}x</small></li>)}</ol> : <p>No questions found.</p>}
        </div>
        <div>
          <h3>Common words</h3>
          <div className="ai-chat-words">{data.words.map(({text, count}) => <span key={text} dir="auto">{text} <small>{count}</small></span>)}</div>
        </div>
      </div>}
  </section>;
}

function ChatDialog({ label, children, onClose, busy, compact = false }: {
  label: string; children: ReactNode; onClose: () => void; busy?: boolean; compact?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={ref} className={'ai-chat-dialog' + (compact ? ' ai-chat-confirm' : '')} aria-label={label}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="ai-chat-dialog-inner">{children}</div>
  </dialog>;
}

function Transcript({ chat }: { chat: Chat }) {
  const scroll = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  useEffect(() => {
    if (scroll.current && stickToBottom.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [chat.id, chat.messages.length]);
  return <div ref={scroll} className="ai-chat-transcript" aria-label="Messages" tabIndex={0}
    onScroll={event => {
      const box = event.currentTarget;
      stickToBottom.current = box.scrollHeight - box.clientHeight - box.scrollTop < 70;
    }}>
    {chat.messages.map((message, index) => {
      const image = safeUrl(message.imageUrl);
      return <article key={message.id ?? index} className={'ai-chat-message role-' + message.role}>
        <strong>{message.agentName || roles[message.role]}</strong>
        <p dir="auto">{message.content}</p>
        {image && <a href={image} target="_blank" rel="noreferrer"><img className="ai-chat-attachment" src={image} alt="Attached image" /></a>}
        {!!message.productCards?.length && <div className="ai-chat-products">
          {message.productCards.map(card => {
            const name = typeof card.name === 'string' ? card.name : (card.name[chat.locale] || card.name.en);
            const url = safeUrl(card.productUrl);
            const photo = safeUrl(card.image);
            return <div key={card.id} className="ai-chat-product">
              {photo && <img src={photo} alt={name} />}
              <div><strong>{name}</strong>{url && <a href={url} target="_blank" rel="noreferrer">{url}</a>}</div>
            </div>;
          })}
        </div>}
        <time dateTime={message.timestamp}>{dateLabel(message.timestamp)}</time>
      </article>;
    })}
  </div>;
}

export function AiChats({ apiFetch }: { apiFetch: ApiFetch }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [inbox, setInbox] = useState<Inbox>();
  const [refresh, setRefresh] = useState(0);
  const [listError, setListError] = useState('');
  const [selected, setSelected] = useState<string>();
  const [chat, setChat] = useState<Chat>();
  const [reply, setReply] = useState('');
  const [image, setImage] = useState('');
  const [deleting, setDeleting] = useState<Summary>();
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState('');
  const upload = useRef<HTMLInputElement>(null);
  const typingAt = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const load = async () => {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const params = new URLSearchParams({ status: filter, search: search.trim(), page: String(page) });
        const result = await apiFetch(endpoint + '?' + params, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!result.success || !result.data) throw new Error(result.message || 'Could not load chat sessions.');
        setInbox(result.data as Inbox);
        setListError('');
      } catch (error) {
        if (!controller.signal.aborted) setListError(error instanceof Error ? error.message : 'Could not load chat sessions.');
      } finally {
        pending = false;
      }
    };
    const initial = window.setTimeout(() => void load(), 160);
    const pulse = window.setInterval(() => { if (!document.hidden) void load(); }, 8000);
    const onVisible = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearTimeout(initial);
      window.clearInterval(pulse);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [apiFetch, filter, search, page, refresh]);

  useEffect(() => {
    if (!selected || busy) return;
    const controller = new AbortController();
    let pending = false;
    const load = async () => {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const result = await apiFetch(chatPath(selected), { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!result.success || !result.data) throw new Error(result.message || 'Could not load the conversation.');
        setChat(result.data as Chat);
      } catch (error) {
        if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : 'Could not load the conversation.');
      } finally {
        pending = false;
      }
    };
    void load();
    const pulse = window.setInterval(() => { if (!document.hidden) void load(); }, 4000);
    return () => { controller.abort(); window.clearInterval(pulse); };
  }, [apiFetch, selected, busy]);

  function open(id: string) {
    setChat(undefined);
    setReply('');
    setImage('');
    setNotice('');
    setEnding(false);
    setSelected(id);
    typingAt.current = 0;
  }

  function close() {
    setSelected(undefined);
    setEnding(false);
    setNotice('');
  }

  async function act(url: string, method: string, body?: object) {
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      if (!result.success) throw new Error(result.message || 'Could not complete the action.');
      setRefresh(value => value + 1);
      return result;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not complete the action.');
    } finally {
      setBusy(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chat || chat.closed || busy || reading || (!reply.trim() && !image)) return;
    const result = await act(chatPath(chat.id) + '/reply?view=detail', 'POST', { message: reply, image });
    if (!result?.data) return;
    setChat(result.data as Chat);
    setReply('');
    setImage('');
    if (upload.current) upload.current.value = '';
  }

  function readImage(file?: File) {
    if (!file) return;
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
      setNotice('Choose a PNG, JPEG, GIF or WebP image up to 2 MB.');
      if (upload.current) upload.current.value = '';
      return;
    }
    setNotice('');
    setReading(true);
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result).replace(/^data:image\/jpg;/, 'data:image/jpeg;'));
    reader.onerror = () => setNotice('Could not read the image.');
    reader.onloadend = () => setReading(false);
    reader.readAsDataURL(file);
  }

  function updateReply(value: string) {
    setReply(value);
    if (!chat || !value.trim() || Date.now() - typingAt.current < 3000) return;
    typingAt.current = Date.now();
    void apiFetch(chatPath(chat.id) + '/typing', { method: 'POST' }).catch(() => {});
  }

  const pagination = inbox?.pagination;
  const shortId = selected && selected.length > 23 ? selected.slice(0, 23) + '…' : selected;
  return <section className="ai-chat-page">
    <header className="ai-chat-header">
      <h1 className="admin-page-title">AI Chat sessions</h1>
      <p>View conversations between customers and the AI assistant.</p>
    </header>
    {inbox && <Insights data={inbox.insights} />}
    <div className="admin-card ai-chat-list">
      <div className="ai-chat-filters">
        <div aria-label="Conversation status" className="ai-chat-filter-buttons">
          {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={value === filter}
            className={value === filter ? 'admin-btn' : 'ai-chat-secondary'}
            onClick={() => { setFilter(value); setPage(1); }}>{label}</button>)}
        </div>
        <input type="search" className="admin-input" placeholder="Search by name, email or phone…" aria-label="Search by name, email or phone"
          value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
      </div>
      {listError && <p className="ai-chat-error" role="alert">{listError}</p>}
      <div className="admin-table-wrap ai-chat-table-wrap">
        <table className="admin-table ai-chat-table">
          <thead><tr><th>Date</th><th>Last message</th><th>Messages</th><th>Customer</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {!inbox?.sessions.length && <tr><td colSpan={6}>{inbox ? 'No chat sessions yet' : listError ? 'Chat sessions are unavailable.' : 'Loading chat sessions…'}</td></tr>}
            {inbox?.sessions.map(row => <tr key={row.id}>
              <td><time dateTime={row.createdAt}>{dateLabel(row.createdAt)}</time></td>
              <td className="ai-chat-last">
                {row.lastMessage ? <div title={row.lastMessage.content}><strong>{roles[row.lastMessage.role]}:</strong>{' '}
                  <span dir="auto">{row.lastMessage.content}</span></div> : '—'}
              </td>
              <td>{row.messageCount}</td>
              <td><CustomerInfo customer={row.customer} /></td>
              <td><span className={'ai-chat-status ' + row.status}>{statuses[row.status]}</span></td>
              <td><div className="ai-chat-actions">
                <button type="button" className="ai-chat-secondary" onClick={() => open(row.id)}>View conversation</button>
                <button type="button" className="ai-chat-secondary ai-chat-delete-btn" onClick={() => { setNotice(''); setDeleting(row); }}>Delete session</button>
              </div></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {pagination && pagination.totalPages > 1 && <nav className="ai-chat-pagination" aria-label="Chat pages">
        <button className="ai-chat-secondary" disabled={pagination.page <= 1} onClick={() => setPage(pagination.page - 1)}>Prev</button>
        <span>Page {pagination.page} of {pagination.totalPages}</span>
        <button className="ai-chat-secondary" disabled={pagination.page >= pagination.totalPages} onClick={() => setPage(pagination.page + 1)}>Next</button>
      </nav>}
    </div>
    {selected && <ChatDialog label="View conversation" onClose={close} busy={busy || reading}>
      <header className="ai-chat-dialog-heading"><h2>View conversation — {shortId}</h2>
        <button className="ai-chat-secondary" disabled={busy || reading} onClick={close}>Close</button></header>
      {!chat && !notice && <p role="status">Loading conversation…</p>}
      {notice && <p className="ai-chat-error" role="alert">{notice}</p>}
      {chat && <>
        {chat.closedBy === 'auto' && <p className="ai-chat-closed-note">This conversation was closed automatically after a period of inactivity. The assistant will handle any new messages from this customer.</p>}
        {(chat.customer?.name || chat.customer?.email || chat.customer?.phone) && <CustomerInfo customer={chat.customer} />}
        <Transcript chat={chat} />
        {chat.closed ? <p className="ai-chat-closed-footer">This chat is closed — the customer is no longer connected, so replies are disabled.</p> :
          <form className="ai-chat-reply-form" onSubmit={send}>
            <label htmlFor="ai-chat-reply">Reply to customer</label>
            <textarea id="ai-chat-reply" className="admin-textarea" placeholder="Write a reply…" rows={3} maxLength={2000}
              dir="auto" value={reply} disabled={busy || ending} onChange={event => updateReply(event.target.value)} />
            {image && <div className="ai-chat-draft-image">
              <img src={image} alt="Image preview" />
              <button type="button" className="ai-chat-secondary" aria-label="Remove image" disabled={busy}
                onClick={() => { setImage(''); if (upload.current) upload.current.value = ''; }}><X size={16} /></button>
            </div>}
            <div className="ai-chat-reply-actions">
              <button type="button" className="ai-chat-secondary" disabled={busy || reading || ending} onClick={() => upload.current?.click()}>
                <ImagePlus size={16} /> Attach image
              </button>
              <input type="file" hidden ref={upload} accept="image/png,image/jpeg,image/gif,image/webp" onChange={event => readImage(event.target.files?.[0])} />
              <button className="admin-btn" disabled={busy || reading || ending || (!reply.trim() && !image)}><Send size={16} /> Send reply</button>
              <button type="button" className="ai-chat-secondary ai-chat-delete" disabled={busy || reading || ending}
                onClick={() => setEnding(true)}>End chat</button>
            </div>
            {ending && <div className="ai-chat-end-confirm">
              <p>End this conversation?</p>
              <button type="button" className="ai-chat-secondary" disabled={busy} onClick={() => setEnding(false)}>Cancel</button>
              <button type="button" className="ai-chat-danger" disabled={busy} onClick={async () => {
                const result = await act(chatPath(chat.id) + '/end', 'POST');
                if (result?.data) { setChat(result.data as Chat); setEnding(false); }
              }}>End chat</button>
            </div>}
          </form>}
      </>}
    </ChatDialog>}
    {deleting && <ChatDialog label="Delete session" onClose={() => setDeleting(undefined)} busy={busy} compact>
      <header className="ai-chat-dialog-heading"><h2>Delete session</h2></header>
      <p>Delete this chat session and all its messages?</p>
      {notice && <p className="ai-chat-error" role="alert">{notice}</p>}
      <div className="ai-chat-reply-actions">
        <button type="button" className="ai-chat-secondary" disabled={busy} onClick={() => setDeleting(undefined)}>Cancel</button>
        <button type="button" className="ai-chat-danger" disabled={busy} onClick={async () => {
          const result = await act(chatPath(deleting.id), 'DELETE');
          if (result) setDeleting(undefined);
        }}>Delete session</button>
      </div>
    </ChatDialog>}
  </section>;
}
