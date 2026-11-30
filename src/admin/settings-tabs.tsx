import { useState, type ReactNode } from 'react';
import type { Product } from '../types';
import { RichTextEditor } from './RichTextEditor';
import { Field, Localized, Numeric, Section, Secret, Select, Toggle, Media, ListText, get, useSettingsForm, type Settings } from './settings-controls';

export const generalSections = [
  ['store-information','Store information'], ['search-appearance','Search appearance'], ['checkout','Checkout & discounts'],
  ['payment-methods','Payment methods'], ['inventory','Inventory & alerts'], ['live-viewers','Live viewers (AOV boost)'],
  ['footer','Footer & storefront'], ['email','Email notifications'], ['coming-soon','Storefront coming soon'], ['analytics','Analytics & tracking'],
] as const;

const notifyFields = [
  ['newOrders', 'New orders'], ['cancellations', 'Order cancellations'], ['refunds', 'Refund requests and updates'],
  ['feedback', 'New product reviews / feedback'], ['subscribers', 'New newsletter subscribers'], ['contact', 'Contact form messages'],
];
const mediaOptions: Array<[string,string]> = [['image','Image'],['video','Video']];
const languages = { en: '', ar: '' };

function Rows({ path, addLabel, empty, children, ordered = false }: {
  path: string; addLabel: string; empty: Settings; children: (prefix: string, row: Settings, index: number) => ReactNode; ordered?: boolean;
}) {
  const { data, edit } = useSettingsForm();
  const rows = get<Settings[]>(data, path, []);
  const reorder = (index: number, to: number) => {
    if (index === to || to < 0 || to >= rows.length) return;
    const next = [...rows];
    const [item] = next.splice(index, 1);
    next.splice(to, 0, item);
    edit(path, next);
  };
  return <div className="settings-rows">
    {rows.map((row, index) => <div className="settings-row" key={index}>
      {children(path + '.' + index, row, index)}
      <div className="settings-buttons">
        {ordered && <>
          <button type="button" className="settings-secondary" disabled={!index} onClick={() => reorder(index, index - 1)}>Move up</button>
          <button type="button" className="settings-secondary" disabled={index + 1 === rows.length} onClick={() => reorder(index, index + 1)}>Move down</button>
        </>}
        <button type="button" className="settings-secondary settings-danger" onClick={() => edit(path, rows.filter((_, i) => i !== index))}>
          {path === 'suggestedQuestions' ? 'Remove' : 'Delete'}
        </button>
      </div>
    </div>)}
    <button type="button" className="settings-secondary" onClick={() => edit(path, [...rows, structuredClone(empty)])}>{addLabel}</button>
  </div>;
}

function SearchAppearance() {
  const { data } = useSettingsForm();
  const seo = 'seoSettings.';
  const meta = (path: string, title: string) => <>
    <Localized path={seo + path + '.title'} label={title + ' title'} limit={70} />
    <Localized path={seo + path + '.description'} label={title + ' description'} limit={180} multiline />
  </>;
  return <Section title="Search appearance" id="search-appearance" description="Edit the titles, descriptions, and sharing details customers see in search and link previews.">
    <h3>Homepage</h3>
    <div className="settings-seo-preview" aria-label="Search engine preview">
      <small>{window.location.host}</small>
      <strong>{get(data, seo + 'homePageMeta.title.en', '') || get(data, 'storeName.en', 'Nisa')}</strong>
      <span>{get(data, seo + 'homePageMeta.description.en', '') || get(data, seo + 'defaultMetaDescription.en', '')}</span>
    </div>
    {meta('homePageMeta', 'Homepage')}
    <h3>Fallback meta and sharing</h3>
    <Localized path={seo + 'defaultMetaDescription'} label="Default description" limit={180} multiline />
    <Localized path={seo + 'defaultMetaKeywords'} label="Default keywords" limit={500} />
    <Select path={seo + 'twitterCard'} label="Social preview card" options={ [['summary_large_image','Large image'],['summary','Small summary']] } />
    <Media path={seo + 'ogImage'} label="Default social share image" note="Recommended size 1200×630 px." />
    <h3>Catalog and products</h3>
    {meta('catalogPageMeta', 'Catalog')}
    <Localized path={seo + 'productPageMeta.titleSuffix'} label="Product title suffix" limit={70} />
    <h3>Status pages</h3>
    {meta('comingSoonPageMeta', 'Coming-soon')}{meta('underConstructionPageMeta', 'Under-construction')}
  </Section>;
}

