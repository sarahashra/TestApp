import { useEffect, useState, type FormEvent } from 'react';
import { Filter, MoreVertical, Plus } from 'lucide-react';
import { exportRows } from './report-tools';
import { ReportTable } from './Reports';
import { NewsletterAnnouncement } from './NewsletterAnnouncement';

const sections = {
  refunds: { title: 'Refunds', description: 'Review refund requests and completed refunds (including refunded line items).', fields: ['id', 'orderNumber', 'createdAt', 'customerName', 'status', 'type', 'amount'], columns: ['REFUND', 'ORDER', 'DATE', 'CUSTOMER', 'STATUS', 'TYPE', 'TOTAL'] },
  customers: { title: 'Customers', description: 'People who placed an order, in any status.', fields: ['name', 'email', 'phone', 'orders', 'spent', 'last'], columns: ['Name', 'Email', 'Phone', 'Orders', 'Spent (EGP)', 'Last order'] },
  users: { title: 'Users', description: 'Dashboard admins and customers who signed in on the storefront.', fields: ['name', 'email', 'type', 'departments', 'role'], columns: ['Name', 'Email', 'Type', 'Departments', 'Role'] },
  subscribers: { title: 'Newsletter subscribers', description: 'Emails collected from the storefront newsletter signup.', fields: ['email', 'created_at'], columns: ['Email', 'Subscribed at'] },
};

const refundDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Africa/Cairo',
});
const formatRefundDate = (value: unknown) => typeof value === 'string' && value
  ? refundDate.format(new Date(value)).replace(/\b(am|pm)\b/gi, period => period.toUpperCase())
  : '—';
const refundPillClass = (status: unknown) => 'admin-pill ' + String(status || '').toLowerCase().replace(/\s+/g, '-');

export type DirectorySection = keyof typeof sections;
export function isDirectorySection(value: string): value is DirectorySection {
  return Object.hasOwn(sections, value);
}
type Row = { id: string | number; departmentIds?: string[]; [key: string]: string | number | string[] | undefined };
type Props = {
  section: DirectorySection;
  apiFetch: (url: string, options?: RequestInit) => Promise<{ success: boolean; message?: string; data?: Row[] | { subscribers: Row[] } }>;
};

