import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Image as ImageIcon, MoreVertical, X } from 'lucide-react';
import { exportFeedback, importFeedback, type Feedback } from './feedback-files';
import './product-feedback.css';

const endpoint = '/api/admin/feedbacks';
const stars = (rating: number) => '★'.repeat(rating);
const unverified = 'This submission is not linked to a verified purchase. Review it carefully before publishing.';
const emptyFeedback = 'No feedback yet. Add one from a customer message or screenshot.';
const matches = (text: string, query: string) => text.normalize('NFKC').toLowerCase().includes(query);
type FeedbackProduct = { id: string; name: Feedback['product'] };
type FeedbackResponse = { success: boolean; message?: string; data?: {
  feedbacks?: Feedback[]; feedback?: Feedback; products?: FeedbackProduct[];
} | Feedback };
type Props = {
  apiFetch: (url: string, options?: RequestInit) => Promise<FeedbackResponse>;
  onChanged: () => void;
};
type Inputs = Pick<Feedback, 'productId' | 'customerName' | 'message' | 'rating' | 'image' | 'approved' | 'displayOrder'>;

function FeedbackImageButton({ row, apiFetch, busy, onOpen }: {
  row: Feedback; apiFetch: Props['apiFetch']; busy: boolean; onOpen: (row: Feedback) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [loaded, setLoaded] = useState<Feedback>();
  const path = '/' + encodeURIComponent(row.id);
  const current = loaded?.updatedAt === row.updatedAt ? loaded : undefined;
  const src = row.image || (row.hasUploadedImage ? row.approved ? '/api/store/feedback-image' + path : current?.image : '');

  useEffect(() => {
    if (!row.hasUploadedImage || row.approved || !ref.current) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      apiFetch(endpoint + path, { signal: controller.signal }).then(result => {
        const details = result.data;
        if (!controller.signal.aborted && result.success && details && 'id' in details) setLoaded(details);
      }).catch(() => {});
    });
    observer.observe(ref.current);
    return () => { observer.disconnect(); controller.abort(); };
  }, [apiFetch, path, row.approved, row.hasUploadedImage, row.updatedAt]);

  return <button ref={ref} type="button" className="feedback-image-button" aria-label="View image" title="View image"
    disabled={busy} onClick={() => onOpen(current ?? row)}>
    {src ? <img src={src} alt="" loading="lazy" /> : <ImageIcon size={21} />}
  </button>;
}

function FeedbackDialog({ children, className, label, blocked, onClose }: {
  children: ReactNode; className: string; label: string; blocked?: boolean; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return <dialog ref={ref} className={className} aria-label={label}
    onCancel={event => { event.preventDefault(); if (!blocked) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !blocked) onClose(); }}>
    {children}
  </dialog>;
}

function FeedbackForm({ products, record, onSave, onClose, busy, error }: {
  products: FeedbackProduct[]; record: Feedback | null; busy: boolean; error: string;
  onSave: (data: Inputs) => void; onClose: () => void;
}) {
  const [image, setImage] = useState(record?.image ?? '');
  const [imageError, setImageError] = useState('');
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const heading = record ? 'Edit feedback' : 'Add feedback';

  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: 'nearest' }); }, [error]);

  function changeImage(file?: File) {
    if (!file) return;
    setImageError('');
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
      setImageError('Choose a PNG, JPEG, GIF or WebP image up to 2 MB.');
      if (fileInput.current) fileInput.current.value = '';
      return;
    }
    setReading(true);
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result).replace(/^data:image\/jpg;/, 'data:image/jpeg;'));
    reader.onerror = () => setImageError('Could not read the image.');
    reader.onloadend = () => setReading(false);
    reader.readAsDataURL(file);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || reading) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    onSave({
      productId: value('product'), customerName: value('customerName'), message: value('message'),
      rating: Number(value('rating')), image, approved: form.has('approved'), displayOrder: Number(value('displayOrder')),
    });
  }

  const missingProduct = record?.productId && !products.some(product => product.id === record.productId);
  return <FeedbackDialog className="feedback-dialog" label={heading} blocked={busy} onClose={onClose}>
    <form className="feedback-form" onSubmit={submit}>
      <h2>{heading}</h2>
      {error && <p ref={errorRef} className="feedback-error" role="alert">{error}</p>}
      <label>Product *
        <select className="admin-select" name="product" required defaultValue={record?.productId ?? ''}>
          <option value="">Select product</option>
          {missingProduct && <option value={record.productId}>{record.product.en}</option>}
          {products.map(product => <option key={product.id} value={product.id}>{product.name.en}</option>)}
        </select>
      </label>
      <label>Customer name *
        <input name="customerName" className="admin-input" placeholder="e.g. Sarah M." maxLength={160} required defaultValue={record?.customerName} />
      </label>
      <label>Message *
        <textarea name="message" className="admin-textarea" placeholder="What the customer said…" maxLength={3000} required defaultValue={record?.message} />
      </label>
      <label>Rating *
        <select className="admin-select" name="rating" defaultValue={record?.rating ?? 5}>
          {[1, 2, 3, 4, 5].map(rating => <option key={rating} value={rating}>{rating} {stars(rating)}</option>)}
        </select>
      </label>
      <label>Screenshot / image
        <span className="feedback-help">Upload a screenshot of the customer's message (optional).</span>
        <input ref={fileInput} type="file" className="admin-input" accept="image/png,image/jpeg,image/jpg,image/gif,image/webp"
          disabled={busy || reading} onChange={event => changeImage(event.currentTarget.files?.[0])} />
      </label>
      {imageError && <p className="feedback-error" role="alert">{imageError}</p>}
      {image && <div className="feedback-preview">
        <img src={image} alt="Feedback preview" />
        <button type="button" className="feedback-secondary" disabled={busy || reading}
          onClick={() => { setImage(''); setImageError(''); if (fileInput.current) fileInput.current.value = ''; }}>Remove</button>
      </div>}
      <label className="feedback-checkbox"><input type="checkbox" name="approved" defaultChecked={record?.approved ?? false} /> Show on storefront home page</label>
      <label>Display order
        <input className="admin-input" name="displayOrder" type="number" min={0} step={1} defaultValue={record?.displayOrder ?? 0} />
      </label>
      <div className="feedback-buttons">
        <button className="admin-btn" disabled={busy || reading}>{record ? 'Save' : 'Add feedback'}</button>
        <button type="button" className="feedback-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      </div>
    </form>
  </FeedbackDialog>;
}

