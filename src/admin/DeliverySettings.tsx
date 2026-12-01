import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { MoreVertical } from 'lucide-react';

type DeliveryType = 'cities' | 'shipping-methods';
interface DeliveryRow {
  _id: string;
  name: { en: string; ar: string };
  description?: { en: string; ar: string };
  estimatedDays?: { min: number; max: number };
  enabled: boolean;
  deliveryFee?: number;
  price?: number;
  freeShippingThreshold?: number | null;
  order?: number;
}

interface Props {
  type: DeliveryType;
  apiFetch: (url: string, options?: RequestInit) => Promise<{
    success: boolean;
    message?: string;
    data?: { rows?: DeliveryRow[]; row?: DeliveryRow };
  }>;
}

interface MethodDraft {
  _id?: string;
  en: string;
  ar: string;
  descEn: string;
  descAr: string;
  price: string;
  minDays: string;
  maxDays: string;
  freeShip: string;
  order: string;
  enabled: boolean;
}

const emptyDraft = (): MethodDraft => ({
  en: '',
  ar: '',
  descEn: '',
  descAr: '',
  price: '0',
  minDays: '2',
  maxDays: '3',
  freeShip: '',
  order: '0',
  enabled: true,
});

function draftFromRow(row: DeliveryRow): MethodDraft {
  return {
    _id: row._id,
    en: row.name?.en ?? '',
    ar: row.name?.ar ?? '',
    descEn: row.description?.en ?? '',
    descAr: row.description?.ar ?? '',
    price: String(row.price ?? row.deliveryFee ?? 0),
    minDays: String(row.estimatedDays?.min ?? 2),
    maxDays: String(row.estimatedDays?.max ?? 3),
    freeShip: row.freeShippingThreshold ? String(row.freeShippingThreshold) : '',
    order: String(row.order ?? 0),
    enabled: row.enabled,
  };
}

function CitiesSettings({ apiFetch }: { apiFetch: Props['apiFetch'] }) {
  const [rows, setRows] = useState<DeliveryRow[] | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState('');
  const url = '/api/admin/delivery/cities';

  useEffect(() => {
    let active = true;
    apiFetch(url).then(result => {
      if (!active) return;
      if (result.success && result.data?.rows) setRows(result.data.rows);
      else setMessage(result.message || 'Could not load delivery options.');
    }).catch(() => { if (active) setMessage('Could not load delivery options.'); });
    return () => { active = false; };
  }, [apiFetch]);

  async function save(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSaving(id);
    setMessage('');
    try {
      const result = await apiFetch(url + '/' + encodeURIComponent(id), {
        method: 'PUT',
        body: JSON.stringify({
          name: { en: fields.get('en'), ar: fields.get('ar') },
          amount: Number(fields.get('amount')),
          enabled: fields.has('enabled'),
        }),
      });
      setMessage(result.success ? 'Delivery option saved.' : result.message || 'Could not save changes.');
    } catch {
      setMessage('Could not save changes.');
    } finally {
      setSaving('');
    }
  }

  return (
    <div className="admin-card">
      <p className="admin-delivery-description">Set delivery fees and availability by city.</p>
      {message && <p role="status">{message}</p>}
      {!rows && !message && <p>Loading delivery options…</p>}
      {rows?.map(row => (
        <form className="admin-delivery-row" key={row._id} onSubmit={event => save(event, row._id)}>
          <label>English name<input name="en" required className="admin-input" defaultValue={row.name.en} /></label>
          <label>Arabic name<input name="ar" dir="rtl" required className="admin-input" defaultValue={row.name.ar} /></label>
          <label>Fee (EGP)<input name="amount" type="number" required min="0" step="0.01" className="admin-input"
            defaultValue={row.deliveryFee ?? 0} /></label>
          <label className="admin-delivery-enabled"><input name="enabled" type="checkbox" defaultChecked={row.enabled} /> Enabled</label>
          <button type="submit" className="admin-btn" disabled={Boolean(saving)}>{saving === row._id ? 'Saving…' : 'Save'}</button>
        </form>
      ))}
    </div>
  );
}