export function AdminDirectory({ section, apiFetch }: Props) {
  const [rows, setRows] = useState<Row[]>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [role, setRole] = useState('');
  const [selected, setSelected] = useState<(string | number)[]>([]);
  const [userAction, setUserAction] = useState<'customer' | 'admin' | 'assign'>();
  const [departments, setDepartments] = useState<Row[]>();
  const [sort, setSort] = useState('');
  const [editing, setEditing] = useState<Row | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [refundDraft, setRefundDraft] = useState({ status: '', orderId: '', customerId: '', from: '', to: '' });
  const [refundApplied, setRefundApplied] = useState({ status: '', orderId: '', customerId: '', from: '', to: '' });
  const [openRefundMenu, setOpenRefundMenu] = useState<string | number | null>(null);
  const [openUserMenu, setOpenUserMenu] = useState<string | number | null>(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const endpoint = '/api/admin/' + section;
  const config = sections[section];
  useEffect(() => {
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (!result.success || !result.data) throw new Error();
      setRows(Array.isArray(result.data) ? result.data : result.data.subscribers);
    }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load ' + config.title.toLowerCase() + '.'); });
    return () => controller.abort();
  }, [apiFetch, endpoint, config.title]);

  useEffect(() => {
    if (section !== 'users') return;
    const controller = new AbortController();
    apiFetch('/api/admin/departments', { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (!result.success || !Array.isArray(result.data)) throw new Error();
      setDepartments(result.data);
    }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load departments.'); });
    return () => controller.abort();
  }, [apiFetch, section]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form);
    setBusy(true);
    setNotice('');
    try {
      const payload = section === 'users' ? { ...data, action: userAction, id: editing?.id, departmentIds: form.getAll('departments') } :
        { ...data, amount: Number(data.amount) };
      const result = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      if (!result.success || !Array.isArray(result.data)) throw new Error(result.message || 'Could not save.');
      setRows(result.data);
      setEditing(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save.');
    } finally { setBusy(false); }
  }

  async function updateRefundStatus(id: string | number, status: string) {
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch(endpoint + '/' + encodeURIComponent(String(id)), {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!result.success || !Array.isArray(result.data)) throw new Error(result.message || 'Could not update refund.');
      setRows(result.data);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update refund.');
    } finally { setBusy(false); }
  }

  async function deleteSelectedUsers(ids: (string | number)[]) {
    if (!ids.length) return;
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch('/api/admin/users/bulk', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', ids }),
      });
      if (!result.success || !Array.isArray(result.data)) throw new Error(result.message || 'Could not delete selected users.');
      setRows(result.data);
      setSelected(current => current.filter(id => !ids.includes(id)));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not delete selected users.');
    } finally { setBusy(false); }
  }

  const options = section === 'users' ? ['Admin', 'Customer'] :
    section === 'refunds' ? ['Pending review', 'Approved', 'Rejected', 'Processing', 'Refunded'] : [];
  const visible = (rows ?? []).filter(row => {
    if (section === 'refunds') {
      const oq = refundApplied.orderId.trim().toLowerCase();
      const cq = refundApplied.customerId.trim().toLowerCase();
      const created = String(row.createdAt ?? '').slice(0, 10);
      return (!refundApplied.status || row.status === refundApplied.status) &&
        (!oq || String(row.orderId ?? '').toLowerCase().includes(oq) || String(row.orderNumber ?? '').toLowerCase().includes(oq)) &&
        (!cq || String(row.customerUserId ?? '').toLowerCase().includes(cq) || String(row.customerName ?? '').toLowerCase().includes(cq)) &&
        (!refundApplied.from || (created && created >= refundApplied.from)) &&
        (!refundApplied.to || (created && created <= refundApplied.to));
    }
    return (!filter || (row.type ?? row.status) === filter) &&
      (section !== 'users' || !role || row.role === role) &&
      config.fields.some(field => String(row[field] ?? '').toLowerCase().includes(query.trim().toLowerCase()));
  });
  if (sort) {
    const key = sort.startsWith('orders') ? 'orders' : 'spent';
    visible.sort((a, b) => (Number(a[key]) - Number(b[key])) * (sort.endsWith('desc') ? -1 : 1));
  }
  const cells = visible.map(row => config.fields.map(field => String(row[field] || (row[field] === 0 ? 0 : '—'))));
  const roles = [...new Set((rows ?? []).map(row => row.role).filter((value): value is string => typeof value === 'string'))];
  const allSelected = visible.length > 0 && visible.every(row => selected.includes(row.id));
  const openUser = (action: 'customer' | 'admin' | 'assign', row: Row = { id: '' }) => {
    setUserAction(action);
    setEditing(row);
    setNotice('');
  };
  if (section === 'refunds') {
    const refundExportRows = visible.map(row => [
      String(row.id ?? '').slice(-8),
      String(row.orderNumber || row.orderId || ''),
      formatRefundDate(row.createdAt),
      String(row.customerName || '—'),
      String(row.status || 'Refunded'),
      String(row.type || 'full'),
      typeof row.amount === 'number' ? row.amount.toFixed(2) + ' EGP' : String(row.amount || '0.00 EGP'),
    ]);
    return <div className="admin-refunds">
      <div className="admin-refunds-header">
        <div>
          <h1 className="admin-page-title">{config.title}</h1>
          <p>{config.description}</p>
        </div>
        <button type="button" className="admin-btn" disabled={!rows || busy}
          onClick={() => { setEditing({ id: '' }); setNotice(''); }}>
          <Plus size={15} /> Record refund
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {editing && <form key={String(editing.id)} className="admin-card admin-discount-form" onSubmit={submit}>
        <label>Order ID or number<input name="orderId" className="admin-input" required /></label>
        <label>Amount (EGP)<input name="amount" className="admin-input" type="number" min="0.01" step="0.01" required /></label>
        <label>Reason<textarea name="reason" className="admin-input" maxLength={500} required /></label>
        <div className="admin-report-controls">
          <button className="admin-btn" disabled={busy}>Save</button>
          <button className="admin-btn admin-btn-outline" type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
        </div>
      </form>}
      <section className="admin-card admin-refunds-card">
        <form className="admin-refunds-filters" onSubmit={event => { event.preventDefault(); setRefundApplied(refundDraft); }}>
          <span className="admin-refunds-filter-icon" aria-hidden="true"><Filter size={16} /></span>
          <select className="admin-select" aria-label="Status" value={refundDraft.status}
            onChange={e => setRefundDraft({ ...refundDraft, status: e.target.value })}>
            <option value="">All statuses</option>
            {options.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
          <label><span>Order ID</span>
            <input className="admin-input" type="text" placeholder="Full MongoDB id" value={refundDraft.orderId}
              onChange={e => setRefundDraft({ ...refundDraft, orderId: e.target.value })} />
          </label>
          <label><span>Customer user ID</span>
            <input className="admin-input" type="text" placeholder="Full MongoDB id" value={refundDraft.customerId}
              onChange={e => setRefundDraft({ ...refundDraft, customerId: e.target.value })} />
          </label>
          <label><span>Created from</span>
            <input className="admin-input" type="date" value={refundDraft.from}
              onChange={e => setRefundDraft({ ...refundDraft, from: e.target.value })} />
          </label>
          <label><span>Created to</span>
            <input className="admin-input" type="date" value={refundDraft.to}
              onChange={e => setRefundDraft({ ...refundDraft, to: e.target.value })} />
          </label>
          <button type="submit" className="admin-btn">Apply filters</button>
          <button type="button" className="admin-btn admin-btn-outline admin-refunds-export" disabled={!rows}
            onClick={() => exportRows(section, [config.columns, ...refundExportRows])}>Export</button>
        </form>
        {!rows && !notice && <p role="status" style={{ padding: '16px' }}>Loading…</p>}
        {rows && <div className="admin-table-wrap"><table className="admin-table admin-refunds-table">
          <thead><tr>{config.columns.map(column => <th key={column}>{column}</th>)}<th aria-label="Actions" /></tr></thead>
          <tbody>{visible.map(row => <tr key={row.id}>
            <td className="admin-mono">{String(row.id ?? '').slice(-8)}</td>
            <td className="admin-mono">{row.orderId
              ? <a href={'/admin/orders/' + encodeURIComponent(String(row.orderId))}>{String(row.orderNumber || String(row.orderId).slice(-8))}</a>
              : String(row.orderNumber || '—')}</td>
            <td>{formatRefundDate(row.createdAt)}</td>
            <td>{String(row.customerName || '—')}</td>
            <td><span className={refundPillClass(row.status)}>{String(row.status || 'Refunded')}</span></td>
            <td>{String(row.type || 'full')}</td>
            <td><strong>{typeof row.amount === 'number' ? row.amount.toFixed(2) + ' EGP' : String(row.amount || '—')}</strong></td>
            <td className="admin-refund-menu-cell">
              <button type="button" className="admin-refund-menu-btn" aria-label="Refund actions"
                aria-expanded={openRefundMenu === row.id}
                onClick={() => setOpenRefundMenu(current => current === row.id ? null : row.id)}>
                <MoreVertical size={15} />
              </button>
              {openRefundMenu === row.id && <div className="admin-refund-menu-popover">
                {row.orderId && <a href={'/admin/orders/' + encodeURIComponent(String(row.orderId))}>View order</a>}
                {options.map(option => (
                  <button key={option} type="button" disabled={busy || row.status === option}
                    onClick={() => { setOpenRefundMenu(null); void updateRefundStatus(row.id, option); }}>
                    Mark {option}
                  </button>
                ))}
              </div>}
            </td>
          </tr>)}
          {!visible.length && <tr><td colSpan={config.columns.length + 1}>No refunds recorded yet.</td></tr>}
          </tbody>
        </table></div>}
      </section>
    </div>;
  }

  if (section === 'users') {
    const userRoleLabel = (value: unknown) => {
      const raw = String(value || 'USER').trim().toUpperCase();
      return raw === 'CUSTOMER' ? 'USER' : raw;
    };
    const userForm = editing && <form key={String(editing.id) + (userAction ?? '')} className="admin-card admin-discount-form" onSubmit={submit}>
      <h2>{userAction === 'assign' ? 'Assign departments' : userAction === 'admin' ? 'New user' : 'Add customer'}</h2>
      {userAction === 'assign' ? <p>{String(editing.name || editing.email || '')}</p> : <>
        <label>Name<input name="name" className="admin-input" required maxLength={160} /></label>
        <label>Email<input name="email" className="admin-input" type="email" required maxLength={254} /></label>
        {userAction === 'admin' && <>
          <label>Password<input name="password" className="admin-input" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></label>
          <p>This account can sign in to the admin dashboard as an administrator.</p>
        </>}
      </>}
      <fieldset><legend>Departments</legend>
        {departments?.filter(row => row.status === 'Active' || editing.departmentIds?.includes(String(row.id))).map(row =>
          <label key={row.id}><input type="checkbox" name="departments" value={row.id}
            defaultChecked={editing.departmentIds?.includes(String(row.id))} /> {String(row.name ?? '')}</label>)}
        {!departments?.some(row => row.status === 'Active' || editing.departmentIds?.includes(String(row.id))) && <p>No departments available.</p>}
      </fieldset>
      <div className="admin-report-controls">
        <button className="admin-btn" disabled={busy}>Save</button>
        <button className="admin-btn admin-btn-outline" type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
      </div>
    </form>;

    return <div className="admin-users">
      <div className="admin-refunds-header">
        <div>
          <h1 className="admin-page-title">{config.title}</h1>
          <p>{config.description}</p>
        </div>
        <div className="admin-users-header-actions">
          <button type="button" className="admin-btn admin-btn-outline admin-refunds-export"
            disabled={!rows || !departments || busy} onClick={() => openUser('customer')}>Add customer</button>
          <button type="button" className="admin-btn"
            disabled={!rows || !departments || busy} onClick={() => openUser('admin')}>
            <Plus size={15} /> New user
          </button>
        </div>
      </div>
      {notice && <p role="status">{notice}</p>}
      {userForm}
      <section className="admin-card admin-users-card">
        <div className="admin-users-filter-box">
          <input className="admin-input" type="search" aria-label="Search users" placeholder="Search" value={query}
            onChange={e => setQuery(e.target.value)} />
          <select className="admin-select" aria-label="Filter by type" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All types</option>
            {options.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
          <select className="admin-select" aria-label="Filter by role" value={role} onChange={e => setRole(e.target.value)}>
            <option value="">All roles</option>
            {roles.map(value => <option key={value} value={value}>{userRoleLabel(value)}</option>)}
          </select>
          <button type="button" className="admin-btn admin-btn-outline admin-refunds-export" disabled={!rows}
            onClick={() => exportRows(section, [config.columns,
              ...cells.filter((_, index) => !selected.length || selected.includes(visible[index].id))])}>Export</button>
          <button type="button" className="admin-btn admin-btn-outline admin-refunds-export" disabled={!rows || !departments || busy}
            onClick={() => openUser('customer')}>Import</button>
        </div>
        <div className="admin-users-bulk">
          <span>{selected.length} selected</span>
          <button type="button" className="admin-btn admin-btn-outline admin-users-bulk-btn"
            disabled={!selected.length || busy} onClick={() => void deleteSelectedUsers(selected)}>Delete selected</button>
          <button type="button" className="admin-btn admin-btn-outline admin-users-bulk-btn"
            disabled={!selected.length} onClick={() => setSelected([])}>Clear selection</button>
        </div>
        {!rows && !notice && <p role="status" style={{ padding: '16px' }}>Loading…</p>}
        {rows && <div className="admin-table-wrap"><table className="admin-table admin-refunds-table">
          <thead><tr>
            <th style={{ width: 40 }}><input type="checkbox" aria-label="Select all visible rows" checked={allSelected} disabled={!visible.length}
              onChange={() => setSelected(current => allSelected
                ? current.filter(id => !visible.some(row => row.id === id))
                : [...new Set([...current, ...visible.map(row => row.id)])])} /></th>
            {config.columns.map(column => <th key={column}>{column.toUpperCase()}</th>)}
            <th style={{ textAlign: 'end' }}>ACTIONS</th>
          </tr></thead>
          <tbody>{visible.map(row => <tr key={row.id}>
            <td><input type="checkbox" aria-label={'Select ' + (row.name || row.email || 'user')} checked={selected.includes(row.id)}
              onChange={() => setSelected(current => current.includes(row.id) ? current.filter(id => id !== row.id) : [...current, row.id])} /></td>
            <td>{String(row.name || '—')}</td>
            <td>{String(row.email || '—')}</td>
            <td><span className="admin-pill confirmed">{String(row.type || 'Customer')}</span></td>
            <td>{String(row.departments || '—')}</td>
            <td><span className="admin-pill confirmed">{userRoleLabel(row.role)}</span></td>
            <td className="admin-refund-menu-cell">
              <button type="button" className="admin-refund-menu-btn" aria-label="User actions"
                aria-expanded={openUserMenu === row.id}
                onClick={() => setOpenUserMenu(current => current === row.id ? null : row.id)}>
                <MoreVertical size={15} />
              </button>
              {openUserMenu === row.id && <div className="admin-refund-menu-popover">
                <button type="button" disabled={!departments || busy}
                  onClick={() => { setOpenUserMenu(null); openUser('assign', row); }}>
                  Assign departments
                </button>
                <button type="button" disabled={busy}
                  onClick={() => { setOpenUserMenu(null); void deleteSelectedUsers([row.id]); }}>
                  Delete user
                </button>
              </div>}
            </td>
          </tr>)}
          {!visible.length && <tr><td colSpan={config.columns.length + 2}>No users found.</td></tr>}
          </tbody>
        </table></div>}
      </section>
    </div>;
  }

  if (section === 'subscribers') {
    const subscriberRows = visible.map(row => [
      String(row.email || '—'),
      formatRefundDate(row.created_at),
    ]);
    return <div className="admin-subscribers">
      <div className="admin-refunds-header">
        <div>
          <h1 className="admin-page-title">{config.title}</h1>
          <p>{config.description}</p>
        </div>
        <button type="button" className="admin-btn" onClick={() => setAnnouncementOpen(current => !current)}>
          Send announcement
        </button>
      </div>
      <NewsletterAnnouncement apiFetch={apiFetch} open={announcementOpen} onOpenChange={setAnnouncementOpen} />
      {notice && <p role="status">{notice}</p>}
      <section className="admin-card admin-users-card">
        <div className="admin-users-filter-box">
          <input className="admin-input" type="search" aria-label="Search subscribers" placeholder="Search" value={query}
            onChange={e => setQuery(e.target.value)} />
          <button type="button" className="admin-btn admin-btn-outline admin-refunds-export" disabled={!rows}
            onClick={() => exportRows(section, [config.columns, ...subscriberRows])}>Export</button>
        </div>
        {!rows && !notice && <p role="status" style={{ padding: '16px' }}>Loading…</p>}
        {rows && <div className="admin-table-wrap"><table className="admin-table admin-refunds-table admin-subscribers-table">
          <thead><tr>
            <th>EMAIL</th>
            <th>SUBSCRIBED AT</th>
          </tr></thead>
          <tbody>{visible.map(row => <tr key={row.id || String(row.email)}>
            <td>{String(row.email || '—')}</td>
            <td>{formatRefundDate(row.created_at)}</td>
          </tr>)}
          {!visible.length && <tr><td colSpan={2}>No subscribers found.</td></tr>}
          </tbody>
        </table></div>}
      </section>
    </div>;
  }

  return <>
    <h1 className="admin-page-title">{config.title}</h1><p>{config.description}</p>
    <div className="admin-card admin-report-controls">
      <label>Search<input className="admin-input" type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <label>Sort<select className="admin-input" value={sort} onChange={e => setSort(e.target.value)}>
        <option value="">Last order</option><option value="orders-desc">Orders high to low</option><option value="orders-asc">Orders low to high</option>
        <option value="spent-desc">Spent high to low</option><option value="spent-asc">Spent low to high</option></select></label>
      <button className="admin-btn admin-btn-outline" type="button" disabled={!rows} onClick={() => exportRows(section, [config.columns, ...cells])}>Export</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {!rows && !notice && <p role="status">Loading…</p>}
    {rows && <ReportTable title={config.title} columns={config.columns} rows={cells} />}
  </>;
}