export function GeneralSettings({ testEmail, testing }: { testEmail: () => void; testing: boolean }) {
  const { data } = useSettingsForm();
  const currency = get(data, 'currency', 'EGP');
  const currencies = [...new Set([currency,'EGP','USD','EUR','GBP','SAR','AED','KWD','QAR','BHD','OMR','JOD','LYD','CAD','AUD','TRY','MAD'])];
  const welcome = get(data,'signupWelcome.enabled',false);
  const pending = get(data,'notifications.pendingEnabled',false);
  return <>
    <Section title="Store information" id="store-information" description="Store info, delivery fee, payment methods, and alerts.">
      <Localized path="storeName" label="Store name" limit={200} long />
      <div className="settings-grid">
        <Select path="currency" label="Currency code" options={currencies.map(code => [code,code])} />
        <Field path="currencySymbol" label="Currency symbol" placeholder="LE" note="Shown next to prices on the storefront." />
      </div>
      <div className="settings-grid">
        <Media path="logo" label="Logo" button="Choose File" limit={2} note="PNG, JPG, GIF or WebP up to 2 MB." />
        <Media path="favicon" label="Favicon" button="Choose File" optionalIcon limit={0.5} note="Square browser icon, recommended 32×32 px, up to 512 KB." />
      </div>
    </Section>
    <SearchAppearance />
    <Section title="Checkout & discounts" id="checkout" description="Configure discount codes and the one-time welcome offer for customers signed in at checkout.">
      <Toggle path="discountCodeSupported" label="Allow customers to enter discount codes at checkout" />
      <Toggle path="signupWelcome.enabled" label="Offer a one-time welcome discount after signup (first qualifying order, logged-in checkout only)" />
      {welcome && <div className="settings-grid">
        <Numeric path="signupWelcome.percent" label="Welcome discount (%)" max={100} />
        <Numeric path="signupWelcome.minOrderAmount" label="Minimum cart subtotal before discount (same currency as store)" step={0.01} />
        <Field path="signupWelcome.code" label="Public welcome code (optional)" placeholder="WELCOME10" limit={40} />
      </div>}
    </Section>
    <Section title="Payment methods" id="payment-methods" description="Manage delivery fees per city in the Cities page.">
      <Toggle path="payment.cod" label="Cash on Delivery" />
      <Toggle path="payment.instapay" label="InstaPay" />
      <Field path="payment.instapayNumber" label="InstaPay number" placeholder="Phone or account number" disabled={!get(data,'payment.instapay',false)} />
    </Section>
    <Section title="Inventory & alerts" id="inventory">
      <div className="settings-grid"><Numeric path="lowStockThreshold" label="Low stock threshold" />
        <Numeric path="stockInfoThreshold" label="Show exact stock when at or below" /></div>
    </Section>
    <Section title="Live viewers (AOV boost)" id="live-viewers" description="Display actual product-page viewers once the minimum is reached.">
      <Toggle path="liveViewers.enabled" label="Enable live viewers on product details" />
      <Numeric path="liveViewers.minThreshold" label="Minimum viewers to show" min={1} />
    </Section>
    <Section title="Footer & storefront" id="footer">
      <h3>Quick links</h3>
      <Rows path="quickLinks" addLabel="Add link" empty={{ label: languages, url: '', section: '' }}>
        {prefix => <div className="settings-grid">
          <Localized path={prefix + '.label'} label="Label" />
          <Field path={prefix + '.url'} label="URL" placeholder="/page/privacy" />
          <Select path={prefix + '.section'} label="Footer section" options={ [
            ['','Ungrouped (legacy)'],['shop','Shop'],['company','Company'],['support','Support'],['policies','Policies'],
          ] } />
        </div>}
      </Rows>
      <h3>Show social icons in storefront header/footer</h3>
      <div className="settings-grid">
        <Field path="socialLinks.facebook" label="Facebook URL" placeholder="https://facebook.com/..." />
        <Field path="socialLinks.instagram" label="Instagram URL" placeholder="https://instagram.com/..." />
        <Field path="socialLinks.telegram" label="Telegram username" placeholder="mystore" />
        <Field path="socialLinks.whatsapp" label="WhatsApp number" placeholder="201012345678" />
      </div>
      <Toggle path="showSocialLinks" label="Show social icons in storefront header/footer" />
      <Toggle path="newsletterEnabled" label="Enable newsletter signup on storefront" />
      <Toggle path="pricingPageEnabled" label="Show Plans & pricing on storefront" />
      <Toggle path="paymentMethodsDisplay.enabled" label="Show accepted payment-method icons in the footer" />
      <ListText path="paymentMethodsDisplay.icons" label="Payment icons" placeholder="visa, mastercard, amex, paypal, instapay, cod"
        by="word" disabled={!get(data,'paymentMethodsDisplay.enabled',false)} />
    </Section>
    <Section title="Email notifications" id="email" description="Send alerts through the SMTP or Resend settings configured on the server.">
      <Field path="notifications.email" label="Notification email address" type="email" placeholder="admin@example.com" />
      <h3>Send me emails for:</h3>
      <div className="settings-grid">{notifyFields.map(([key,label]) => <Toggle key={key} path={'notifications.'+key} label={label} />)}</div>
      <Field path="notifications.legacyEmail" label="Legacy notification email (order-only)" type="email" placeholder="admin@example.com" />
      <div><button className="settings-secondary" type="button" disabled={testing} onClick={testEmail}>{testing ? 'Sending…' : 'Send test order email'}</button></div>
      <h3>WhatsApp alert (new orders)</h3>
      <Toggle path="notifications.whatsappEnabled" label="Send me a WhatsApp message when a customer places an order" />
      <div className="settings-grid">
        <Field path="notifications.whatsappNumber" label="Your WhatsApp number (international, digits only)" placeholder="201012345678" />
        <Secret path="notifications.callMeBotKey" label="CallMeBot API key" saved={get(data,'notifications.hasCallMeBotKey',false)} />
      </div>
      <h3>Pending order reminder</h3>
      <Toggle path="notifications.pendingEnabled" label="Remind me when an order stays Pending too long" />
      <Numeric path="notifications.pendingMinutes" label="Remind after (minutes)" min={5} max={10080} disabled={!pending} />
      <Toggle path="notifications.pendingWhatsapp" label="Also send the reminder to my WhatsApp" disabled={!pending} />
    </Section>
    <Section title="Storefront coming soon" id="coming-soon">
      <Toggle path="comingSoonMode" label="Enable coming soon mode for storefront" />
      {get(data,'comingSoonMode',false) && <Localized path="comingSoonMessage" label="Coming soon message" long multiline />}
      <h3>Storefront under construction</h3>
      <Toggle path="underConstructionMode" label="Enable under construction mode for storefront" />
      {get(data,'underConstructionMode',false) && <Localized path="underConstructionMessage" label="Under construction message" long multiline />}
    </Section>
    <Section title="Analytics & tracking" id="analytics">
      <Field path="googleAnalyticsId" label="Google Analytics 4 Measurement ID" placeholder="G-XXXXXXXXXX" />
    </Section>
  </>;
}

