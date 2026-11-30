import { useEffect, useState, type FormEvent } from 'react';

type Role = { id: string; name: string; key: string; status: 'Active' | 'Inactive'; permissions: string[]; protected?: boolean };
type Group = [string, [string, string][]];
type ApiFetch = (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: unknown; message?: string }>;
const path = '/admin/roles';
const endpoint = '/api' + path;

export function Roles({ apiFetch }: { apiFetch: ApiFetch }) {
  const [roles, setRoles] = useState<Role[]>();
  const [groups, setGroups] = useState<Group[]>();
  const [name, setName] = useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const isNew = window.location.pathname === path + '/new';
  const id = window.location.pathname.match(/^\/admin\/roles\/([\w-]+)\/edit$/)?.[1];
  const form = isNew || Boolean(id);
  const current = roles?.find(role => role.id === id);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const options = { signal: controller.signal };
        const results = await Promise.all([apiFetch(endpoint, options),
          ...(form ? [apiFetch(endpoint + '/permissions', options)] : [])]);
        if (controller.signal.aborted) return;
        if (results.some(result => !result.success || !Array.isArray(result.data))) throw new Error();
        const records = results[0].data as Role[];
        setRoles(records);
        if (form) {
          setGroups(results[1].data as Group[]);
          const edit = records.find(role => role.id === id);
          setName(edit?.name ?? '');
          setPermissions(edit?.permissions ?? []);
        }
      } catch { if (!controller.signal.aborted) setNotice('Could not load roles.'); }
    }
    void load();
    return () => controller.abort();
  }, [apiFetch, form, id]);

  async function change(suffix: string, body: object) {
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch(endpoint + suffix, { method: 'POST', body: JSON.stringify(body) });
      if (!result.success || !Array.isArray(result.data)) throw new Error(result.message || 'Could not update roles.');
      setRoles(result.data as Role[]);
      setSelected([]);
      setDeleting(undefined);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update roles.');
      return false;
    } finally { setBusy(false); }
  }

  function toggle(ids: string[], checked: boolean) {
    setPermissions(values => checked ? [...new Set([...values, ...ids])] : values.filter(value => !ids.includes(value)));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await change('', { id, name, permissions })) window.location.assign(path);
  }

  const message = notice && <p role="status">{notice}</p>;
  const confirm = deleting && <div className="admin-card admin-report-controls" role="group" aria-label="Confirm role deletion">
    <span>Delete {deleting.length} {deleting.length === 1 ? 'role' : 'roles'}?</span>
    <button className="admin-btn admin-btn-danger" disabled={busy} onClick={async () => {
      if (await change('/bulk', { action: 'delete', ids: deleting }) && form) window.location.assign(path);
    }}>Confirm deletion</button>
    <button className="admin-btn" disabled={busy} onClick={() => setDeleting(undefined)}>Cancel</button>
  </div>;

  if (form) {
    const all = groups?.flatMap(([, entries]) => entries.map(([permission]) => permission)) ?? [];
    return <>
      <a href={path}>← Back to roles</a>
      <h1 className="admin-page-title">{isNew ? 'New role' : 'Edit role'}</h1>
      <p>{isNew ? 'Create a new role and assign permissions' : 'Update role name and permissions'}</p>
      {message}{confirm}
      {id && roles && !current && <p>Role not found.</p>}
      {roles && groups && (isNew || current) && <form onSubmit={submit}>
        <section className="admin-card admin-discount-form">
          <h2>Basic info</h2>
          <label htmlFor="admin-role-name">Role name *</label>
          <input className="admin-input" id="admin-role-name" value={name} required maxLength={100} placeholder="Store manager"
            onChange={event => setName(event.target.value)} />
        </section>
        <section className="admin-card">
          <h2>Permissions</h2>
          <label><input type="checkbox" checked={all.length > 0 && all.every(permission => permissions.includes(permission))}
            onChange={event => toggle(all, event.target.checked)} /> Select All</label>
          <p>Enables/Disables all Permissions for this role</p>
          <div className="admin-report-grid admin-permissions">
            {groups.map(([group, entries]) => <fieldset key={group}>
              <legend>{group}</legend>
              <label><input type="checkbox" checked={entries.every(([permission]) => permissions.includes(permission))}
                onChange={event => toggle(entries.map(([permission]) => permission), event.target.checked)} /> Select All</label>
              {entries.map(([permission, label]) => <label key={permission}>
                <input type="checkbox" checked={permissions.includes(permission)}
                  onChange={event => toggle([permission], event.target.checked)} /> {label}
              </label>)}
            </fieldset>)}
          </div>
        </section>
        <div className="admin-report-controls">
          <button className="admin-btn" disabled={busy}>{isNew ? 'Create' : 'Save'}</button>
          <a href={path}>Cancel</a>
          {current && !current.protected && <button type="button" className="admin-btn admin-btn-danger" disabled={busy}
            onClick={() => setDeleting([current.id])}>Delete</button>}
        </div>
      </form>}
    </>;
  }

  const search = query.trim().toLowerCase();
  const shown = (roles ?? []).filter(role => (!status || role.status === status) &&
    [role.name, role.key].some(value => value.toLowerCase().includes(search))).sort((a, b) => a.name.localeCompare(b.name));
  const allSelected = shown.length > 0 && shown.every(role => selected.includes(role.id));
  function download() {
    const data = shown.map(({ name, key, status, permissions }) => ({ name, key, status, permissions }));
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'roles.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <>
    <h1 className="admin-page-title">Roles &amp; permissions</h1>
    <p>Control which parts of the dashboard each role can access.</p>
    <div className="admin-card admin-report-controls">
      <a className="admin-btn" href={path + '/new'}>New role</a>
      <input className="admin-input" style={{ width: 'auto' }} type="search" placeholder="Search" aria-label="Search"
        value={query} onChange={event => setQuery(event.target.value)} />
      <select className="admin-input" style={{ width: 'auto' }} aria-label="Status" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">All statuses</option><option>Active</option><option>Inactive</option>
      </select>
      <button className="admin-btn" disabled={!shown.length} onClick={download}>Export</button>
      <label>Import<input type="file" accept=".json,application/json" disabled={!roles || busy} onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
          if (file.size > 500000) throw new Error();
          await change('/import', { records: JSON.parse(await file.text()) });
        } catch { setNotice('Choose a valid roles JSON file.'); }
      }} /></label>
    </div>
    {message}{confirm}
    {roles && <section className="admin-card">
      <div className="admin-report-controls">
        <span>{selected.length} selected</span>
        <button className="admin-btn" disabled={busy || !selected.length} onClick={() => void change('/bulk', { action: 'enable', ids: selected })}>Enable</button>
        <button className="admin-btn admin-btn-outline"
          disabled={busy || !selected.length}
          onClick={() => void change('/bulk', { action: 'disable', ids: selected })}>Disable</button>
        <button className="admin-btn admin-btn-danger"
          disabled={busy || !selected.length}
          onClick={() => setDeleting(selected)}>Delete selected</button>
        <button className="admin-btn admin-btn-outline" disabled={busy || !selected.length} onClick={() => { setSelected([]); setDeleting(undefined); }}>Clear selection</button>
      </div>
      {shown.length ? <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th><input type="checkbox" aria-label="Select all visible rows" checked={allSelected} disabled={busy} onChange={() => {
          const ids = shown.map(role => role.id);
          setSelected(values => allSelected ? values.filter(value => !ids.includes(value)) : [...new Set([...values, ...ids])]);
        }} /></th><th>Role name</th><th>Key</th><th>Status</th><th>Permissions</th><th>Actions</th></tr></thead>
        <tbody>{shown.map(role => <tr key={role.id}>
          <td><input type="checkbox" aria-label={'Select ' + role.name} checked={selected.includes(role.id)} disabled={busy}
            onChange={() => setSelected(values => values.includes(role.id) ? values.filter(value => value !== role.id) : [...values, role.id])} /></td>
          <td>{role.name}</td><td><code>{role.key}</code></td><td><span className={role.status === 'Active' ? 'admin-chip green' : 'admin-chip'}>{role.status}</span></td>
          <td>{role.permissions.length}</td><td><details><summary>Actions</summary><a href={path + '/' + role.id + '/edit'}>Edit</a>{' '}
            {!role.protected && <button className="admin-btn admin-btn-danger" disabled={busy} onClick={() => setDeleting([role.id])}>Delete</button>}
          </details></td>
        </tr>)}</tbody>
      </table></div> : <><h2>No roles found</h2><p>Create your first role to get started</p><a className="admin-btn" href={path + '/new'}>New role</a></>}
    </section>}
    {!roles && !notice && <p role="status">Loading…</p>}
  </>;
}
