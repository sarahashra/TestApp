import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MoreVertical } from 'lucide-react';
import './promo-modal.css';

type Localized = { en: string; ar: string };
type PromoInput = {
  title: Localized; message: Localized; ctaLabel: Localized; ctaUrl: string; image: string;
  backgroundColor: string; textColor: string; accentColor: string; startsAt: string; endsAt: string;
  frequency: string; delayMs: number; priority: number; isActive: boolean;
};
type Promo = PromoInput & { _id: string; createdAt: string; updatedAt: string; hasUploadedImage?: boolean };
type ApiFetch = (url: string, options?: RequestInit) => Promise<{ success: boolean; message?: string; data?: Promo[] | Promo }>;
const endpoint = '/api/admin/promotions';
const frequencyNames: Record<string, string> = {
  once: 'Once per visitor', daily: 'At most once per day',
  session: 'Once per browser session', every_visit: 'Every visit',
};
const columns = [
  'TitleEn', 'TitleAr', 'MessageEn', 'MessageAr', 'CtaLabelEn', 'CtaLabelAr', 'CtaUrl', 'Image',
  'BackgroundColor', 'TextColor', 'AccentColor', 'StartsAt', 'EndsAt', 'Frequency', 'DelayMs',
  'Priority', 'IsActive', 'CreatedAt', 'UpdatedAt',
];
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
});

function localDateTime(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}

function formatUpdated(value: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return dateFormat.format(new Date(value)).replace(/\b(am|pm)\b/i, part => part.toUpperCase());
}

