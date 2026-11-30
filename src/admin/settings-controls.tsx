import { createContext, useContext, useRef, useState, type ReactNode } from 'react';

export type Settings = Record<string, unknown>;
export type SettingsFetch = (path: string, options?: RequestInit) => Promise<{ success: boolean; data?: Settings; message?: string }>;
type Form = { data: Settings; edit: (path: string, value: unknown) => void; apiFetch: SettingsFetch; mediaBusy: (value: number) => void };
export const SettingsForm = createContext<Form | null>(null);

export function useSettingsForm() {
  const value = useContext(SettingsForm);
  if (!value) throw new Error('Settings fields require a form.');
  return value;
}

export function get<T>(data: Settings, path: string, fallback: T): T {
  let value: unknown = data;
  for (const key of path.split('.')) value = value && typeof value === 'object' ? (value as Settings)[key] : undefined;
  return (value ?? fallback) as T;
}

export function set(data: Settings, path: string, value: unknown): Settings {
  const next = structuredClone(data);
  const keys = path.split('.');
  let node = next;
  for (const key of keys.slice(0, -1)) {
    if (!node[key] || typeof node[key] !== 'object') node[key] = {};
    node = node[key] as Settings;
  }
  node[keys.at(-1)!] = value;
  return next;
}

export function Section({ title, id, description, children }: { title: string; id?: string; description?: string; children: ReactNode }) {
  return <section className="admin-card settings-card" id={id}>
    <h2>{title}</h2>{description && <p className="settings-help">{description}</p>}{children}
  </section>;
}

type FieldProps = { path: string; label: string; placeholder?: string; note?: string; limit?: number; disabled?: boolean };
export function Field({ path, label, placeholder, note, limit, disabled, multiline, type = 'text' }: FieldProps & { multiline?: boolean; type?: string }) {
  const { data, edit } = useSettingsForm();
  const value = get(data, path, '');
  const common = { className: 'admin-input', value, placeholder, maxLength: limit, disabled, onChange: (e: { target: { value: string } }) => edit(path, e.target.value) };
  return <label className="settings-field">{label}
    {multiline ? <textarea {...common} rows={3} /> : <input {...common} type={type} />}
    {limit && <small className="settings-counter">{value.length}/{limit}</small>}
    {note && <small>{note}</small>}
  </label>;
}

export function Localized({ path, label, limit, multiline, long = false }: { path: string; label: string; limit?: number; multiline?: boolean; long?: boolean }) {
  return <div className="settings-grid">
    <Field path={path + '.en'} label={label + (long ? ' (English)' : ' (EN)')} limit={limit} multiline={multiline} />
    <Field path={path + '.ar'} label={label + (long ? ' (Arabic)' : ' (AR)')} limit={limit} multiline={multiline} />
  </div>;
}

