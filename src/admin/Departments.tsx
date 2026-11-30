import { useEffect, useState, type FormEvent } from 'react';
import { exportRows } from './report-tools';

type Role = { id: string; name: string };
type Department = Role & { status: 'Active' | 'Inactive'; roleIds?: string[]; description?: string };
type ApiFetch = (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: unknown; message?: string }>;
const path = '/admin/departments';
const endpoint = '/api' + path;

function readImport(content: string) {
  const text = content.replace(/^\uFEFF/, '').trim();
  if (text.startsWith('[')) return JSON.parse(text);
  const table = text.split(/\r?\n/).map(row => (row.match(/"(?:[^"]|"")*"|[^,]+/g) ?? [])
    .map(value => value.trim().replace(/^"|"$/g, '').replaceAll('""', '"')));
  const header = table.shift()?.map(value => value.toLowerCase()) ?? [];
  const name = header.indexOf('name');
  const status = header.indexOf('status');
  if (name < 0 || status < 0) throw new Error('Expected Name and Status columns.');
  return table.map(row => ({ name: row[name], status: row[status] }));
}

export function Departments({ apiFetch }: { apiFetch: ApiFetch }) {
  const [rows, setRows] = useState<Department[]>();
  const [roles, setRoles] = useState<Role[]>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const isNew = window.location.pathname === path + '/new';
  const id = window.location.pathname.match(/^\/admin\/departments\/([\w-]+)\/edit$/)?.[1];
  const formView = isNew || Boolean(id);
  const current = rows?.find(row => row.id === id);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const options = { signal: controller.signal };
        const results = await Promise.all([apiFetch(endpoint, options), ...(formView ? [apiFetch(endpoint + '/role-options', options)] : [])]);
        if (controller.signal.aborted) return;
        if (results.some(result => !result.success || !Array.isArray(result.data))) throw new Error();
        setRows(results[0].data as Department[]);
        if (formView) setRoles(results[1].data as Role[]);
      } catch { if (!controller.signal.aborted) setNotice('Could not load departments.'); }
    }
    void load();
    return () => controller.abort();
  }, [apiFetch, formView]);

  async function change(suffix: string, body: object) {
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch(endpoint + suffix, { method: 'POST', body: JSON.stringify(body) });
      if (!result.success || !Array.isArray(result.data)) throw new Error(result.message || 'Could not update departments.');
      setRows(result.data as Department[]);
      setSelected([]);
      setPendingDelete(undefined);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update departments.');
      return false;
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (await change('', { id, name: fields.get('name'), description: current?.description ?? '',
      status: fields.get('status') ?? 'Active', roleIds: fields.getAll('roles') })) window.location.assign(path);
  }

  const message = notice && <p role="status">{notice}</p>;
  const confirm = pendingDelete && <div className="admin-card admin-report-controls" role="group" aria-label="Confirm deletion">
    <span>Delete {pendingDelete.length} {pendingDelete.length === 1 ? 'department' : 'departments'}?</span>
    <button className="admin-btn admin-btn-danger" disabled={busy} onClick={async () => {
      if (await change('/bulk', { action: 'delete', ids: pendingDelete }) && formView) window.location.assign(path);
    }}>Confirm deletion</button>
    <button className="admin-btn" disabled={busy} onClick={() => setPendingDelete(undefined)}>Cancel</button>
  </div>;

  if (formView) return <>
    <a href={path}>← Back to departments</a>
    <h1 className="admin-page-title">{isNew ? 'New department' : 'Edit department'}</h1>
    <p>{isNew ? 'Create a department (e.g. Marketing, Admin) to organize your team.' : 'Update department details'}</p>
    {message}{confirm}
    {id && rows && !current && <p>Department not found.</p>}
    {rows && roles && (isNew || current) && <form onSubmit={submit}>
      <section className="admin-card admin-discount-form">
        <h2>Basic info</h2>
        <label htmlFor="department-name">Name *</label>
        <input id="department-name" name="name" className="admin-input" required maxLength={100} placeholder="Marketing" defaultValue={current?.name} />
        {current && <><label htmlFor="department-status">Status</label>
          <select id="department-status" name="status" className="admin-input" defaultValue={current.status}>
            <option>Active</option><option>Inactive</option>
          </select></>}
      </section>
      <section className="admin-card admin-discount-form">
        <h2>Roles &amp; permissions</h2>
        <p>Assign roles to this department. Hold Ctrl/Cmd to select multiple.</p>
        <label htmlFor="department-roles">Select roles</label>
        <select id="department-roles" name="roles" multiple className="admin-input" defaultValue={current?.roleIds ?? []}>
          {roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
        </select>
      </section>
      <div className="admin-report-controls">
        <button className="admin-btn" disabled={busy}>{isNew ? 'Create' : 'Save'}</button>
        <a href={path}>Cancel</a>
        {current && <button type="button" className="admin-btn admin-btn-danger" disabled={busy} onClick={() => setPendingDelete([current.id])}>Delete</button>}
      </div>
    </form>}
  </>;

  const shown = (rows ?? []).filter(row => (!status || row.status === status) && row.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const allSelected = shown.length > 0 && shown.every(row => selected.includes(row.id));
  return <>
    <h1 className="admin-page-title">Departments</h1>
    <p>Organize users by department (e.g. Marketing, Admin). Roles control which pages each user can access.</p>
    <div className="admin-card admin-report-controls">
      <a className="admin-btn" href={path + '/new'}>New department</a>
      <input className="admin-input" style={{ width: 'auto' }} type="search" placeholder="Search" aria-label="Search"
        value={query} onChange={event => setQuery(event.target.value)} />
      <select className="admin-input" style={{ width: 'auto' }} aria-label="Status" value={status}
        onChange={event => setStatus(event.target.value)}>
        <option value="">All statuses</option><option>Active</option><option>Inactive</option>
      </select>
      <button className="admin-btn" disabled={!shown.length} onClick={() => exportRows('departments', [['Name', 'Status'], ...shown.map(row => [row.name, row.status])])}>Export</button>
      <label>Import<input type="file" accept=".csv,.json" disabled={!rows || busy} onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
          if (file.size > 500000) throw new Error('The import file is too large.');
          await change('/import', { records: readImport(await file.text()) });
        } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not read the import file.'); }
      }} /></label>
    </div>
    {message}{confirm}
    {!!rows && <section className="admin-card">
      <div className="admin-report-controls">
        <span>{selected.length} selected</span>
        <button className="admin-btn" disabled={busy || !selected.length} onClick={() => void change('/bulk', { action: 'enable', ids: selected })}>Enable</button>
        <button className="admin-btn" disabled={busy || !selected.length} onClick={() => void change('/bulk', { action: 'disable', ids: selected })}>Disable</button>
        <button className="admin-btn" disabled={busy || !selected.length} onClick={() => setPendingDelete(selected)}>Delete selected</button>
        <button className="admin-btn" disabled={busy || !selected.length} onClick={() => { setSelected([]); setPendingDelete(undefined); }}>Clear selection</button>
      </div>
      {shown.length ? <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th><input type="checkbox" aria-label="Select all visible rows" checked={allSelected} disabled={busy} onChange={() => {
          const ids = shown.map(row => row.id);
          setSelected(current => allSelected ? current.filter(item => !ids.includes(item)) : [...new Set([...current, ...ids])]);
        }} /></th><th>Name</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{shown.map(row => <tr key={row.id}>
          <td><input type="checkbox" aria-label={'Select ' + row.name} checked={selected.includes(row.id)} disabled={busy}
            onChange={() => setSelected(current => current.includes(row.id) ? current.filter(item => item !== row.id) : [...current, row.id])} /></td>
          <td>{row.name}</td><td><span className={row.status === 'Active' ? 'admin-chip green' : 'admin-chip'}>{row.status}</span></td>
          <td><details><summary>Actions</summary><a href={path + '/' + row.id + '/edit'}>Edit</a>{' '}
            <button className="admin-btn admin-btn-danger" disabled={busy} onClick={() => setPendingDelete([row.id])}>Delete</button>
          </details></td>
        </tr>)}</tbody>
      </table></div> : <>
        <h2>No departments found</h2>
        <p>Create departments like Marketing, Admin to organize your team.</p>
        <a className="admin-btn" href={path + '/new'}>New department</a>
      </>}
    </section>}
    {!rows && !notice && <p role="status">Loading…</p>}
  </>;
}