function Background() {
  const { data, edit } = useSettingsForm();
  const mode = get<string>(data, 'background.mode', 'gradient');
  const custom = get(data,'background.preset','custom') === 'custom';
  return <fieldset className="settings-background"><legend>Background (color or gradient)</legend>
    <div className="settings-buttons">
      {['solid','gradient'].map(type => <label key={type} className="settings-checkbox">
        <input type="radio" name="announcement-bg" checked={mode === type} onChange={() => edit('background.mode',type)} />
        {type === 'solid' ? 'Solid color' : 'Gradient'}
      </label>)}
    </div>
    {mode === 'gradient' && <Select path="background.preset" label="Preset" options={ [['default','Default gradient'],['custom','Custom gradient']] } />}
    {mode === 'solid' && <Field path="background.start" label="Color" type="color" />}
    {mode === 'gradient' && custom && <div className="settings-grid">
      <Numeric path="background.angle" label="Angle (degrees)" max={360} />
      <Field path="background.start" label="Start color" type="color" /><Field path="background.end" label="End color" type="color" />
    </div>}
    {mode === 'gradient' && <button type="button" className="settings-secondary" onClick={() => edit('background.preset','default')}>Use default gradient</button>}
  </fieldset>;
}

function BannerText({ prefix, headline = 'Title' }: { prefix: string; headline?: string }) {
  return <>
    <Localized path={prefix+'.title'} label={headline} />
    <Localized path={prefix+'.subtitle'} label="Subtitle" />
    <Localized path={prefix+'.ctaLabel'} label="Button label" />
    <Field path={prefix+'.ctaUrl'} label="Button link URL" placeholder="/catalog or https://..." />
  </>;
}

