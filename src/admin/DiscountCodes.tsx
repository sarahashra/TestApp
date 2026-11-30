import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MoreVertical } from 'lucide-react';
import { exportDiscountCodes, importDiscountCodes, type DiscountCode } from './discount-code-files';
import './promo-modal.css';
import './discount-codes.css';

type ApiFetch = (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: DiscountCode[]; message?: string }>;
const endpoint = '/api/admin/discount-codes';
const formatDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric',
});
const dateLabel = (value: string) => value && Number.isFinite(Date.parse(value)) ? formatDate.format(new Date(value)) : '—';
type Inputs = Omit<DiscountCode, 'usedCount' | 'createdAt' | 'updatedAt'>;

function DiscountForm({ entry, busy, error, onClose, onSave }: {
  entry: DiscountCode | null; busy: boolean; error: string;
  onClose: () => void; onSave: (input: Inputs) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState(entry?.type ?? 'PERCENT');
  const value = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => { if (error && dialog.current) dialog.current.scrollTop = 0; }, [error]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const number = (key: string) => {
      const value = String(form.get(key) ?? '');
      return value === '' ? null : Number(value);
    };
    const date = (key: 'validFrom' | 'validUntil') => {
      const value = String(form.get(key) ?? '');
      if (!value) return '';
      return entry?.[key].slice(0, 16) === value ? entry[key] : new Date(value + 'Z').toISOString();
    };
    onSave({
      code: (entry?.code ?? String(form.get('code') ?? '')).trim(), type, value: number('value') ?? 0,
      minOrderAmount: number('minOrderAmount'), validFrom: date('validFrom'), validUntil: date('validUntil'),
      usageLimit: number('usageLimit'), enabled: form.has('enabled'),
    });
  }

  return <dialog ref={dialog} className="promo-admin-dialog discount-code-dialog" aria-labelledby="discount-code-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <form className="promo-admin-form" onSubmit={submit}>
      <h3 id="discount-code-title">{entry ? 'Edit discount code' : 'New discount code'}</h3>
      {error && <p role="alert" className="promo-admin-error">{error}</p>}
      <label>Code<input name="code" className="admin-input" required disabled={Boolean(entry)}
        placeholder="SAVE10" minLength={2} maxLength={40} defaultValue={entry?.code} /></label>
      <label>Type<select className="admin-select" value={type} onChange={event => {
        const next = event.target.value as DiscountCode['type'];
        setType(next);
        if (value.current) {
          const current = Number(value.current.value);
          value.current.value = String(next === 'PERCENT' ? Math.max(0, Math.min(100, Math.round(current))) : current);
        }
      }}>
        <option value="PERCENT">Percent (%)</option><option value="FIXED">Fixed (EGP)</option>
      </select></label>
      <label>{type === 'PERCENT' ? 'Percent (0–100)' : 'Amount (EGP)'}
        <input ref={value} className="admin-input" name="value" type="number" min={0} max={type === 'PERCENT' ? 100 : undefined}
          step={type === 'PERCENT' ? 1 : 0.01} required defaultValue={entry?.value ?? 0} />
      </label>
      <label>Min. order (EGP)<input className="admin-input" name="minOrderAmount" type="number" min={0} step={0.01}
        placeholder="Optional" defaultValue={entry?.minOrderAmount ?? ''} /></label>
      <label>Valid from<input className="admin-input" name="validFrom" type="datetime-local" defaultValue={entry?.validFrom.slice(0, 16)} /></label>
      <label>Valid until<input className="admin-input" name="validUntil" type="datetime-local" defaultValue={entry?.validUntil.slice(0, 16)} /></label>
      <label>Usage limit<input className="admin-input" name="usageLimit" type="number" min={0} step={1}
        placeholder="Unlimited" defaultValue={entry?.usageLimit ?? ''} /></label>
      <label className="promo-admin-check"><input type="checkbox" name="enabled" defaultChecked={entry?.enabled ?? true} /> Enabled</label>
      <div className="promo-admin-buttons">
        <button className="admin-btn" disabled={busy}>{entry ? 'Update' : 'Create'}</button>
        <button type="button" className="promo-admin-button" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </form>
  </dialog>;
}

