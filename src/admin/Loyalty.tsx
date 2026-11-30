import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ReportMetrics } from './Reports';

type ApiFetch = (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: unknown; message?: string }>;
type Account = { id: string; name: string; email: string; balance: number; transactions: { _id: string; points: number; description: string; createdAt: string }[] };
type Candidate = { id: string; number: string; name: string; email: string; phone: string; items: number; total: number; date: string };
type Invitation = { token: string; orderId: string; name: string; expiresAt: string; status: string };
type Submission = { id: string; name: string; phone: string; email: string; product: string; rating: number; feedback: string;
  orderId: string; orderNumber: string; verified: boolean; status: string; reward?: { code?: string; points?: number };
  emailStatus?: 'sent' | 'failed' | 'unconfigured' | 'expired'; notes: string; createdAt: string };
type Settings = {
  type: 'fixed' | 'percentage' | 'points'; amount: number; minimum: number; validity: number; usageLimit: number; maximum: number;
  prefix: string; expiry: number; allowMultiple: boolean; completed: boolean; completedMode: 'order' | 'spent';
  completedPoints: number; repeat: boolean; repeatOrders: number; repeatPoints: number; referrals: boolean; referralPoints: number;
};
type Data = { settings: Settings; accounts: Account[]; candidates: Candidate[]; invitations: Invitation[];
  submissions: Submission[]; referrals: { id: string; name: string; status: string; date: string }[] };
const path = '/api/admin/loyalty';
const tabs = ['Submissions', 'Invitations', 'Customers', 'Transactions', 'Reward settings', 'Referrals'] as const;
const date = (value?: string) => value ? new Date(value).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' }) : '—';
const orderLink = (id: string, number: string) => <a href={'/admin/orders/' + encodeURIComponent(id)}>#{number}</a>;
const invitationLink = (token: string) => new URL('/en/feedback/' + token, window.location.origin).href;
const searchMatch = (query: string, ...values: string[]) => values.some(value => value?.toLowerCase().includes(query.trim().toLowerCase()));

function Table({ headings, children }: { headings: React.ReactNode[]; children: React.ReactNode }) {
  return <div className="admin-table-wrap"><table className="admin-table">
    <thead><tr>{headings.map((heading, index) => <th key={index}>{heading}</th>)}</tr></thead>
    <tbody>{children || <tr><td colSpan={headings.length}>No records found.</td></tr>}</tbody>
  </table></div>;
}