function PromoProducts({ products }: { products: Product[] }) {
  const { data, edit } = useSettingsForm();
  const selected = get<string[]>(data,'promoProductIds',[]);
  const [dragging,setDragging] = useState<string>();
  const move = (value: string, before: string) => {
    const target = selected.indexOf(before);
    if (target < 0 || before === value) return;
    const next = selected.filter(item => item !== value);
    next.splice(target,0,value);
    edit('promoProductIds',next);
  };
  return <div className="settings-rows">
    <h3>Products below banner</h3>
    {selected.map((id,index) => <div className="settings-product-row" key={id} onDragOver={e=>e.preventDefault()} onDrop={event=>{
      event.preventDefault(); if(dragging) move(dragging,id); setDragging(undefined);
    }}>
      <button type="button" className="settings-secondary settings-grip" aria-label="Drag to reorder" draggable
        onDragStart={event=>{event.dataTransfer.setData('text/plain',id);setDragging(id);}} onDragEnd={()=>setDragging(undefined)}
        onKeyDown={event=>{if(event.key==='ArrowUp'&&index>0){event.preventDefault();move(id,selected[index-1]);}
          if(event.key==='ArrowDown'&&index<selected.length-1){event.preventDefault();move(id,selected[index+1]);}}}>⠿</button>
      <span>{products.find(product=>product.id===id)?.name.en || id}</span>
      <button type="button" className="settings-secondary" aria-label="Remove product" onClick={() => edit('promoProductIds',selected.filter(value=>value!==id))}>×</button>
    </div>)}
    <label className="settings-field">Pick a product
      <select className="admin-select" value="" onChange={event=>{if(event.target.value)edit('promoProductIds',[...selected,event.target.value]);}}>
        <option value="">Select product</option>{products.filter(product=>product.status==='ACTIVE'&&!selected.includes(product.id))
          .map(product=><option value={product.id} key={product.id}>{product.name.en}</option>)}
      </select>
    </label>
  </div>;
}