function exportPromotions(promotions: Promo[]) {
  const rows = promotions.map(promo => [
    promo.title.en, promo.title.ar, promo.message.en, promo.message.ar, promo.ctaLabel.en, promo.ctaLabel.ar,
    promo.ctaUrl, promo.image, promo.backgroundColor, promo.textColor, promo.accentColor, promo.startsAt,
    promo.endsAt, promo.frequency, promo.delayMs, promo.priority, promo.isActive, promo.createdAt, promo.updatedAt,
  ]);
  const csv = [columns, ...rows].map(row => row.map(value => {
    const text = String(value);
    const safeText = typeof value === 'string' && /^[\s]*[=+\-@]/.test(text) ? "'" + text : text;
    return '"' + safeText.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'promotions.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importPromotions(file: File) {
  if (file.size > 3 * 1024 * 1024) throw new Error('Choose a spreadsheet up to 3 MB.');
  const { read, utils } = await import('xlsx');
  const contents = /\.csv$/i.test(file.name)
    ? (await file.text()).replace(/^\uFEFF/, '')
    : await file.arrayBuffer();
  const workbook = read(contents, {
    type: typeof contents === 'string' ? 'string' : 'array',
    raw: true, cellDates: true, sheetRows: 502, sheets: 0, dense: true,
  });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('The spreadsheet is empty.');
  const [headings, ...data] = utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true, blankrows: false });
  const keys = headings?.map(value => String(value).trim().toLowerCase()) ?? [];
  if (!['titleen', 'titlear', 'messageen', 'messagear'].some(key => keys.includes(key))) throw new Error('Use the headers in promotions.csv.');
  if (!data.length || data.length > 500) throw new Error('Import between 1 and 500 promotions.');
  return data.map((row, index) => {
    const cell = (key: string) => {
      const value = row[keys.indexOf(key.toLowerCase())] ?? '';
      return value instanceof Date ? value.toISOString() : String(value).trim().replace(/^'(?=\s*[=+\-@])/, '');
    };
    const active = cell('IsActive').toLowerCase() || 'true';
    if (!['true', 'false', '1', '0', 'yes', 'no', 'active', 'inactive'].includes(active)) {
      throw new Error('Row ' + (index + 2) + ' — Enter an active or inactive status.');
    }
    return {
      title: { en: cell('TitleEn'), ar: cell('TitleAr') }, message: { en: cell('MessageEn'), ar: cell('MessageAr') },
      ctaLabel: { en: cell('CtaLabelEn'), ar: cell('CtaLabelAr') }, ctaUrl: cell('CtaUrl'), image: cell('Image'),
      backgroundColor: cell('BackgroundColor'), textColor: cell('TextColor'), accentColor: cell('AccentColor'),
      startsAt: cell('StartsAt'), endsAt: cell('EndsAt'), frequency: cell('Frequency') || 'daily',
      delayMs: Number(cell('DelayMs') || 1500), priority: Number(cell('Priority') || 0),
      isActive: ['true', '1', 'yes', 'active'].includes(active), createdAt: cell('CreatedAt'), updatedAt: cell('UpdatedAt'),
    };
  });
}

function PromotionForm({ promotion, busy, error, onSubmit, onClose }: {
  promotion: Promo | null; busy: boolean; error: string;
  onSubmit: (input: PromoInput) => Promise<void>; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState(promotion?.image ?? '');
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (error && dialog.current) dialog.current.scrollTop = 0;
  }, [error]);

  function selectImage(file?: File) {
    if (!file) return;
    setImageError('');
    if (!/^image\/(?:jpeg|png|webp|gif)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
      setImageError('Choose a PNG, JPEG, WebP or GIF image up to 2 MB.');
      return;
    }
    setImageBusy(true);
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.onerror = () => setImageError('Could not read the image.');
    reader.onloadend = () => setImageBusy(false);
    reader.readAsDataURL(file);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? '').trim();
    const localized = (key: string) => ({ en: value(key + 'En'), ar: value(key + 'Ar') });
    const date = (key: string) => value(key) ? new Date(value(key)).toISOString() : '';
    void onSubmit({
      title: localized('title'), message: localized('message'), ctaLabel: localized('cta'), ctaUrl: value('ctaUrl'), image,
      backgroundColor: value('backgroundColor'), textColor: value('textColor'), accentColor: value('accentColor'),
      startsAt: date('startsAt'), endsAt: date('endsAt'), frequency: value('frequency'),
      delayMs: Number(value('delayMs')), priority: Number(value('priority')), isActive: data.has('active'),
    });
  }

  return <dialog ref={dialog} className="promo-admin-dialog" aria-labelledby="promo-form-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <form className="promo-admin-form" onSubmit={submit}>
      <h3 id="promo-form-title">{promotion ? 'Edit promotion' : 'Add promotion'}</h3>
      {(error || imageError) && <p role="alert" className="promo-admin-error">{error || imageError}</p>}
      <label>Title (English)<input className="admin-input" name="titleEn" maxLength={150} placeholder="Welcome to our store" defaultValue={promotion?.title.en} /></label>
      <label>Title (Arabic)<input className="admin-input" name="titleAr" maxLength={150} placeholder="مرحباً بك" defaultValue={promotion?.title.ar} /></label>
      <label>Message (English)<textarea className="admin-textarea" name="messageEn" maxLength={1000} defaultValue={promotion?.message.en} /></label>
      <label>Message (Arabic)<textarea className="admin-textarea" name="messageAr" maxLength={1000} defaultValue={promotion?.message.ar} /></label>
      <label>Button label (English)<input className="admin-input" name="ctaEn" maxLength={80} defaultValue={promotion?.ctaLabel.en} /></label>
      <label>Button label (Arabic)<input className="admin-input" name="ctaAr" maxLength={80} defaultValue={promotion?.ctaLabel.ar} /></label>
      <label>Button URL<input className="admin-input" name="ctaUrl" placeholder="/products" maxLength={2000} defaultValue={promotion?.ctaUrl} /></label>
      <div className="promo-admin-field">
        <span>Image</span>
        {image && <img src={image} alt="Promotion preview" className="promo-admin-image" />}
        <div className="promo-admin-buttons">
          <button type="button" className="promo-admin-button" disabled={busy || imageBusy} onClick={() => upload.current?.click()}>Upload image</button>
          {image && <button type="button" className="promo-admin-button" disabled={busy || imageBusy}
            onClick={() => { setImage(''); setImageError(''); }}>Remove image</button>}
        </div>
        <input ref={upload} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden
          onChange={event => { selectImage(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
      </div>
      <fieldset className="promo-admin-colors">
        <legend>Optional colors (CSS / hex)</legend>
        <input className="admin-input" name="backgroundColor" aria-label="Background" placeholder="Background" defaultValue={promotion?.backgroundColor} maxLength={200} />
        <input className="admin-input" name="textColor" aria-label="Text" placeholder="Text" defaultValue={promotion?.textColor} maxLength={200} />
        <input className="admin-input" name="accentColor" aria-label="Accent" placeholder="Accent" defaultValue={promotion?.accentColor} maxLength={200} />
      </fieldset>
      <label>Starts at<input className="admin-input" name="startsAt" type="datetime-local" step="1" defaultValue={localDateTime(promotion?.startsAt)} /></label>
      <label>Ends at<input className="admin-input" name="endsAt" type="datetime-local" step="1" defaultValue={localDateTime(promotion?.endsAt)} /></label>
      <label>Show again<select className="admin-select" name="frequency" defaultValue={promotion?.frequency ?? 'daily'}>
        <option value="once">Once per visitor (until cleared in browser)</option>
        <option value="daily">At most once per day</option>
        <option value="session">Once per browser session</option>
        <option value="every_visit">Every visit (no memory)</option>
      </select></label>
      <label>Delay before open (ms)<input className="admin-input" name="delayMs" type="number" min={0} max={60000} required defaultValue={promotion?.delayMs ?? 1500} /></label>
      <label>Priority (higher shows first)<input className="admin-input" name="priority" type="number" required defaultValue={promotion?.priority ?? 0} /></label>
      <label className="promo-admin-check"><input type="checkbox" name="active" defaultChecked={promotion?.isActive ?? true} /> Active on storefront</label>
      <div className="promo-admin-buttons">
        <button className="admin-btn" disabled={busy || imageBusy}>{promotion ? 'Update' : 'Create'}</button>
        <button type="button" className="admin-btn" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </form>
  </dialog>;
}

export function PromoModalSettings({ apiFetch }: { apiFetch: ApiFetch }) {
  const [promotions, setPromotions] = useState<Promo[]>();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(new Set<string>());
  const [editor, setEditor] = useState<Promo | null>();
  const [menu, setMenu] = useState<{ id: string; left: number; top: number }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const importing = useRef<HTMLInputElement>(null);
  const masterCheck = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (result.success && Array.isArray(result.data)) setPromotions(result.data);
      else setMessage(result.message || 'Could not load promotions.');
    }).catch(() => { if (!controller.signal.aborted) setMessage('Could not load promotions.'); });
    return () => controller.abort();
  }, [apiFetch]);

  const query = search.trim().toLocaleLowerCase();
  const rows = (promotions ?? []).filter(promo => [
    promo.title.en, promo.title.ar, promo.message.en, promo.message.ar, promo.ctaUrl,
  ].some(value => value.toLocaleLowerCase().includes(query)))
    .sort((a, b) => b.priority - a.priority || b.updatedAt.localeCompare(a.updatedAt));
  const allSelected = rows.length > 0 && rows.every(row => selected.has(row._id));
  const someSelected = rows.some(row => selected.has(row._id));

  useEffect(() => {
    if (masterCheck.current) masterCheck.current.indeterminate = !allSelected && someSelected;
  }, [allSelected, someSelected]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(undefined);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  function toggle(ids: string[], checked: boolean) {
    setSelected(current => {
      const next = new Set(current);
      ids.forEach(id => { if (checked) next.add(id); else next.delete(id); });
      return next;
    });
  }

  async function mutate(path: string, method: string, payload: unknown) {
    const body = JSON.stringify(payload);
    if (new Blob([body]).size > 4 * 1024 * 1024) throw new Error('The import is too large. Split it into smaller files and try again.');
    const result = await apiFetch(endpoint + path, { method, body });
    if (!result.success || !Array.isArray(result.data)) throw new Error(result.message || 'Could not save changes.');
    setPromotions(result.data);
    const remaining = new Set(result.data.map(promo => promo._id));
    setSelected(current => new Set([...current].filter(id => remaining.has(id))));
  }

  async function run(action: () => Promise<void>, feedback = '') {
    setBusy(true);
    setMessage('');
    try {
      await action();
      setMessage(feedback);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save changes.');
    } finally {
      setBusy(false);
    }
  }

  async function withImage(promo: Promo) {
    if (!promo.hasUploadedImage) return promo;
    const result = await apiFetch(endpoint + '/' + encodeURIComponent(promo._id));
    if (!result.success || !result.data || Array.isArray(result.data)) throw new Error(result.message || 'Could not load the promotion image.');
    return result.data;
  }

  function openEditor(promotion: Promo | null) {
    setMenu(undefined);
    setMessage('');
    if (promotion?.hasUploadedImage) void run(async () => setEditor(await withImage(promotion)));
    else setEditor(promotion);
  }

  function bulk(action: 'enable' | 'disable' | 'delete', ids: string[]) {
    setMenu(undefined);
    if (action === 'delete' && !window.confirm(ids.length === 1 ? 'Delete this promotion?' : 'Delete the selected promotions?')) return;
    void run(() => mutate('/bulk', 'POST', { action, ids }));
  }

  return <section className="promo-admin">
    <header className="promo-admin-header">
      <div>
        <h1 className="admin-page-title">Promo modal</h1>
        <p>Popup on the storefront (not the home page banner). Highest priority active promo wins.</p>
      </div>
      <button className="admin-btn" disabled={busy || !promotions} onClick={() => openEditor(null)}>Add promotion</button>
    </header>
    <div className="admin-card promo-admin-card">
      <p className="promo-admin-note">This is separate from Settings → Home page → Promotional banner.</p>
      <div className="promo-admin-tools">
        <input className="admin-input" aria-label="Search" placeholder="Search" value={search} onChange={event => { setSearch(event.target.value); setMenu(undefined); }} />
        <button className="promo-admin-button" disabled={busy || !promotions}
          onClick={() => void run(async () => exportPromotions(await Promise.all(rows.map(withImage))))}>Export</button>
        <button className="promo-admin-button" disabled={busy || !promotions} onClick={() => importing.current?.click()}>Import</button>
        <input ref={importing} type="file" accept=".csv,.xlsx,.xls" hidden onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void run(async () => mutate('/import', 'POST', { promotions: await importPromotions(file) }), 'Import complete.');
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
      {!promotions && !message && <p role="status">Loading promotions…</p>}
      {promotions && <div className="admin-table-wrap promo-admin-table-wrap">
        <table className="admin-table promo-admin-table">
          <thead><tr>
            <th><input ref={masterCheck} type="checkbox" aria-label="Select all visible rows" checked={allSelected} disabled={!rows.length || busy}
              onChange={event => toggle(rows.map(row => row._id), event.target.checked)} /></th>
            <th>Title (English)</th><th>Priority (higher shows first)</th><th>Show again</th>
            <th>Delay before open (ms)</th><th>Status</th><th>Updated</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={8}>{query ? 'No matching promotions.' : 'No promotions yet.'}</td></tr>}
            {rows.map(promo => <tr key={promo._id}>
              <td><input type="checkbox" aria-label="Select row" checked={selected.has(promo._id)} disabled={busy}
                onChange={event => toggle([promo._id], event.target.checked)} /></td>
              <td><strong>{promo.title.en || '—'}</strong>{promo.title.ar && <div className="promo-admin-subtitle" lang="ar" dir="auto">{promo.title.ar}</div>}</td>
              <td>{promo.priority}</td><td>{frequencyNames[promo.frequency]}</td><td>{promo.delayMs} ms</td>
              <td><select className="admin-select" aria-label={'Active on storefront: ' + (promo.title.en || promo.title.ar)}
                disabled={busy} value={promo.isActive ? 'active' : 'inactive'}
                onChange={event => bulk(event.target.value === 'active' ? 'enable' : 'disable', [promo._id])}>
                <option value="active">Active</option><option value="inactive">Inactive</option>
              </select></td>
              <td>{formatUpdated(promo.updatedAt)}</td>
              <td><div className="promo-admin-row-actions" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setMenu(undefined);
              }} onKeyDown={event => { if (event.key === 'Escape') { setMenu(undefined); event.currentTarget.querySelector('button')?.focus(); } }}>
                <button className="promo-admin-button promo-admin-more" aria-label="Actions" aria-haspopup="menu" aria-expanded={menu?.id === promo._id}
                  disabled={busy} onClick={event => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    const top = rect.bottom + 84 < window.innerHeight ? rect.bottom + 4 : rect.top - 84;
                    setMenu(menu?.id === promo._id ? undefined : { id: promo._id, left: Math.max(8, rect.right - 136), top });
                  }}><MoreVertical size={16} /></button>
                {menu?.id === promo._id && <div className="promo-admin-menu" role="menu" style={{ left: menu.left, top: menu.top }}>
                  <button role="menuitem" onClick={() => openEditor(promo)}>Edit</button>
                  <button role="menuitem" onClick={() => bulk('delete', [promo._id])}>Delete</button>
                </div>}
              </div></td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </div>
    {editor !== undefined && <PromotionForm promotion={editor} busy={busy} error={message}
      onClose={() => { setEditor(undefined); setMessage(''); }}
      onSubmit={input => run(async () => {
        await mutate(editor ? '/' + encodeURIComponent(editor._id) : '', editor ? 'PUT' : 'POST', input);
        setEditor(undefined);
      }, 'Promotion saved.')} />}
  </section>;
}