export function Loyalty({ apiFetch }: { apiFetch: ApiFetch }) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Submissions');
  const [data, setData] = useState<Data>();
  const [draft, setDraft] = useState<Settings>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState('');
  const [rating, setRating] = useState('');
  const [verified, setVerified] = useState('');
  const [target, setTarget] = useState('');
  const [selection, setSelection] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [expiry, setExpiry] = useState<number>();

  const load = useCallback(async (signal?: AbortSignal) => {
    const result = await apiFetch(path + '/overview', { signal });
    if (signal?.aborted) return;
    if (!result.success || !result.data) throw new Error('Could not load loyalty data.');
    const overview = result.data as Data;
    setData(overview);
    setDraft(overview.settings);
  }, [apiFetch]);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch(error => { if (!controller.signal.aborted) setNotice(error.message); });
    return () => controller.abort();
  }, [load]);

  async function update(suffix: string, method: string, body: object) {
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch(path + suffix, { method, body: JSON.stringify(body) });
      if (!result.success) throw new Error(result.message || 'Could not save the changes.');
      await load();
      setNotice('Saved.');
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save the changes.');
      return false;
    } finally { setBusy(false); }
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setNotice('Copied.'); }
    catch { setNotice('Could not copy automatically.'); }
  }
  function selectTab(next: (typeof tabs)[number]) {
    setTab(next); setQuery(''); setApplied(''); setPage(1); setNotice('');
  }
  function applySearch(event: FormEvent) {
    event.preventDefault(); setApplied(query); setPage(1);
  }
  const search = (placeholder: string) => <input className="admin-input" type="search" placeholder={placeholder} aria-label={placeholder}
    value={query} onChange={event => setQuery(event.target.value)} />;
  const submissions = data?.submissions.filter(row => (!status || row.status === status) && (!rating || row.rating === Number(rating)) &&
    (!verified || row.verified === (verified === 'verified')) && searchMatch(applied, row.name, row.email, row.phone, row.product, row.feedback)) ?? [];
  const candidates = data?.candidates.filter(row => (!target || row.items > 1) && searchMatch(applied, row.name, row.email, row.phone)) ?? [];
  const count = candidates.length;
  const currentPage = Math.min(page, Math.max(1, Math.ceil(count / 20)));
  const shown = candidates.slice((currentPage - 1) * 20, currentPage * 20);
  const allShown = shown.length > 0 && shown.every(row => selection.includes(row.id));
  const approved = data?.submissions.filter(row => row.status === 'approved').length ?? 0;
  const points = data?.accounts.flatMap(account => account.transactions).reduce((sum, row) => sum + Math.max(row.points, 0), 0) ?? 0;
  const transactions = data?.accounts.flatMap(account => account.transactions.map(row => ({ ...row, account })))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) ?? [];

  return <>
    <p>Invite customers, review verified feedback, and issue a reward once.</p>
    {data && <ReportMetrics rows={[
      ['Invitations', data.invitations.length], ['Submissions', data.submissions.length],
      ['Verified', data.submissions.filter(row => row.verified).length],
      ['Approval rate', (data.submissions.length ? Math.round(100 * approved / data.submissions.length) : 0) + '%'],
      ['Coupons issued', data.submissions.filter(row => row.reward?.code).length], ['Points issued', points],
    ]} />}
    <div role="tablist" aria-label="Loyalty" className="admin-report-controls">
      {tabs.map(item => <button type="button" role="tab" className="admin-btn" key={item} aria-selected={item === tab}
        aria-pressed={item === tab} onClick={() => selectTab(item)}>{item}</button>)}
    </div>
    {notice && <p role="status">{notice}</p>}
    {!data && !notice && <p role="status">Loading…</p>}
    {data && <div role="tabpanel" aria-label={tab}>
      {tab === 'Submissions' && <section className="admin-card">
        <p>Review submissions and approve or reject them. Issued coupon codes can be copied from the reward column.</p>
        <form className="admin-report-controls" onSubmit={applySearch}>
          <label>Status<select className="admin-input" value={status} onChange={event => setStatus(event.target.value)}>
            <option value="">All</option><option value="pending">Pending review</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
          </select></label>
          <label>Verified<select className="admin-input" value={verified} onChange={event => setVerified(event.target.value)}>
            <option value="">All</option><option value="verified">Verified</option><option value="unverified">Not verified</option>
          </select></label>
          <label>Rating<select className="admin-input" value={rating} onChange={event => setRating(event.target.value)}>
            <option value="">Rating</option>{[1,2,3,4,5].map(value => <option key={value}>{value}</option>)}
          </select></label>
          {search('Search')}<button className="admin-btn">Search</button>
        </form>
        <Table headings={['Customer','Product','Rating','Feedback','Order','Reward','Date','Internal notes']}>
          {submissions.length > 0 && submissions.map(row => <tr key={row.id}>
            <td>{row.name}<br />{row.phone}<br />{row.email}</td><td>{row.product}</td><td>{row.rating}★</td>
            <td>{row.feedback}<br />{row.verified ? 'Verified' : 'Not verified'}<br />
              <span className="admin-chip">{row.status === 'pending' ? 'Pending review' : row.status}</span></td>
            <td>{orderLink(row.orderId, row.orderNumber)}</td>
            <td>{row.reward?.code ? <><code>{row.reward.code}</code>{' '}
              <button className="admin-btn" onClick={() => void copy(row.reward!.code!)}>Copy code</button></> : row.reward?.points ? row.reward.points + ' points' : '—'}
              {row.reward && <div>
                {row.emailStatus === 'sent' ? 'Email accepted' : row.emailStatus === 'unconfigured' ? 'Email sender unavailable' :
                  row.emailStatus === 'expired' ? 'Retry window ended' : row.emailStatus === 'failed' ? 'Email failed' : 'Email pending'}
                {row.emailStatus !== 'sent' && row.emailStatus !== 'expired' && <button className="admin-btn" disabled={busy}
                  onClick={() => void update('/submissions/' + row.id, 'PATCH', { action: 'retry-email' })}>Retry email</button>}
              </div>}
            </td>
            <td>{date(row.createdAt)}</td>
            <td><form onSubmit={event => {
              event.preventDefault();
              const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
              void update('/submissions/' + row.id, 'PATCH', { action: submitter?.value || 'notes',
                notes: new FormData(event.currentTarget).get('notes') });
            }}>
              <textarea aria-label="Internal notes" className="admin-input" name="notes" defaultValue={row.notes} maxLength={1000} />
              <button className="admin-btn" value="approve" disabled={busy || row.status !== 'pending'}>Approve</button>{' '}
              <button className="admin-btn" value="reject" disabled={busy || row.status !== 'pending'}>Reject</button>{' '}
              <button className="admin-btn" value="notes" disabled={busy}>Save notes</button>
            </form></td>
          </tr>)}
        </Table>
      </section>}
      {tab === 'Invitations' && <>
        <section className="admin-card">
          <p>Select customers with delivered orders to generate feedback links.</p>
          <form className="admin-report-controls" onSubmit={applySearch}>
            {search('Search by name, email, or phone')}<button className="admin-btn">Search</button>
            <label>Who to target<select className="admin-input" value={target} onChange={event => { setTarget(event.target.value); setPage(1); }}>
              <option value="">All customers</option><option value="multiple">Bought more than 1 item</option>
            </select></label>
            <label>Expires in days<input className="admin-input" type="number" min={1} max={3650}
              value={expiry ?? data.settings.expiry} onChange={event => setExpiry(Number(event.target.value))} /></label>
            <button type="button" className="admin-btn" disabled={!count} onClick={() => setSelection(candidates.map(row => row.id))}>Select everyone</button>
            <button type="button" className="admin-btn" disabled={busy || !selection.length} onClick={async () => {
              if (await update('/invitations', 'POST', { ids: selection, expiry: expiry ?? data.settings.expiry })) setSelection([]);
            }}>Generate links</button>
          </form>
          <Table headings={[<input type="checkbox" aria-label="Select this page" checked={allShown} disabled={!shown.length} onChange={() => {
            const ids = shown.map(row => row.id);
            setSelection(previous => allShown ? previous.filter(id => !ids.includes(id)) : [...new Set([...previous, ...ids])]);
          }} />, 'Customer','Items bought','Their order','Total','Date','Feedback link']}>
            {shown.length > 0 && shown.map(row => {
              const invite = data.invitations.find(item => item.orderId === row.id && item.status === 'active');
              return <tr key={row.id}><td><input type="checkbox" aria-label={'Select ' + row.name} checked={selection.includes(row.id)}
                onChange={() => setSelection(values => values.includes(row.id) ? values.filter(id => id !== row.id) : [...values, row.id])} /></td>
                <td>{row.name}<br />{row.email || row.phone}</td><td>{row.items}</td><td>{orderLink(row.id, row.number)}</td>
                <td>{row.total.toFixed(2)} EGP</td><td>{date(row.date)}</td>
                <td>{invite ? <button className="admin-btn" onClick={() => void copy(invitationLink(invite.token))}>Copy link</button> : '—'}</td></tr>;
            })}
          </Table>
          <div className="admin-report-controls">
            <button className="admin-btn" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Prev</button>
            <button className="admin-btn" disabled={currentPage * 20 >= count} onClick={() => setPage(currentPage + 1)}>Next</button>
            <span>{selection.length} selected</span>
          </div>
        </section>
        <section className="admin-card"><h2>Links already created</h2>
          <Table headings={['Customer','Status','Expires','Feedback link']}>
            {data.invitations.length > 0 && data.invitations.map(row => <tr key={row.token}>
              <td>{row.name}</td><td>{row.status}</td><td>{date(row.expiresAt)}</td>
              <td><button className="admin-btn" onClick={() => void copy(invitationLink(row.token))}>Copy link</button></td>
            </tr>)}
          </Table>
        </section>
      </>}
      {tab === 'Customers' && <section className="admin-card">
        <Table headings={['Customer','Points','Date']}>{data.accounts.length > 0 && data.accounts.map(row => <tr key={row.id}>
          <td>{row.name || row.email}<br />{row.name && row.email}</td><td>{row.balance}</td><td>{date(row.transactions[0]?.createdAt)}</td>
        </tr>)}</Table>
      </section>}
      {tab === 'Transactions' && <section className="admin-card">
        <form className="admin-report-controls" onSubmit={async event => {
          event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
          if (await update('', 'POST', { id: fields.get('customer'), points: Number(fields.get('points')), reason: fields.get('reason') })) form.reset();
        }}>
          <label>Customer<select className="admin-input" required name="customer"><option value="">Select customer</option>
            {data.accounts.map(account => <option key={account.id} value={account.id}>{account.name || account.email}</option>)}</select></label>
          <label>Points<input className="admin-input" name="points" type="number" step={1} required /></label>
          <label>Description<input className="admin-input" name="reason" required maxLength={160} /></label>
          <button className="admin-btn" disabled={busy || !data.accounts.length}>Adjust points</button>
        </form>
        <Table headings={['Customer','Points','Status','Description','Date']}>
          {transactions.length > 0 && transactions.map(row => <tr key={row._id}>
            <td>{row.account.name || row.account.email}</td><td>{row.points}</td><td>Applied</td><td>{row.description}</td><td>{date(row.createdAt)}</td>
          </tr>)}
        </Table>
      </section>}
      {tab === 'Reward settings' && draft && <RewardSettings draft={draft} setDraft={setDraft} busy={busy}
        save={() => void update('/settings', 'PUT', draft)} />}
      {tab === 'Referrals' && <section className="admin-card">
        <Table headings={['Customer','Status','Date']}>{data.referrals.length > 0 && data.referrals.map(row =>
          <tr key={row.id}><td>{row.name}</td><td>{row.status}</td><td>{date(row.date)}</td></tr>)}</Table>
      </section>}
    </div>}
  </>;
}