export function HomeSettings({ products }: { products: Product[] }) {
  const { data, edit } = useSettingsForm();
  const single = get<string>(data,'seasonalFloatingIcons.mode','multiple') === 'single';
  return <>
    <Section title="Announcement bar" description="Short text banner at the top of the storefront.">
      <Toggle path="announcementBar.enabled" label="Show announcement bar" />
      <Localized path="announcementBar.text" label="Text" long />
      <Background />
    </Section>
    <Section title="Seasonal floating icons">
      <Toggle path="seasonalFloatingIcons.enabled" label="Enable floating background icons" />
      <Select path="seasonalFloatingIcons.mode" label="Icon mode" options={ [['single','Single icon'],['multiple','Multiple icons']] } />
      {single ? <label className="settings-field">Single icon<input className="admin-input" value={get<string[]>(data,'seasonalFloatingIcons.icons',[])[0]||''}
        onChange={event=>edit('seasonalFloatingIcons.icons',[event.target.value])} /></label> :
        <ListText path="seasonalFloatingIcons.icons" label="Multiple icons (one per line)" by="line" placeholder={'🌙\n⭐\n✨'} />}
      <div>{get<string[]>(data,'seasonalFloatingIcons.icons',[]).join(' ')}</div>
    </Section>
    <Section title="Hero section" description="Set the image or video, headline, and button for each slide.">
      <h3>Hero blocks (Shopify style)</h3>
      <Rows path="hero.sections" addLabel="Add hero block" empty={{ enabled:true, mediaType:'image', title:languages,subtitle:languages,ctaLabel:languages }} ordered>
        {prefix => <>
          <Select path={prefix+'.mediaType'} label="Block media type" options={mediaOptions} />
          <Toggle path={prefix+'.enabled'} label="Show hero section on storefront" />
          {get<string>(data,prefix+'.mediaType','image') === 'video' ? <Media path={prefix+'.video'} label="Block media file" video button="Upload video" limit={24} /> :
            <div className="settings-grid"><Media path={prefix+'.image'} label="Block media file" /><Media path={prefix+'.imageMobile'} label="Mobile image (optional)" /></div>}
          <BannerText prefix={prefix} headline="Headline" />
        </>}
      </Rows>
    </Section>
    <Section title="Promotional banner">
      <Toggle path="promoBanner.enabled" label="Show promotional banner" />
      <div className="settings-grid"><Media path="promoBanner.image" label="Desktop image" /><Media path="promoBanner.imageMobile" label="Mobile image (optional)" /></div>
      <BannerText prefix="promoBanner" />
      <PromoProducts products={products} />
    </Section>
    <Section title="Best Sellers">
      <Toggle path="features.bestSellersEnabled" label="Show Best Sellers section" />
      <Numeric path="features.bestSellersLimit" label="Products to show" min={1} max={100} />
    </Section>
    <Section title="Customer feedback">
      <Toggle path="features.feedbackSectionEnabled" label="Show feedback section on home page" />
      <Numeric path="features.feedbackDisplayLimit" label="Feedback items to show" note="0 = show all approved feedback." />
    </Section>
    <Section title="Our collection">
      <h3>Collections</h3>
      <Rows path="homeCollections" addLabel="Add collection" empty={{title:languages,url:'',defaultMediaType:'image',hoverMediaType:'image'}} ordered>
        {prefix=><>
          <Localized path={prefix+'.title'} label="Title" />
          <Field path={prefix+'.url'} label="Collection link" placeholder="/category/summer" />
          <div className="settings-grid">
            <Media path={prefix+'.image'} label="Desktop image" /><Media path={prefix+'.imageMobile'} label="Mobile image (optional)" />
            <Media path={prefix+'.hoverImage'} label="Hover image" /><Media path={prefix+'.video'} label="Default video" video button="Upload video" limit={24} />
            <Media path={prefix+'.hoverVideo'} label="Hover video" video button="Upload video" limit={24} />
          </div>
          <h3>Card Display Settings</h3>
          <div className="settings-grid"><Select path={prefix+'.defaultMediaType'} label="Default (what shows first)" options={mediaOptions} />
            <Select path={prefix+'.hoverMediaType'} label="Hover (what shows on hover)" options={mediaOptions} /></div>
        </>}
      </Rows>
    </Section>
  </>;
}

