import { useEffect, useState } from 'react';
import { exportRows } from './report-tools';

type Fetch = (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: unknown; message?: string }>;
type Line = { name: string; units: number; cost: number };
type Collection = { id?: string; name: string; items: Line[]; updatedAt?: string };
const emptyLine = (): Line => ({ name: '', units: 1, cost: 0 });

function useRecords<T>(apiFetch: Fetch, endpoint: string) {
  const [rows, setRows] = useState<T[]>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (!result.success || !Array.isArray(result.data)) throw new Error();
      setRows(result.data);
    }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load records.'); });
    return () => controller.abort();
  }, [apiFetch, endpoint]);
  async function save(body: object) {
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body) });
      if (!result.success || !Array.isArray(result.data)) throw new Error(result.message || 'Could not save.');
      setRows(result.data);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save.');
      return false;
    } finally { setBusy(false); }
  }
  return { rows, notice, setNotice, busy, save };
}

export function CostCalculator({ apiFetch }: { apiFetch: Fetch }) {
  const { rows, notice, setNotice, busy, save } = useRecords<Collection>(apiFetch, '/api/admin/cost-collections');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Collection | null>(null);
  const [confirm, setConfirm] = useState<string>();
  const visible = (rows ?? []).filter(row => row.name.toLowerCase().includes(query.trim().toLowerCase()));
  const units = (row: Collection) => row.items.reduce((total, item) => total + item.units, 0);
  function exportJson() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(visible.map(({name, items}) => ({name, items})), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cost-collections.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function updateLine(index: number, patch: Partial<Line>) {
    setDraft(current => current && ({ ...current, items: current.items.map((line, i) => i === index ? { ...line, ...patch } : line) }));
  }
  return <>
    <p>Create and manage saved costing collections.</p>
    <div className="admin-card admin-report-controls">
      <button className="admin-btn" disabled={!rows || busy} onClick={() => setDraft({ name: '', items: [emptyLine()] })}>New</button>
      <label>Search<input className="admin-input" type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button className="admin-btn" disabled={!visible.length} onClick={() => exportRows('cost-collections',
        [['Collection', 'Product', 'Units', 'Unit cost (EGP)'], ...visible.flatMap(row => row.items.map(item => [row.name, item.name, item.units, item.cost]))])}>Export CSV</button>
      <button className="admin-btn" disabled={!visible.length} onClick={exportJson}>Export JSON</button>
      <label>Import<input type="file" accept=".json,application/json" disabled={!rows || busy} onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
          if (file.size > 500000) throw new Error();
          await save({ records: JSON.parse(await file.text()) });
        } catch { setNotice('Choose a valid costing JSON file.'); }
      }} /></label>
    </div>
    {draft && <form className="admin-card" onSubmit={async event => {
      event.preventDefault();
      if (await save({ records: [draft] })) setDraft(null);
    }}>
      <label>Collection name<input className="admin-input" required maxLength={100} value={draft.name}
        onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      {draft.items.map((line, index) => <fieldset key={index} className="admin-report-controls">
        <legend>Product {index + 1}</legend>
        <label>Product name<input className="admin-input" required maxLength={100} value={line.name}
          onChange={event => updateLine(index, { name: event.target.value })} /></label>
        <label>Units<input className="admin-input" required type="number" min={1} max={100000} value={line.units}
          onChange={event => updateLine(index, { units: Number(event.target.value) })} /></label>
        <label>Cost per unit (EGP)<input className="admin-input" required type="number" min={0} max={10000000} step="0.01" value={line.cost}
          onChange={event => updateLine(index, { cost: Number(event.target.value) })} /></label>
        <button className="admin-btn" type="button" disabled={draft.items.length === 1 || busy}
          onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })}>Remove</button>
      </fieldset>)}
      <p>Total cost {draft.items.reduce((total, item) => total + item.units * item.cost, 0).toFixed(2)} EGP</p>
      <div className="admin-report-controls">
        <button className="admin-btn" type="button" disabled={busy || draft.items.length >= 200} onClick={() => setDraft({ ...draft, items: [...draft.items, emptyLine()] })}>Add product</button>
        <button className="admin-btn" disabled={busy || !rows}>Save collection</button>
        <button className="admin-btn" type="button" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
      </div>
    </form>}
    {notice && <p role="status">{notice}</p>}
    <div className="admin-card admin-table-wrap"><table className="admin-table">
      <thead><tr>{['Collection name', 'Products', 'Units', 'Last saved', 'Actions'].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{visible.map(row => <tr key={row.id}>
        <td>{row.name}</td><td>{row.items.length}</td><td>{units(row)}</td><td>{new Date(row.updatedAt ?? '').toLocaleString()}</td>
        <td><button className="admin-btn" disabled={busy} onClick={() => { setDraft(row); setConfirm(undefined); }}>Edit</button>{' '}
          {confirm === row.id ? <>
            <button className="admin-btn" disabled={busy} onClick={async () => {
              if (await save({ remove: row.id })) { setConfirm(undefined); if (draft?.id === row.id) setDraft(null); }
            }}>Confirm deletion</button>{' '}
            <button className="admin-btn" disabled={busy} onClick={() => setConfirm(undefined)}>Cancel</button>
          </> : <button className="admin-btn" disabled={busy} onClick={() => setConfirm(row.id)}>Delete</button>}</td>
      </tr>)}
        {!visible.length && <tr><td colSpan={5}>{rows ? 'No collections found.' : notice ? 'Collections unavailable.' : 'Loading…'}</td></tr>}
      </tbody></table></div>
  </>;
}