function RewardSettings({ draft, setDraft, busy, save }: {
  draft: Settings; setDraft: (next: Settings) => void; busy: boolean; save: () => void;
}) {
  type Numeric = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
  type BooleanKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
  const numeric = (key: Numeric, label: string, min: number, step = 1) => <label>{label}<input className="admin-input"
    type="number" required min={min} step={step} value={draft[key]} onChange={event => setDraft({ ...draft, [key]: Number(event.target.value) })} /></label>;
  const checkbox = (key: BooleanKey, label: string) => <label><input type="checkbox" checked={draft[key]}
    onChange={event => setDraft({ ...draft, [key]: event.target.checked })} /> {label}</label>;
  return <form onSubmit={event => { event.preventDefault(); save(); }}>
    <section className="admin-card admin-discount-form">
      <h2>Feedback reward</h2><p>Issued and emailed after you approve a submission.</p>
      <label>Reward type<select className="admin-input" value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as Settings['type'] })}>
        <option value="fixed">Fixed amount</option><option value="percentage">Percentage</option><option value="points">Loyalty points</option>
      </select></label>
      {numeric('amount', draft.type === 'points' ? 'Points' : draft.type === 'fixed' ? 'Discount amount (EGP)' : 'Discount percentage', 1, draft.type === 'points' ? 1 : 0.01)}
      {draft.type !== 'points' && <>
        {numeric('minimum','Minimum order (EGP)',0,0.01)}
        {numeric('validity','Coupon validity (days)',1)}
        {numeric('usageLimit','Usage limit',1)}
        {numeric('maximum','Maximum discount (EGP)',0,0.01)}
        <label>Code prefix<input className="admin-input" required maxLength={16} value={draft.prefix}
          onChange={event => setDraft({ ...draft, prefix: event.target.value.toUpperCase() })} /></label>
      </>}
      {numeric('expiry','Invitation expiry (days)',1)}
      {checkbox('allowMultiple','Allow more than one reward for the same order and product')}
    </section>
    <section className="admin-card admin-discount-form">
      <h2>Points for completed orders</h2>
      <p>Points added when an order is completed. This is separate from the feedback coupon.</p>
      {checkbox('completed','Points for completed orders')}
      {draft.completed && <>
        <label>Points calculation<select className="admin-input" value={draft.completedMode}
          onChange={event => setDraft({ ...draft, completedMode: event.target.value as Settings['completedMode'] })}>
          <option value="order">Points per order</option><option value="spent">Points per amount spent</option>
        </select></label>
        {numeric('completedPoints',draft.completedMode === 'order' ? 'Points per order' : 'Points per EGP',0)}
      </>}
    </section>
    <section className="admin-card admin-discount-form">
      <h2>Repeat-purchase bonuses</h2><p>Extra points after a customer keeps several orders.</p>
      {checkbox('repeat','Repeat-purchase bonuses')}
      {draft.repeat && <>{numeric('repeatOrders','Orders per bonus',2)}{numeric('repeatPoints','Bonus points',0)}</>}
    </section>
    <section className="admin-card admin-discount-form">
      <h2>Referral rewards</h2><p>Reward the referrer when a customer who signs up through their link receives their first order.</p>
      {checkbox('referrals','Referral rewards')}
      {draft.referrals && numeric('referralPoints','Referral points',0)}
    </section>
    <button className="admin-btn" disabled={busy}>Save settings</button>
  </form>;
}
