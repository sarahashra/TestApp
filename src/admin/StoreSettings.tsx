import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Product } from '../types';
import { MetaPixelSettings } from './MetaPixelSettings';
import { MetaCatalogSettings } from './MetaCatalogSettings';
import { SettingsForm, get, set, type Settings, type SettingsFetch } from './settings-controls';
import { AiSettings, ContentSettings, GeneralSettings, HomeSettings, generalSections } from './settings-tabs';
import './settings.css';

const tabs = [
  ['general', 'General', '/admin/settings'],
  ['home', 'Home page', '/admin/settings/home'],
  ['content-pages', 'Content pages', '/admin/settings/content-pages'],
  ['ai', 'AI Assistant', '/admin/settings/ai'],
] as const;

const sectionTitles = {
  general: ['Settings', 'Store info, delivery fee, payment methods, and alerts.'],
  home: ['Home page', 'Control the hero, promotional banner, featured products, feedback, and collections.'],
  'content-pages': ['Content pages', 'Edit privacy, return policy, shipping, about us, and contact content.'],
  ai: ['AI Shopping Assistant', 'Configure the storefront chatbot, provider, and fallback behavior.'],
};
const sanitizeBackup = (value: Settings) => {
  const result = structuredClone(value);
  for (const key of ['geminiKey', 'openAiKey', 'hasGeminiKey', 'hasOpenAiKey']) delete result[key];
  if (result.notifications && typeof result.notifications === 'object') {
    for (const key of ['callMeBotKey', 'hasCallMeBotKey']) delete (result.notifications as Settings)[key];
  }
  return result;
};