const pages: Record<string,string> = {
  privacy:'Privacy policy','return-policy':'Return policy','shipping-policy':'Shipping and return policy',about:'About us',contact:'Contact',
};
export function ContentSettings() {
  const { data, edit } = useSettingsForm();
  const all = get<Settings[]>(data,'pages',[]);
  const [active, setActive] = useState('privacy');
  const index = all.findIndex(page=>page.slug===active);
  if (index < 0) return null;
  const prefix = 'pages.'+index;
  return <Section title={pages[active]} description={'Storefront URL: /page/'+active}>
    <nav className="settings-buttons" aria-label="Content page tabs">
      {all.map(page=>{const slug=String(page.slug);return <button type="button" className={slug===active?'admin-btn':'settings-secondary'}
        key={slug} aria-pressed={slug===active} onClick={()=>setActive(slug)}>{pages[slug]||slug}</button>;})}
    </nav>
    <div className="settings-grid"><Field path={prefix+'.title_en'} label="Page title (English)" /><Field path={prefix+'.title_ar'} label="Page title (Arabic)" /></div>
    {(['en','ar'] as const).map(language=><RichTextEditor key={active+language}
      label={language==='ar'?'Content (Arabic)':'Content (English)'} dir={language==='ar'?'rtl':'ltr'}
      value={get(data,prefix+'.content_'+language,'')} onChange={value=>edit(prefix+'.content_'+language,value)} />)}
  </Section>;
}

const providers: Array<[string,string]> = [['gemini','Google Gemini (default)'],['openai','OpenAI-compatible (Hetzner / Ollama / vLLM)']];
export function AiSettings() {
  const { data } = useSettingsForm();
  return <Section title="AI Assistant">
    <Toggle path="enabled" label="Enable AI assistant on storefront" />
    <Toggle path="rewrite" label="Understand / rewrite customer questions before catalog lookup" />
    <div className="settings-grid">
      <Select path="primary" label="Primary AI provider" options={providers} />
      <Select path="fallback" label="Fallback provider" options={ [['none','None — do not fall back'],...providers] } />
    </div>
    <h3>OpenAI-compatible endpoint</h3>
    <div className="settings-grid">
      <Field path="baseUrl" label="Base URL" placeholder="https://inference.hetzner.com/api/v1" />
      <Field path="model" label="Model name" placeholder="llama3.2" />
      <Secret path="openAiKey" label="API key (OpenAI-compatible)" saved={get(data,'hasOpenAiKey',false)} />
    </div>
    <Toggle path="autoClose" label="Auto-close inactive chats (recommended)" />
    <Numeric path="idleMinutes" label="Close after (minutes of inactivity)" min={5} max={1440} disabled={!get(data,'autoClose',true)} />
    <Secret path="geminiKey" label="Gemini API key" saved={get(data,'hasGeminiKey',false)} showButton />
    <div className="settings-grid">
      <Field path="name" label="Assistant name" placeholder="nisa-assistant" />
      <Field path="agentName" label="Team agent name" placeholder="Sara from Nisa" />
    </div>
    <Localized path="greeting" label="Greeting message" long />
    <Field path="instructions" label="Custom instructions for the AI" multiline limit={6000} />
    <Localized path="sizeGuide" label="Size guide answer" multiline />
    <Localized path="inspection" label="Inspection-on-delivery answer" multiline />
    <h3>Suggested questions (chips shown to customers)</h3>
    <Rows path="suggestedQuestions" addLabel="Add question" empty={languages}>
      {prefix=><Localized path={prefix} label="Question" />}
    </Rows>
  </Section>;
}