function ShippingMethodsSettings({ apiFetch }: { apiFetch: Props['apiFetch'] }) {
  const url = '/api/admin/delivery/shipping-methods';
  const [rows, setRows] = useState<DeliveryRow[] | null>(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [modalDraft, setModalDraft] = useState<MethodDraft | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  async function reload() {
    const result = await apiFetch(url);
    if (result.success && result.data?.rows) setRows(result.data.rows);
    else setError(result.message || 'Could not load shipping methods.');
  }

  useEffect(() => {
    let active = true;
    apiFetch(url).then(result => {
      if (!active) return;
      if (result.success && result.data?.rows) setRows(result.data.rows);
      else setError(result.message || 'Could not load shipping methods.');
    }).catch(() => { if (active) setError('Could not load shipping methods.'); });
    return () => { active = false; };
  }, [apiFetch]);

  useEffect(() => {
    if (!menuId) return;
    const onDown = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.shipping-menu-wrap')) setMenuId(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuId]);

  const filtered = useMemo(() => {
    const list = [...(rows ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(row =>
      row.name.en.toLowerCase().includes(q) ||
      row.name.ar.toLowerCase().includes(q) ||
      String(row.price ?? 0).includes(q)
    );
  }, [rows, search]);

  const allSelected = filtered.length > 0 && filtered.every(row => selected.has(row._id));

  function toggleAll() {
    setSelected(prev => {
      const next = new Set(prev);
      if (allSelected) filtered.forEach(row => next.delete(row._id));
      else filtered.forEach(row => next.add(row._id));
      return next;
    });
  }

  function toggleOne(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function toggleEnabled(row: DeliveryRow, enabled: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await apiFetch(url + '/' + encodeURIComponent(row._id), {
        method: 'PUT',
        body: JSON.stringify({
          name: row.name,
          description: row.description,
          estimatedDays: row.estimatedDays,
          freeShippingThreshold: row.freeShippingThreshold ?? null,
          order: row.order ?? 0,
          amount: row.price ?? 0,
          enabled,
        }),
      });
      if (!result.success || !result.data?.row) throw new Error(result.message || 'Could not update status.');
      const updated = result.data.row;
      setRows(prev => prev ? prev.map(item => item._id === updated._id ? updated : item) : prev);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setBusy(false);
    }
  }

  async function runBulk(action: 'enable' | 'disable' | 'delete') {
    if (!selected.size || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await apiFetch(url + '/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids: [...selected], action }),
      });
      if (!result.success || !result.data?.rows) throw new Error(result.message || 'Bulk action failed.');
      setRows(result.data.rows);
      if (action === 'delete') setSelected(new Set());
      setMessage(action === 'delete' ? 'Selected shipping methods deleted.' : 'Selected shipping methods updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function removeOne(id: string) {
    setMenuId(null);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await apiFetch(url + '/' + encodeURIComponent(id), { method: 'DELETE' });
      if (!result.success || !result.data?.rows) throw new Error(result.message || 'Could not delete method.');
      setRows(result.data.rows);
      setSelected(prev => { const next = new Set(prev); next.delete(id); return next; });
      setMessage('Shipping method deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete method.');
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modalDraft || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    const payload = {
      name: { en: modalDraft.en.trim(), ar: modalDraft.ar.trim() },
      description: { en: modalDraft.descEn.trim(), ar: modalDraft.descAr.trim() },
      amount: Number(modalDraft.price),
      estimatedDays: { min: Number(modalDraft.minDays), max: Number(modalDraft.maxDays) },
      freeShippingThreshold: modalDraft.freeShip.trim() ? Number(modalDraft.freeShip) : null,
      order: Number(modalDraft.order) || 0,
      enabled: modalDraft.enabled,
    };
    try {
      const isEdit = Boolean(modalDraft._id);
      const result = await apiFetch(isEdit ? url + '/' + encodeURIComponent(modalDraft._id!) : url, {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      if (!result.success) throw new Error(result.message || 'Could not save shipping method.');
      await reload();
      setModalDraft(null);
      setMessage(isEdit ? 'Shipping method updated.' : 'Shipping method added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save shipping method.');
    } finally {
      setBusy(false);
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(rows ?? [], null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'shipping-methods.json';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('Invalid JSON format.');
      setBusy(true);
      setError('');
      for (const item of parsed) {
        if (!item?.name?.en || !item?.name?.ar) continue;
        await apiFetch(url, {
          method: 'POST',
          body: JSON.stringify({
            name: item.name,
            description: item.description,
            amount: Number(item.price ?? item.amount ?? 0),
            estimatedDays: item.estimatedDays ?? { min: 2, max: 3 },
            freeShippingThreshold: item.freeShippingThreshold ?? null,
            order: Number(item.order ?? 0),
            enabled: item.enabled !== false,
          }),
        });
      }
      await reload();
      setMessage('Shipping methods imported.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import shipping methods.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="shipping-methods-page">
      <header className="shipping-methods-header">
        <div>
          <h1 className="admin-page-title">Shipping methods</h1>
          <p className="shipping-methods-subtitle">
            Manage delivery options shown at checkout (name, price, estimated days). Set a free-shipping cart threshold on the method that unlocks free delivery.
          </p>
        </div>
        <button type="button" className="admin-btn" onClick={() => { setError(''); setModalDraft(emptyDraft()); }}>
          Add shipping method
        </button>
      </header>

      <div className="admin-card shipping-methods-card">
        <div className="shipping-methods-toolbar">
          <input
            type="search"
            className="admin-input shipping-methods-search"
            placeholder="Search"
            aria-label="Search shipping methods"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
          <button type="button" className="shipping-toolbar-btn" onClick={exportJson} disabled={!rows?.length}>
            Export
          </button>
          <button type="button" className="shipping-toolbar-btn" onClick={() => importInput.current?.click()} disabled={busy}>
            Import
          </button>
          <input ref={importInput} type="file" accept="application/json" hidden onChange={handleImport} />
        </div>

        <div className="shipping-bulk-bar">
          <span className="shipping-bulk-count">{selected.size} selected</span>
          <button type="button" className="shipping-toolbar-btn" disabled={!selected.size || busy} onClick={() => runBulk('enable')}>Enable</button>
          <button type="button" className="shipping-toolbar-btn" disabled={!selected.size || busy} onClick={() => runBulk('disable')}>Disable</button>
          <button type="button" className="shipping-toolbar-btn" disabled={!selected.size || busy} onClick={() => runBulk('delete')}>Delete selected</button>
          <button type="button" className="shipping-toolbar-btn" disabled={!selected.size || busy} onClick={() => setSelected(new Set())}>Clear selection</button>
        </div>

        {message && <p className="shipping-feedback" role="status">{message}</p>}
        {error && <p className="shipping-error" role="alert">{error}</p>}

        <div className="admin-table-wrap shipping-table-wrap">
          <table className="admin-table shipping-table">
            <thead>
              <tr>
                <th className="shipping-check-col">
                  <input type="checkbox" aria-label="Select all shipping methods" checked={allSelected} onChange={toggleAll} />
                </th>
                <th>NAME</th>
                <th>EST. DAYS</th>
                <th>PRICE (EGP)</th>
                <th>FREE SHIP AT CART</th>
                <th>ENABLED</th>
                <th>ORDER</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {!rows && !error && (
                <tr><td colSpan={8}>Loading shipping methods…</td></tr>
              )}
              {rows && filtered.length === 0 && (
                <tr><td colSpan={8}>No shipping methods found.</td></tr>
              )}
              {filtered.map(row => {
                const min = row.estimatedDays?.min ?? 2;
                const max = row.estimatedDays?.max ?? 3;
                return (
                  <tr key={row._id}>
                    <td className="shipping-check-col">
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.name.en}`}
                        checked={selected.has(row._id)}
                        onChange={() => toggleOne(row._id)}
                      />
                    </td>
                    <td>
                      <div className="shipping-name-cell">
                        <strong>{row.name.en}</strong>
                        <span>{row.name.ar}</span>
                      </div>
                    </td>
                    <td>{min}–{max} days</td>
                    <td>{row.price ?? 0} EGP</td>
                    <td>{row.freeShippingThreshold ? `${row.freeShippingThreshold} EGP` : '—'}</td>
                    <td>
                      <select
                        className="shipping-status-select"
                        aria-label={`Status for ${row.name.en}`}
                        value={row.enabled ? 'active' : 'inactive'}
                        disabled={busy}
                        onChange={event => void toggleEnabled(row, event.target.value === 'active')}
                      >
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                      </select>
                    </td>
                    <td>{row.order ?? 0}</td>
                    <td>
                      <div className="shipping-menu-wrap">
                        <button
                          type="button"
                          className="admin-refund-menu-btn"
                          aria-label={`Actions for ${row.name.en}`}
                          onClick={() => setMenuId(prev => prev === row._id ? null : row._id)}
                        >
                          <MoreVertical size={16} />
                        </button>
                        {menuId === row._id && (
                          <div className="admin-refund-menu-popover">
                            <button type="button" onClick={() => { setMenuId(null); setModalDraft(draftFromRow(row)); }}>
                              Edit
                            </button>
                            <button type="button" className="shipping-delete-item" onClick={() => void removeOne(row._id)}>
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalDraft && (
        <div className="shipping-modal-backdrop" role="dialog" aria-modal="true" aria-label={modalDraft._id ? 'Edit shipping method' : 'Add shipping method'}>
          <form className="admin-card shipping-modal" onSubmit={saveDraft}>
            <h2>{modalDraft._id ? 'Edit shipping method' : 'Add shipping method'}</h2>
            <div className="shipping-modal-grid">
              <label>English name
                <input className="admin-input" required value={modalDraft.en}
                  onChange={e => setModalDraft({ ...modalDraft, en: e.target.value })} />
              </label>
              <label>Arabic name
                <input className="admin-input" dir="rtl" required value={modalDraft.ar}
                  onChange={e => setModalDraft({ ...modalDraft, ar: e.target.value })} />
              </label>
              <label>English description
                <input className="admin-input" value={modalDraft.descEn}
                  onChange={e => setModalDraft({ ...modalDraft, descEn: e.target.value })} />
              </label>
              <label>Arabic description
                <input className="admin-input" dir="rtl" value={modalDraft.descAr}
                  onChange={e => setModalDraft({ ...modalDraft, descAr: e.target.value })} />
              </label>
              <label>Price (EGP)
                <input className="admin-input" type="number" min="0" step="0.01" required value={modalDraft.price}
                  onChange={e => setModalDraft({ ...modalDraft, price: e.target.value })} />
              </label>
              <label>Free ship at cart (EGP, optional)
                <input className="admin-input" type="number" min="0" step="1" placeholder="Optional" value={modalDraft.freeShip}
                  onChange={e => setModalDraft({ ...modalDraft, freeShip: e.target.value })} />
              </label>
              <label>Min estimated days
                <input className="admin-input" type="number" min="0" step="1" required value={modalDraft.minDays}
                  onChange={e => setModalDraft({ ...modalDraft, minDays: e.target.value })} />
              </label>
              <label>Max estimated days
                <input className="admin-input" type="number" min="0" step="1" required value={modalDraft.maxDays}
                  onChange={e => setModalDraft({ ...modalDraft, maxDays: e.target.value })} />
              </label>
              <label>Order
                <input className="admin-input" type="number" min="0" step="1" value={modalDraft.order}
                  onChange={e => setModalDraft({ ...modalDraft, order: e.target.value })} />
              </label>
              <label className="shipping-modal-check">
                <input type="checkbox" checked={modalDraft.enabled}
                  onChange={e => setModalDraft({ ...modalDraft, enabled: e.target.checked })} />
                Enabled
              </label>
            </div>
            <div className="shipping-modal-actions">
              <button type="button" className="shipping-toolbar-btn" onClick={() => setModalDraft(null)} disabled={busy}>Cancel</button>
              <button type="submit" className="admin-btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

export function DeliverySettings({ type, apiFetch }: Props) {
  return type === 'shipping-methods'
    ? <ShippingMethodsSettings apiFetch={apiFetch} />
    : <CitiesSettings apiFetch={apiFetch} />;
}