function prepare(section: typeof tabs[number][0], settings: Settings) {
  if (section !== 'home' || settings.background) return settings;
  const css = get(settings, 'announcementBar.backgroundColor', '');
  const gradient = /^linear-gradient\((\d+)deg,\s*(#[a-f0-9]{6}),\s*(#[a-f0-9]{6})\)$/i.exec(css);
  const solid = /^#[a-f0-9]{6}$/i.test(css);
  return { ...settings, background: { mode: solid ? 'solid' : 'gradient', preset: gradient ? 'custom' : 'default',
    angle: gradient ? Number(gradient[1]) : 90, start: gradient?.[2] || (solid ? css : '#204566'), end: gradient?.[3] || '#1a3a57' } };
}

export function StoreSettings({ apiFetch, products, onChanged }: { apiFetch: SettingsFetch; products: Product[]; onChanged: () => void }) {
  const path = window.location.pathname.replace(/\/$/, '');
  const section = tabs.find(([, , href]) => href === path)?.[0] ?? 'general';
  const endpoint = '/api/admin/settings/sections/' + section;
  const [data, setData] = useState<Settings>();
  const [saved, setSaved] = useState<Settings>();
  const [reset, setReset] = useState(0);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [uploads, setUploads] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const [title, description] = sectionTitles[section];

  useEffect(() => {
    const request = new AbortController();
    apiFetch(endpoint, { signal: request.signal }).then(result => {
      if (request.signal.aborted) return;
      if (!result.success || !result.data) throw new Error(result.message || 'Could not load settings.');
      const next = prepare(section,result.data);
      setData(next);
      setSaved(next);
      setMessage('');
    }).catch(error => { if (!request.signal.aborted) setMessage(error.message || 'Could not load settings.'); });
    return () => request.abort();
  }, [apiFetch, endpoint, section]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || saving || uploads) return;
    setSaving(true);
    setMessage('');
    try {
      const result = await apiFetch(endpoint, { method:'PUT', body:JSON.stringify({ data }) });
      if (!result.success || !result.data) throw new Error(result.message || 'Could not save settings.');
      const next = prepare(section,result.data);
      setData(next);
      setSaved(next);
      setReset(value=>value+1);
      setMessage('Settings saved.');
      onChanged();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save settings.'); }
    finally { setSaving(false); }
  }

  async function testEmail() {
    setTesting(true);
    setMessage('');
    try {
      const result = await apiFetch('/api/admin/settings/test-email',{method:'POST',
        body:JSON.stringify({email:get(data ?? {},'notifications.email','') || get(data ?? {},'notifications.legacyEmail','')})});
      if(!result.success)throw new Error(result.message || 'Could not send test email.');
      setMessage('Test order email sent.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not send the test email.'); }
    finally { setTesting(false); }
  }

  function exportSection() {
    if(!saved) return;
    const file = new Blob([JSON.stringify({section,version:1,data:sanitizeBackup(saved)},null,2)],{type:'application/json'});
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'settings-' + section + '.json';
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  async function importSection(file: File) {
    setMessage('');
    try {
      if(file.size>2*1024*1024)throw new Error('Choose a JSON backup up to 2 MB.');
      const backup = JSON.parse(await file.text());
      if(backup?.section!==section || backup.version!==1 || !backup.data || Array.isArray(backup.data) || typeof backup.data!=='object') {
        throw new Error('Choose a backup for this settings section.');
      }
      const next = prepare(section,sanitizeBackup(backup.data as Settings));
      setData(next);
      setReset(value=>value+1);
      setMessage('Backup loaded. Review the values and save to apply.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not import the backup.'); }
  }

  return <div className="store-settings">
    <section className="admin-card settings-backup" aria-label="JSON backup and restore by settings section">
      <div><strong>JSON backup</strong><span>{title}</span></div>
      <div className="settings-buttons">
        <button className="settings-secondary" type="button" disabled={!saved || saving} onClick={exportSection}>Export</button>
        <button className="settings-secondary" type="button" disabled={!data || saving || uploads>0} onClick={()=>picker.current?.click()}>Import</button>
        <input ref={picker} type="file" hidden accept=".json,application/json" onChange={event=>{
          const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void importSection(file);
        }} />
      </div>
    </section>
    <nav className="settings-tabs" aria-label="Settings sections">
      {tabs.map(([id,label,href])=><a key={id} href={href} aria-current={section===id?'page':undefined}>{label}</a>)}
    </nav>
    <header className="settings-title"><h1 className="admin-page-title">{title}</h1><p>{description}</p></header>
    <div className={'settings-layout' + (section==='general'?' settings-with-nav':'')}>
      {section==='general' && <aside className="admin-card settings-aside" aria-label="Settings sections">
        {generalSections.map(([id,label])=><a key={id} href={'#'+id}>{label}</a>)}
      </aside>}
      <div className="settings-main">
        {data ? <SettingsForm.Provider value={{data, edit:(key,value)=>setData(current=>current?set(current,key,value):current),
          apiFetch,mediaBusy:delta=>setUploads(current=>Math.max(0,current+delta))}}>
          <form key={reset} onSubmit={save} className="settings-form">
            {section==='general' && <GeneralSettings testEmail={()=>void testEmail()} testing={testing} />}
            {section==='home' && <HomeSettings products={products} />}
            {section==='content-pages' && <ContentSettings />}
            {section==='ai' && <AiSettings />}
            <div className="admin-card settings-save">
              <span role="status" aria-live="polite">{message}</span>
              <button className="admin-btn" disabled={saving || uploads>0}>{saving?'Saving…':section==='ai'?'Save':'Save settings'}</button>
            </div>
          </form>
        </SettingsForm.Provider> : <p role="status">{message || 'Loading settings…'}</p>}
        {section==='general' && <div className="settings-meta" aria-label="Meta integrations">
          <MetaPixelSettings apiFetch={apiFetch as Parameters<typeof MetaPixelSettings>[0]['apiFetch']} />
          <MetaCatalogSettings apiFetch={apiFetch as Parameters<typeof MetaCatalogSettings>[0]['apiFetch']} />
        </div>}
      </div>
    </div>
  </div>;
}