export function Select({ path, label, options, disabled }: FieldProps & { options: Array<[string, string]> }) {
  const { data, edit } = useSettingsForm();
  return <label className="settings-field">{label}<select className="admin-select" value={get(data, path, options[0]?.[0] ?? '')}
    disabled={disabled} onChange={event => edit(path, event.target.value)}>
    {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
  </select></label>;
}

export function Toggle({ path, label, note, disabled }: FieldProps) {
  const { data, edit } = useSettingsForm();
  return <label className="settings-checkbox"><input type="checkbox" checked={get(data, path, false)} disabled={disabled}
    onChange={event => edit(path, event.target.checked)} /><span>{label}{note && <small>{note}</small>}</span></label>;
}

export function Numeric({ path, label, min = 0, max, step = 1, disabled, note }: FieldProps & { min?: number; max?: number; step?: number }) {
  const { data, edit } = useSettingsForm();
  const value = get<number | ''>(data, path, '');
  return <label className="settings-field">{label}<input className="admin-input" type="number" min={min} max={max} step={step}
    disabled={disabled} value={value} onChange={e => edit(path, e.target.value === '' ? '' : Number(e.target.value))} />{note && <small>{note}</small>}</label>;
}

export function Secret({ path, label, saved, showButton = false }: { path: string; label: string; saved?: boolean; showButton?: boolean }) {
  const [show, setShow] = useState(false);
  return <div className="settings-secret">
    <Field path={path} label={label} type={show ? 'text' : 'password'}
      placeholder={saved ? 'Paste a new key to replace the saved one' : 'Enter API key'}
      note={saved ? 'A key is saved. Leave this field empty to keep it.' : 'The API key is only used on the server.'} />
    {showButton && <button className="settings-secondary" type="button" onClick={() => setShow(value => !value)}>{show ? 'Hide' : 'Show'}</button>}
  </div>;
}

export function ListText({ path, label, by, placeholder, disabled }: FieldProps & { by: 'line' | 'word' }) {
  const { data, edit } = useSettingsForm();
  const value = get<string[]>(data, path, []);
  const [draft, setDraft] = useState(value.join(by === 'line' ? '\n' : ', '));
  const update = (next: string) => {
    setDraft(next);
    edit(path, next.split(by === 'line' ? /\r?\n/ : /[\s,]+/).map(item => item.trim()).filter(Boolean));
  };
  return <label className="settings-field">{label}{by === 'line'
    ? <textarea className="admin-textarea" value={draft} rows={4} placeholder={placeholder} disabled={disabled} onChange={e => update(e.target.value)} />
    : <input className="admin-input" value={draft} placeholder={placeholder} disabled={disabled} onChange={e => update(e.target.value)} />}</label>;
}

const mediaChunk = 600 * 1024;
async function encode(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let value = '';
  for (let index = 0; index < bytes.length; index += 16384) value += String.fromCharCode(...bytes.subarray(index, index + 16384));
  return btoa(value);
}

export function Media({ path, label, video = false, optionalIcon = false, limit = 5, button = 'Upload image', note }: {
  path: string; label: string; video?: boolean; optionalIcon?: boolean; limit?: number; button?: string; note?: string;
}) {
  const { data, edit, apiFetch, mediaBusy } = useSettingsForm();
  const value = get(data, path, '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const accept = video ? 'video/mp4,video/webm,video/quicktime' : 'image/png,image/jpeg,image/gif,image/webp' + (optionalIcon ? ',.ico' : '');
  async function upload(file: File) {
    if (file.size > limit * 1024 * 1024) { setError('Choose a file up to ' + limit + ' MB.'); return; }
    const mime = file.type || (optionalIcon && /\.ico$/i.test(file.name) ? 'image/x-icon' : '');
    setBusy(true);
    setError('');
    mediaBusy(1);
    try {
      let id = '';
      const total = Math.ceil(file.size / mediaChunk);
      if (!total) throw new Error('Choose a non-empty file.');
      for (let index = 0; index < total; index++) {
        const chunk = await encode(file.slice(index * mediaChunk, (index + 1) * mediaChunk));
        const result = await apiFetch('/api/admin/settings/media', { method: 'POST', body: JSON.stringify({ id, mime, total, index, chunk }) });
        if (!result.success || !result.data) throw new Error(result.message || 'Could not upload the file.');
        id = String(result.data.id);
        if (index === total - 1) edit(path, String(result.data.url));
      }
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not upload the file.'); }
    finally { setBusy(false); mediaBusy(-1); }
  }
  return <div className="settings-media">
    <strong>{label}</strong>
    {value && (video ? <video src={value} controls preload="metadata" /> : <img src={value} alt={label} />)}
    <div className="settings-buttons">
      <input ref={picker} hidden type="file" accept={accept} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void upload(file);
      }} />
      <button type="button" className="settings-secondary" disabled={busy} onClick={() => picker.current?.click()}>{busy ? 'Uploading…' : button}</button>
      {value && <button type="button" className="settings-secondary" disabled={busy} onClick={() => edit(path, '')}>
        {label === 'Logo' ? 'Remove logo' : label === 'Favicon' ? 'Remove favicon' : video ? 'Remove video' : 'Remove image'}
      </button>}
    </div>
    {note && <small>{note}</small>}{error && <small role="alert" className="settings-error">{error}</small>}
  </div>;
}