export function ProductFeedback({ apiFetch, onChanged }: Props) {
  const [feedback, setFeedback] = useState<Feedback[]>();
  const [products, setProducts] = useState<FeedbackProduct[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [editor, setEditor] = useState<Feedback | null>();
  const [lightbox, setLightbox] = useState<Feedback>();
  const [menu, setMenu] = useState<{ id: string; top: number; left: number }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const importer = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (result.success && result.data && 'feedbacks' in result.data) {
        setFeedback(result.data.feedbacks);
        setProducts(result.data.products ?? []);
      } else setMessage(result.message || 'Could not load feedback.');
    }).catch(() => { if (!controller.signal.aborted) setMessage('Could not load feedback.'); });
    return () => controller.abort();
  }, [apiFetch]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(undefined);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [menu]);

  const query = search.trim().normalize('NFKC').toLowerCase();
  const rows = (feedback ?? []).filter(row =>
    (status === 'all' || (status === 'published') === row.approved) &&
    [row.product.en, row.product.ar, row.customerName, row.message].some(value => matches(value, query)))
    .sort((a, b) => a.displayOrder - b.displayOrder || b.createdAt.localeCompare(a.createdAt));

  async function run(action: () => Promise<void>, confirmation = '') {
    setBusy(true);
    setMessage('');
    setMenu(undefined);
    try {
      await action();
      setMessage(confirmation);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not complete the action.');
    } finally {
      setBusy(false);
    }
  }

  async function withImage(row: Feedback) {
    if (!row.hasUploadedImage) return row;
    const result = await apiFetch(endpoint + '/' + encodeURIComponent(row.id));
    if (!result.success || !result.data || !('id' in result.data)) {
      throw new Error(result.message || 'Could not open the image.');
    }
    return result.data;
  }

  async function mutate(method: string, path: string, payload?: unknown) {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    if (body && new Blob([body]).size > 4 * 1024 * 1024) throw new Error('Split the import into smaller files.');
    const result = await apiFetch(endpoint + path, { method, body });
    const data = result.data;
    if (!result.success || !data) throw new Error(result.message || 'Could not save feedback.');
    if ('feedbacks' in data) setFeedback(data.feedbacks);
    if ('feedback' in data && data.feedback) {
      const created = data.feedback;
      setFeedback(current => [...(current ?? []), created]);
    }
    onChanged();
  }

  const save = (input: Inputs) => void run(async () => {
    await mutate(editor ? 'PUT' : 'POST', editor ? '/' + encodeURIComponent(editor.id) : '', input);
    setEditor(undefined);
  }, 'Feedback saved.');
  const closeEditor = () => { setEditor(undefined); setMessage(''); };

  return <section className="feedback-admin">
    <header className="feedback-header">
      <div>
        <h1 className="admin-page-title">Product feedback</h1>
        <p>Review customer submissions before publishing. Verified purchase is shown separately so you can judge trust at a glance.</p>
      </div>
      <button className="admin-btn" disabled={busy || !feedback || !products.length} onClick={() => { setMessage(''); setEditor(null); }}>Add feedback</button>
    </header>
    <div className="admin-card feedback-filters">
      <input className="admin-input" aria-label="Search" placeholder="Search" value={search} onChange={event => setSearch(event.target.value)} />
      <label>Status
        <select className="admin-select" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">All</option><option value="published">Published</option><option value="pending">Pending review</option>
        </select>
      </label>
      <button className="feedback-secondary" disabled={busy || !feedback}
        onClick={() => void run(async () => exportFeedback(await Promise.all(rows.map(withImage))))}>Export</button>
      <button className="feedback-secondary" disabled={busy || !feedback} onClick={() => importer.current?.click()}>Import</button>
      <input ref={importer} hidden type="file" accept=".csv,.xlsx,.xls" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void run(async () => mutate('POST', '/import', { feedbacks: await importFeedback(file) }), 'Import complete.');
      }} />
    </div>
    {editor === undefined && message && <p className="feedback-notice" role="status">{message}</p>}
    <div className="admin-card feedback-table-card">
      {!feedback ? <p role="status">{message ? 'Feedback is unavailable.' : 'Loading feedback…'}</p> :
        <div className="admin-table-wrap feedback-table-wrap"><table className="admin-table feedback-table">
          <thead><tr><th>Product</th><th>Customer name</th><th>Message</th><th>Trust</th>
            <th>Rating</th><th>Screenshot / image</th><th>On home page</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={8}>{emptyFeedback}</td></tr>}
            {rows.map(row => {
              const path = '/' + encodeURIComponent(row.id);
              return <tr key={row.id}>
                <td><strong>{row.product.en}</strong></td><td>{row.customerName}</td><td className="feedback-text">{row.message}</td>
                <td><span className={'feedback-trust' + (row.verifiedPurchase ? ' is-verified' : '')}
                  title={row.verifiedPurchase ? 'This customer purchased this product.' : unverified}>
                  {row.verifiedPurchase ? 'Verified purchase' : 'Unverified'}
                </span></td>
                <td className="feedback-stars" aria-label={row.rating + ' out of 5 stars'}>{stars(row.rating)}</td>
                <td>{row.image || row.hasUploadedImage ? <FeedbackImageButton row={row} apiFetch={apiFetch} busy={busy}
                  onOpen={imageRow => void run(async () => setLightbox(await withImage(imageRow)))} /> : '—'}</td>
                <td><button className="feedback-secondary feedback-status" title={row.approved ? 'Unpublish' : 'Publish'}
                  disabled={busy} onClick={() => void run(() => mutate('PATCH', path, { approved: !row.approved }))}>
                  {row.approved ? 'Published' : 'Pending review'}
                </button></td>
                <td><div onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenu(undefined); }}
                  onKeyDown={event => {
                    if (event.key === 'Escape') { setMenu(undefined); event.currentTarget.querySelector('button')?.focus(); }
                  }}>
                  <button className="feedback-secondary feedback-more" aria-label="Actions" title="Actions" aria-haspopup="menu"
                    aria-expanded={menu?.id === row.id} disabled={busy} onClick={event => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      const top = rect.bottom + 84 < window.innerHeight ? rect.bottom + 4 : rect.top - 84;
                      setMenu(menu?.id === row.id ? undefined : { id: row.id, left: Math.max(8, rect.right - 132), top });
                    }}><MoreVertical size={16} /></button>
                  {menu?.id === row.id && <div className="feedback-menu" role="menu" style={{ left: menu.left, top: menu.top }}>
                    <button type="button" role="menuitem" onClick={() => void run(async () => setEditor(await withImage(row)))}>Edit</button>
                    <button type="button" role="menuitem" onClick={() => {
                      setMenu(undefined);
                      if (window.confirm('Delete this feedback?')) void run(() => mutate('DELETE', path), 'Feedback deleted.');
                    }}>Delete</button>
                  </div>}
                </div></td>
              </tr>;
            })}
          </tbody>
        </table></div>}
    </div>
    {editor !== undefined && <FeedbackForm products={products} record={editor} busy={busy} error={message}
      onSave={save} onClose={closeEditor} />}
    {lightbox && <FeedbackDialog className="feedback-lightbox" label="Feedback image" onClose={() => setLightbox(undefined)}>
      <button type="button" aria-label="Close" onClick={() => setLightbox(undefined)}><X size={20} /></button>
      <img src={lightbox.image} alt="Feedback screenshot" />
    </FeedbackDialog>}
  </section>;
}