export function DiscountCodes({ apiFetch }: { apiFetch: ApiFetch }) {
  const [codes, setCodes] = useState<DiscountCode[]>();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(new Set<string>());
  const [editor, setEditor] = useState<DiscountCode | null>();
  const [menu, setMenu] = useState<{ code: string; left: number; top: number }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const importer = useRef<HTMLInputElement>(null);
  const master = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (result.success && result.data) setCodes(result.data);
      else setMessage(result.message || 'Could not load discount codes.');
    }).catch(() => { if (!controller.signal.aborted) setMessage('Could not load discount codes.'); });
    return () => controller.abort();
  }, [apiFetch]);

  const query = search.trim().toLowerCase();
  const visible = (codes ?? []).filter(row => row.code.toLowerCase().includes(query) || row.type.toLowerCase().includes(query))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const allSelected = visible.length > 0 && visible.every(row => selected.has(row.code));
  const someSelected = visible.some(row => selected.has(row.code));

  useEffect(() => { if (master.current) master.current.indeterminate = !allSelected && someSelected; }, [allSelected, someSelected]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(undefined);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [menu]);

  function select(keys: string[], checked: boolean) {
    setSelected(current => {
      const updated = new Set(current);
      for (const key of keys) {
        if (checked) updated.add(key);
        else updated.delete(key);
      }
      return updated;
    });
  }

  async function mutate(path: string, method: string, input: object) {
    const result = await apiFetch(endpoint + path, { method, body: JSON.stringify(input) });
    if (!result.success || !result.data) throw new Error(result.message || 'Could not save changes.');
    setCodes(result.data);
    const remaining = new Set(result.data.map(row => row.code));
    setSelected(current => new Set([...current].filter(key => remaining.has(key))));
  }

  async function run(action: () => Promise<void>, feedback = '') {
    setBusy(true);
    setMessage('');
    setMenu(undefined);
    try {
      await action();
      setMessage(feedback);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save changes.');
    } finally {
      setBusy(false);
    }
  }

  function open(entry: DiscountCode | null) {
    setEditor(entry);
    setMenu(undefined);
    setMessage('');
  }

  function bulk(action: 'enable' | 'disable' | 'delete', codes: string[]) {
    setMenu(undefined);
    if (action === 'delete' && !window.confirm(codes.length === 1 ? 'Delete this discount code?' : 'Delete the selected discount codes?')) return;
    void run(() => mutate('/bulk', 'POST', { action, codes }));
  }

  return <section className="promo-admin discount-codes">
    <header className="promo-admin-header">
      <div><h1 className="admin-page-title">Discount codes</h1><p>Create and manage coupon codes for checkout.</p></div>
      <button className="admin-btn" disabled={busy || !codes} onClick={() => open(null)}>Add discount code</button>
    </header>
    <div className="admin-card promo-admin-card">
      <div className="promo-admin-tools">
        <input className="admin-input" aria-label="Search" placeholder="Search" value={search} onChange={event => { setSearch(event.target.value); setMenu(undefined); }} />
        <button className="promo-admin-button" disabled={!codes} onClick={() => exportDiscountCodes(visible)}>Export</button>
        <button className="promo-admin-button" disabled={!codes || busy} onClick={() => importer.current?.click()}>Import</button>
        <input hidden ref={importer} type="file" accept=".csv,.xlsx,.xls" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void run(async () => mutate('/import', 'POST', { codes: await importDiscountCodes(file) }), 'Import complete.');
        }} />
      </div>
      <div className="promo-admin-buttons promo-admin-selection">
        <span>{selected.size} selected</span>
        <button className="promo-admin-button" disabled={busy || !selected.size} onClick={() => bulk('enable', [...selected])}>Enable</button>
        <button className="promo-admin-button" disabled={busy || !selected.size} onClick={() => bulk('disable', [...selected])}>Disable</button>
        <button className="promo-admin-button" disabled={busy || !selected.size} onClick={() => bulk('delete', [...selected])}>Delete selected</button>
        <button className="promo-admin-button" disabled={busy || !selected.size} onClick={() => setSelected(new Set())}>Clear selection</button>
      </div>
      {editor === undefined && message && <p role="status">{message}</p>}
      {!codes && !message && <p role="status">Loading discount codes…</p>}
      {codes && <div className="admin-table-wrap promo-admin-table-wrap">
        <table className="admin-table promo-admin-table">
          <thead><tr><th><input ref={master} type="checkbox" aria-label="Select all visible rows" checked={allSelected}
            disabled={busy || !visible.length} onChange={event => select(visible.map(row => row.code), event.target.checked)} /></th>
            <th>Code</th><th>Type</th><th>Value</th><th>Min. order (EGP)</th><th>Valid from</th><th>Valid until</th>
            <th>Used</th><th>Status</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {!visible.length && <tr><td colSpan={10}>No discount codes found.</td></tr>}
            {visible.map(row => <tr key={row.code}>
              <td><input type="checkbox" aria-label="Select row" checked={selected.has(row.code)} disabled={busy}
                onChange={event => select([row.code], event.target.checked)} /></td>
              <td><strong>{row.code}</strong></td><td>{row.type}</td>
              <td>{row.type === 'FIXED' ? row.value.toFixed(2) + ' EGP' : row.value + '%'}</td>
              <td>{row.minOrderAmount === null ? '—' : row.minOrderAmount.toFixed(2)}</td>
              <td>{dateLabel(row.validFrom)}</td><td>{dateLabel(row.validUntil)}</td>
              <td>{row.usedCount}{row.usageLimit !== null && ' / ' + row.usageLimit}</td>
              <td><select className="admin-select" aria-label={'Status: ' + row.code} disabled={busy}
                value={row.enabled ? 'enabled' : 'disabled'}
                onChange={event => bulk(event.target.value === 'enabled' ? 'enable' : 'disable', [row.code])}>
                <option value="enabled">Active</option><option value="disabled">Inactive</option>
              </select></td>
              <td><div onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenu(undefined); }}
                onKeyDown={event => { if (event.key === 'Escape') { setMenu(undefined); event.currentTarget.querySelector('button')?.focus(); } }}>
                <button className="promo-admin-button promo-admin-more" aria-label="Actions" aria-haspopup="menu"
                  aria-expanded={menu?.code === row.code} disabled={busy} onClick={event => {
                    const box = event.currentTarget.getBoundingClientRect();
                    setMenu(menu?.code === row.code ? undefined : { code: row.code, left: Math.max(8, box.right - 136),
                      top: box.bottom + 84 < window.innerHeight ? box.bottom + 4 : box.top - 84 });
                  }}><MoreVertical size={16} /></button>
                {menu?.code === row.code && <div className="promo-admin-menu" role="menu" style={{ left: menu.left, top: menu.top }}>
                  <button type="button" role="menuitem" onClick={() => open(row)}>Edit</button>
                  <button type="button" role="menuitem" onClick={() => bulk('delete', [row.code])}>Delete</button>
                </div>}
              </div></td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </div>
    {editor !== undefined && <DiscountForm entry={editor} busy={busy} error={message}
      onClose={() => { setEditor(undefined); setMessage(''); }}
      onSave={input => void run(async () => {
        await mutate('/' + encodeURIComponent(input.code), 'PUT', { ...input, update: Boolean(editor) });
        setEditor(undefined);
      }, 'Discount code saved.')} />}
  </section>;
}
