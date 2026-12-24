import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import type { Category, Product } from '../types';
import { RichTextEditor } from './RichTextEditor';

interface Props {
  product: Partial<Product>;
  categories: Category[];
  saving?: boolean;
  error?: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<{
    success: boolean;
    data?: { id?: string; url?: string };
    message?: string;
  }>;
  onCancel: () => void;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
}

const SUGGESTED_SIZES = ['One Size', 'S/M', 'L/XL', 'S', 'M', 'L', 'XL'];
const mediaChunk = 600 * 1024;
const maxProductImageBytes = 5 * 1024 * 1024;
const supportedImageTypes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp']);

async function encodeBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let value = '';
  for (let index = 0; index < bytes.length; index += 16384) {
    value += String.fromCharCode(...bytes.subarray(index, index + 16384));
  }
  return btoa(value);
}

async function uploadProductImage(
  file: File,
  apiFetch: Props['apiFetch'],
  lang: 'en' | 'ar'
) {
  if (!supportedImageTypes.has(file.type)) {
    throw new Error(lang === 'ar' ? 'اختر صورة PNG أو JPG أو GIF أو WebP.' : 'Choose a PNG, JPG, GIF, or WebP image.');
  }
  if (file.size === 0 || file.size > maxProductImageBytes) {
    throw new Error(lang === 'ar' ? 'الحد الأقصى لحجم الصورة 5 ميجابايت.' : 'Each image must be 5 MB or smaller.');
  }

  const mime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  const total = Math.ceil(file.size / mediaChunk);
  let id = '';
  let url = '';
  for (let index = 0; index < total; index++) {
    const chunk = await encodeBase64(file.slice(index * mediaChunk, (index + 1) * mediaChunk));
    const result = await apiFetch('/api/admin/settings/media', {
      method: 'POST',
      body: JSON.stringify({ id, mime, total, index, chunk }),
    });
    if (!result.success || !result.data?.id) {
      throw new Error(result.message || (lang === 'ar' ? 'تعذر رفع الصورة.' : 'Could not upload the image.'));
    }
    id = result.data.id;
    if (index === total - 1) {
      if (!result.data.url) throw new Error(lang === 'ar' ? 'لم يكتمل رفع الصورة.' : 'The image upload did not finish.');
      url = result.data.url;
    }
  }
  return url;
}

const COPY = {
  en: {
    back: '← Back to products',
    editTitle: 'Edit product',
    newTitle: 'New product',
    subtitle: 'Create and manage your catalog.',
    basicInfo: 'Basic info',
    nameEn: 'Name (EN)',
    nameAr: 'Name (AR)',
    categories: 'Collections / Categories (select one or more)',
    status: 'Status',
    newArrival: 'New arrival',
    description: 'Description',
    details: 'Fabric & Details',
    washingTips: 'Care & Washing',
    seo: 'SEO & Slugs',
    slugEn: 'Slug (EN)',
    slugAr: 'Slug (AR)',
    pricing: 'Pricing',
    price: 'Price (EGP)',
    discountPrice: 'Discount price (optional)',
    inventory: 'Inventory',
    stock: 'Stock',
    variantStock: 'Stock by color and size',
    variants: 'Variants',
    sizes: 'Sizes',
    addSize: 'Add size',
    colors: 'Colors',
    addColor: 'Add color',
    images: 'Images',
    imagesHint: 'Drag images or use ↑/↓ to change their order. #1 is Primary, #2 is Hover.',
    addImagePlaceholder: '/uploads/products/... or https://...',
    addImage: 'Add image',
    cardDisplay: 'Card display settings',
    cardDefault: 'Card default image',
    cardHover: 'Card hover image',
    autoFirst: 'Auto (#1)',
    autoSecond: 'Auto (#2)',
    save: 'Save changes',
    create: 'Create product',
    saving: 'Saving…',
    cancel: 'Cancel',
  },
  ar: {
    back: '→ العودة إلى المنتجات',
    editTitle: 'تعديل المنتج',
    newTitle: 'منتج جديد',
    subtitle: 'أنشئ وأدر كتالوج منتجاتك.',
    basicInfo: 'المعلومات الأساسية',
    nameEn: 'الاسم (إنجليزي)',
    nameAr: 'الاسم (عربي)',
    categories: 'الكوليكشنز / الأقسام (يمكنك اختيار أكثر من قسم)',
    status: 'الحالة',
    newArrival: 'وصل حديثًا',
    description: 'الوصف',
    details: 'الخامة والتفاصيل',
    washingTips: 'تعليمات العناية والغسيل',
    seo: 'الروابط (SEO)',
    slugEn: 'الرابط (EN)',
    slugAr: 'الرابط (AR)',
    pricing: 'التسعير',
    price: 'السعر (جنيه)',
    discountPrice: 'سعر الخصم (اختياري)',
    inventory: 'المخزون',
    stock: 'الكمية المتاحة',
    variantStock: 'المخزون حسب اللون والمقاس',
    variants: 'المتغيرات (المقاسات والألوان)',
    sizes: 'المقاسات',
    addSize: 'إضافة مقاس',
    colors: 'الألوان',
    addColor: 'إضافة لون',
    images: 'الصور',
    imagesHint: 'اسحب الصور أو استخدم أزرار ↑/↓ لترتيبها. الصورة #1 هي الرئيسية، و#2 عند التمرير.',
    addImagePlaceholder: '/uploads/products/... أو https://...',
    addImage: 'إضافة صورة',
    cardDisplay: 'إعدادات عرض البطاقة',
    cardDefault: 'الصورة الرئيسية للبطاقة',
    cardHover: 'صورة التمرير للبطاقة',
    autoFirst: 'تلقائي (#1)',
    autoSecond: 'تلقائي (#2)',
    save: 'حفظ التغييرات',
    create: 'إنشاء المنتج',
    saving: 'جاري الحفظ…',
    cancel: 'إلغاء',
  },
} as const;

function buildSyncedVariants(
  nextSizes: string[],
  nextColors: Product['colors'],
  existing: Product['variants'] = []
): Product['variants'] {
  if (!nextColors.length && !nextSizes.length) return [];
  const effectiveColors = nextColors.length ? nextColors.map((c) => c.color) : ['Default'];
  const effectiveSizes = nextSizes.length ? nextSizes : ['One Size'];
  const result: Product['variants'] = [];
  for (const color of effectiveColors) {
    for (const size of effectiveSizes) {
      const match = existing.find(
        (v) =>
          v.color.trim().toLowerCase() === color.trim().toLowerCase() &&
          v.size.trim().toLowerCase() === size.trim().toLowerCase()
      );
      const stock = match ? Math.max(0, Number(match.stock) || 0) : 0;
      result.push({ color, size, stock, outOfStock: stock <= 0 });
    }
  }
  return result;
}

function hydrateDraftVariants(p: Partial<Product>): Partial<Product> {
  const nextSizes = p.sizes ?? [];
  const nextColors = p.colors ?? [];
  if (!nextColors.length && !nextSizes.length) return p;
  const variants = buildSyncedVariants(nextSizes, nextColors, p.variants ?? []);
  const stock = variants.length ? variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0) : (p.stock ?? 0);
  return { ...p, variants, stock };
}

export function ProductFormPage({ product, categories, saving, error, apiFetch, onCancel, onSave }: Props) {
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'
  );
  const [draft, setDraft] = useState<Partial<Product>>(() => hydrateDraftVariants(product));
  const [newSize, setNewSize] = useState('');
  const [newColor, setNewColor] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newVideoUrl, setNewVideoUrl] = useState('');
  const [assignColor, setAssignColor] = useState('');
  const [filterColor, setFilterColor] = useState('');
  const [dropActive, setDropActive] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(hydrateDraftVariants(product));
  }, [product.id]);

  useEffect(() => {
    const shell = document.querySelector('.admin-shell');
    if (!shell) return;
    const sync = () => setLang(shell.getAttribute('dir') === 'rtl' ? 'ar' : 'en');
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(shell, { attributes: true, attributeFilter: ['dir'] });
    return () => obs.disconnect();
  }, []);

  const t = COPY[lang];
  const isEdit = Boolean(draft.id);

  const currentCategoryIds = draft.categoryIds?.length
    ? draft.categoryIds
    : draft.categoryId
      ? [draft.categoryId]
      : [];

  const images = draft.images?.length
    ? draft.images
    : ([draft.defaultImage, draft.hoverImage].filter(Boolean) as string[]);

  const sizes = draft.sizes?.length ? draft.sizes : [];
  const colors = draft.colors ?? [];
  const imageColors = draft.imageColors ?? [];
  const videos = draft.videos ?? [];

  const updateImages = (next: string[], nextImageColors?: string[]) => {
    setDraft((prev) => ({
      ...prev,
      images: next,
      ...(nextImageColors ? { imageColors: nextImageColors } : {}),
      defaultImage: next[0] || '',
      hoverImage: next[1] || '',
    }));
  };

  const moveImage = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    const next = [...images];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    const nextColors = [...imageColors];
    if (nextColors.length) {
      const [movedColor] = nextColors.splice(from, 1);
      nextColors.splice(to, 0, movedColor ?? '');
    }
    updateImages(next, nextColors);
  };

  const uploadImages = async (files: File[]) => {
    const supported = files.filter((file) => supportedImageTypes.has(file.type));
    if (!supported.length) {
      setUploadError(lang === 'ar' ? 'اختر صور PNG أو JPG أو GIF أو WebP.' : 'Choose PNG, JPG, GIF, or WebP images.');
      return;
    }

    setUploadingImages(true);
    setUploadError('');
    const uploaded: string[] = [];
    try {
      for (const file of supported) {
        uploaded.push(await uploadProductImage(file, apiFetch, lang));
      }
    } catch (uploadFailure) {
      setUploadError(uploadFailure instanceof Error
        ? uploadFailure.message
        : (lang === 'ar' ? 'تعذر رفع الصورة.' : 'Could not upload the image.'));
    } finally {
      if (uploaded.length) {
        updateImages(
          [...images, ...uploaded],
          [...imageColors, ...uploaded.map(() => assignColor)]
        );
      }
      setUploadingImages(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanImages = images.map((u) => u.trim()).filter(Boolean);
    const pendingImages = [...new Set(
      [...cleanImages, draft.defaultImage || '', draft.hoverImage || '']
        .filter((url) => url.startsWith('data:image/'))
    )];
    const uploadedImageUrls = new Map<string, string>();
    if (pendingImages.length) {
      setUploadingImages(true);
      setUploadError('');
      try {
        for (const dataUrl of pendingImages) {
          const response = await fetch(dataUrl);
          if (!response.ok) throw new Error('Could not read an existing product image.');
          const blob = await response.blob();
          const file = new File([blob], 'product-image', { type: blob.type });
          uploadedImageUrls.set(dataUrl, await uploadProductImage(file, apiFetch, lang));
        }
      } catch (uploadFailure) {
        setUploadError(uploadFailure instanceof Error
          ? uploadFailure.message
          : (lang === 'ar' ? 'تعذر رفع الصورة.' : 'Could not upload the image.'));
        return;
      } finally {
        setUploadingImages(false);
      }
    }
    const storedImages = cleanImages.map((url) => uploadedImageUrls.get(url) || url);
    if (uploadedImageUrls.size) updateImages(storedImages, imageColors);
    const storedImage = (url: string) => uploadedImageUrls.get(url) || url;
    const syncedColors = colors.map((c) => {
      if (c.imageUrl) return c;
      const idx = imageColors.findIndex(
        (ic) => ic.trim().toLowerCase() === c.color.trim().toLowerCase()
      );
      return idx >= 0 && storedImages[idx] ? { ...c, imageUrl: storedImages[idx] } : c;
    });
    const payload: Record<string, unknown> = {
      name: draft.name,
      slug: draft.slug,
      description: draft.description,
      details: draft.details,
      washingTips: draft.washingTips,
      categoryId: currentCategoryIds[0] || '',
      categoryIds: currentCategoryIds,
      price: Number(draft.price || 0),
      discountPrice:
        draft.discountPrice === null || draft.discountPrice === undefined
          ? null
          : Number(draft.discountPrice),
      stock: draft.variants?.length ? undefined : Number(draft.stock || 0),
      status: draft.status || 'ACTIVE',
      isNewArrival: Boolean(draft.isNewArrival),
      defaultImage: storedImage(draft.defaultImage || cleanImages[0] || ''),
      hoverImage: storedImage(draft.hoverImage || cleanImages[1] || ''),
      images: storedImages,
      imageColors,
      videos,
      vendor: draft.vendor ?? '',
      costPerItem: draft.costPerItem ?? null,
      preOrderEnabled: Boolean(draft.preOrderEnabled),
      preOrderNote: {
        en: draft.preOrderNote?.en?.trim() || '',
        ar: draft.preOrderNote?.ar?.trim() || '',
      },
      sizes,
      colors: syncedColors,
      variants: draft.variants,
    };
    await onSave(payload);
  };

  return (
    <div className="product-form-page">
      <button type="button" className="product-form-back" style={{ background: 'none', border: 0, cursor: 'pointer' }} onClick={onCancel}>
        {t.back}
      </button>
      <h1 className="product-form-title">{isEdit ? t.editTitle : t.newTitle}</h1>
      <p className="product-form-subtitle">{t.subtitle}</p>

      {error && (
        <div className="product-form-error" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* Section 1: Basic Info */}
        <section className="product-form-section">
          <h2 className="product-form-section-title">{t.basicInfo}</h2>
          <div className="product-form-grid">
            <div className="product-form-field">
              <label htmlFor="pf-name-en">{t.nameEn} *</label>
              <input
                id="pf-name-en"
                required
                value={draft.name?.en || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: { en: e.target.value, ar: prev.name?.ar || '' } }))}
              />
            </div>
            <div className="product-form-field">
              <label htmlFor="pf-name-ar">{t.nameAr}</label>
              <input
                id="pf-name-ar"
                dir="rtl"
                value={draft.name?.ar || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: { en: prev.name?.en || '', ar: e.target.value } }))}
              />
            </div>

            <div className="product-form-field product-form-grid-full">
              <label>{t.categories}</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {categories.map((c) => {
                  const checked = currentCategoryIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '7px 12px',
                        borderRadius: 8,
                        border: `1px solid ${checked ? '#204566' : '#cfc4b0'}`,
                        background: checked ? '#f0ece3' : '#fff',
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        style={{ width: 'auto' }}
                        checked={checked}
                        onChange={() => {
                          setDraft((prev) => {
                            const selectedIds = prev.categoryIds?.length
                              ? prev.categoryIds
                              : prev.categoryId
                                ? [prev.categoryId]
                                : [];
                            const next = selectedIds.includes(c.id)
                              ? selectedIds.filter((id) => id !== c.id)
                              : [...selectedIds, c.id];
                            return { ...prev, categoryIds: next, categoryId: next[0] || '' };
                          });
                        }}
                      />
                      <span>{lang === 'ar' ? c.name.ar || c.name.en : c.name.en}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="product-form-field">
              <label htmlFor="pf-status">{t.status}</label>
              <select
                id="pf-status"
                value={draft.status || 'ACTIVE'}
                onChange={(e) => setDraft((prev) => ({ ...prev, status: e.target.value }))}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="DRAFT">DRAFT</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>

            <div className="product-form-field" style={{ justifyContent: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginTop: 18 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={Boolean(draft.isNewArrival)}
                  onChange={(e) => setDraft((prev) => ({ ...prev, isNewArrival: e.target.checked }))}
                />
                <span>{t.newArrival}</span>
              </label>
            </div>

            <div className="product-form-field">
              <RichTextEditor
                key={`${draft.id || 'new'}-desc-en`}
                label={`${t.description} (EN)`}
                dir="ltr"
                minHeight={110}
                value={draft.description?.en || ''}
                onChange={(html) => setDraft((prev) => ({ ...prev, description: { en: html, ar: prev.description?.ar || '' } }))}
              />
            </div>
            <div className="product-form-field">
              <RichTextEditor
                key={`${draft.id || 'new'}-desc-ar`}
                label={`${t.description} (AR)`}
                dir="rtl"
                minHeight={110}
                value={draft.description?.ar || ''}
                onChange={(html) => setDraft((prev) => ({ ...prev, description: { en: prev.description?.en || '', ar: html } }))}
              />
            </div>

            <div className="product-form-field">
              <RichTextEditor
                key={`${draft.id || 'new'}-det-en`}
                label={`${t.details} (EN)`}
                dir="ltr"
                minHeight={95}
                value={draft.details?.en || ''}
                onChange={(html) => setDraft((prev) => ({ ...prev, details: { en: html, ar: prev.details?.ar || '' } }))}
              />
            </div>
            <div className="product-form-field">
              <RichTextEditor
                key={`${draft.id || 'new'}-det-ar`}
                label={`${t.details} (AR)`}
                dir="rtl"
                minHeight={95}
                value={draft.details?.ar || ''}
                onChange={(html) => setDraft((prev) => ({ ...prev, details: { en: prev.details?.en || '', ar: html } }))}
              />
            </div>

            <div className="product-form-field">
              <RichTextEditor
                key={`${draft.id || 'new'}-wash-en`}
                label={`${t.washingTips} (EN)`}
                dir="ltr"
                minHeight={85}
                value={draft.washingTips?.en || ''}
                onChange={(html) => setDraft((prev) => ({ ...prev, washingTips: { en: html, ar: prev.washingTips?.ar || '' } }))}
              />
            </div>
            <div className="product-form-field">
              <RichTextEditor
                key={`${draft.id || 'new'}-wash-ar`}
                label={`${t.washingTips} (AR)`}
                dir="rtl"
                minHeight={85}
                value={draft.washingTips?.ar || ''}
                onChange={(html) => setDraft((prev) => ({ ...prev, washingTips: { en: prev.washingTips?.en || '', ar: html } }))}
              />
            </div>
          </div>
        </section>

        {/* Section 2: SEO */}
        <section className="product-form-section">
          <h2 className="product-form-section-title">{t.seo}</h2>
          <div className="product-form-grid">
            <div className="product-form-field">
              <label htmlFor="pf-slug-en">{t.slugEn}</label>
              <input
                id="pf-slug-en"
                value={draft.slug?.en || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, slug: { en: e.target.value, ar: prev.slug?.ar || '' } }))}
              />
            </div>
            <div className="product-form-field">
              <label htmlFor="pf-slug-ar">{t.slugAr}</label>
              <input
                id="pf-slug-ar"
                dir="rtl"
                value={draft.slug?.ar || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, slug: { en: prev.slug?.en || '', ar: e.target.value } }))}
              />
            </div>
          </div>
        </section>

        {/* Section 3: Pricing */}
        <section className="product-form-section">
          <h2 className="product-form-section-title">{t.pricing}</h2>
          <div className="product-form-row">
            <div className="product-form-field">
              <label htmlFor="pf-price">{t.price} *</label>
              <input
                id="pf-price"
                type="number"
                required
                min={0}
                value={draft.price ?? ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, price: Number(e.target.value) }))}
              />
            </div>
            <div className="product-form-field">
              <label htmlFor="pf-discount">{t.discountPrice}</label>
              <input
                id="pf-discount"
                type="number"
                min={0}
                value={draft.discountPrice ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, discountPrice: e.target.value === '' ? null : Number(e.target.value) }))
                }
              />
            </div>
            <div className="product-form-field">
              <label htmlFor="pf-vendor">Vendor</label>
              <input
                id="pf-vendor"
                value={draft.vendor ?? ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, vendor: e.target.value }))}
              />
            </div>
            <div className="product-form-field">
              <label htmlFor="pf-cost">Cost per item (EGP)</label>
              <input
                id="pf-cost"
                type="number"
                min={0}
                step="0.01"
                value={draft.costPerItem ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, costPerItem: e.target.value === '' ? null : Number(e.target.value) }))
                }
              />
            </div>
          </div>
        </section>

        {/* Section 4: Inventory */}
        <section className="product-form-section">
          <h2 className="product-form-section-title">{t.inventory}</h2>
          <div className="product-form-row">
            <div className="product-form-field">
              <label htmlFor="pf-stock">{t.stock} *</label>
              <input
                id="pf-stock"
                type="number"
                required
                min={0}
                value={draft.stock ?? ''}
                readOnly={Boolean(draft.variants?.length)}
                onChange={(e) => setDraft((prev) => ({ ...prev, stock: Number(e.target.value) }))}
              />
            </div>
          </div>
          <div style={{ marginTop: 14, padding: '12px 14px', border: '1px solid #e2ddd3', borderRadius: 8, background: '#faf8f4' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={Boolean(draft.preOrderEnabled)}
                onChange={(e) => setDraft((prev) => ({ ...prev, preOrderEnabled: e.target.checked }))}
              />
              {lang === 'ar' ? 'تفعيل الطلب المسبق (Pre-order) عند نفاد الكمية' : 'Allow Pre-order when out of stock'}
            </label>
            {draft.preOrderEnabled && (
              <div className="product-form-grid" style={{ marginTop: 12 }}>
                <div className="product-form-field">
                  <label htmlFor="pf-preorder-en">{lang === 'ar' ? 'ملاحظة الطلب المسبق (EN)' : 'Pre-order note (EN, optional)'}</label>
                  <input
                    id="pf-preorder-en"
                    placeholder="e.g. Ships in 7–10 business days"
                    value={draft.preOrderNote?.en || ''}
                    onChange={(e) => setDraft((prev) => ({ ...prev, preOrderNote: { en: e.target.value, ar: prev.preOrderNote?.ar || '' } }))}
                  />
                </div>
                <div className="product-form-field">
                  <label htmlFor="pf-preorder-ar">{lang === 'ar' ? 'ملاحظة الطلب المسبق (AR)' : 'Pre-order note (AR, optional)'}</label>
                  <input
                    id="pf-preorder-ar"
                    dir="rtl"
                    placeholder="مثال: يُشحن خلال ٧-١٠ أيام عمل"
                    value={draft.preOrderNote?.ar || ''}
                    onChange={(e) => setDraft((prev) => ({ ...prev, preOrderNote: { en: prev.preOrderNote?.en || '', ar: e.target.value } }))}
                  />
                </div>
              </div>
            )}
          </div>
          {!!draft.variants?.length && (
            <div style={{ marginTop: 16 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>{t.variantStock}</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 }}>
                {draft.variants.map((variant, index) => (
                  <div key={`${variant.color}-${variant.size}-${index}`} className="product-form-field">
                    <label>{variant.color} / {variant.size}</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={variant.stock}
                      onChange={(e) => {
                        const stock = Math.max(0, Number(e.target.value) || 0);
                        setDraft((prev) => {
                          const nextVariants = prev.variants?.map((row, i) =>
                            i === index ? { ...row, stock, outOfStock: stock <= 0 } : row
                          );
                          const totalStock = nextVariants?.reduce((sum, v) => sum + (Number(v.stock) || 0), 0) ?? prev.stock;
                          return {
                            ...prev,
                            variants: nextVariants,
                            stock: totalStock,
                          };
                        });
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Section 5: Variants */}
        <section className="product-form-section">
          <h2 className="product-form-section-title">{t.variants}</h2>
          <div className="product-form-variants-row">
            <div className="product-form-variants-block">
              <label>{t.sizes}</label>
              <div className="product-form-tag-input-row">
                <input
                  value={newSize}
                  onChange={(e) => setNewSize(e.target.value)}
                  placeholder="e.g. M/L"
                />
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() => {
                    const val = newSize.trim();
                    if (!val || sizes.includes(val)) return;
                    setDraft((prev) => {
                      const nextSizes = [...(prev.sizes ?? []), val];
                      const nextVariants = buildSyncedVariants(nextSizes, prev.colors ?? [], prev.variants ?? []);
                      return {
                        ...prev,
                        sizes: nextSizes,
                        variants: nextVariants,
                        stock: nextVariants.length ? nextVariants.reduce((s, v) => s + (Number(v.stock) || 0), 0) : prev.stock,
                      };
                    });
                    setNewSize('');
                  }}
                >
                  {t.addSize}
                </button>
              </div>
              <div className="product-form-tags">
                {sizes.map((s) => (
                  <span key={s} className="product-form-tag">
                    {s}
                    <button
                      type="button"
                      className="product-form-tag-remove"
                      onClick={() =>
                        setDraft((prev) => {
                          const nextSizes = (prev.sizes ?? []).filter((x) => x !== s);
                          const nextVariants = buildSyncedVariants(nextSizes, prev.colors ?? [], prev.variants ?? []);
                          return {
                            ...prev,
                            sizes: nextSizes,
                            variants: nextVariants,
                            stock: nextVariants.length ? nextVariants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0) : prev.stock,
                          };
                        })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="product-form-suggested-tags" style={{ marginTop: 10 }}>
                {SUGGESTED_SIZES.filter((s) => !sizes.includes(s)).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="product-form-suggested-tag-button"
                    onClick={() =>
                      setDraft((prev) => {
                        const nextSizes = [...(prev.sizes ?? []), s];
                        const nextVariants = buildSyncedVariants(nextSizes, prev.colors ?? [], prev.variants ?? []);
                        return {
                          ...prev,
                          sizes: nextSizes,
                          variants: nextVariants,
                          stock: nextVariants.length ? nextVariants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0) : prev.stock,
                        };
                      })
                    }
                  >
                    + {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="product-form-variants-block">
              <label>{t.colors}</label>
              <div className="product-form-tag-input-row">
                <input
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  placeholder="e.g. Black"
                />
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() => {
                    const val = newColor.trim();
                    if (!val || colors.some((c) => c.color.toLowerCase() === val.toLowerCase())) return;
                    setDraft((prev) => {
                      const nextColors = [...(prev.colors ?? []), { color: val, available: true, outOfStock: false, imageUrl: '' }];
                      const nextVariants = buildSyncedVariants(prev.sizes ?? [], nextColors, prev.variants ?? []);
                      return {
                        ...prev,
                        colors: nextColors,
                        variants: nextVariants,
                        stock: nextVariants.length ? nextVariants.reduce((s, v) => s + (Number(v.stock) || 0), 0) : prev.stock,
                      };
                    });
                    setNewColor('');
                  }}
                >
                  {t.addColor}
                </button>
              </div>
              <div className="product-form-tags">
                {colors.map((c) => (
                  <span key={c.color} className="product-form-tag">
                    {c.color}
                    <button
                      type="button"
                      className="product-form-tag-remove"
                      onClick={() =>
                        setDraft((prev) => {
                          const nextColors = (prev.colors ?? []).filter((x) => x.color !== c.color);
                          const nextVariants = buildSyncedVariants(prev.sizes ?? [], nextColors, prev.variants ?? []);
                          return {
                            ...prev,
                            colors: nextColors,
                            variants: nextVariants,
                            stock: nextVariants.length ? nextVariants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0) : prev.stock,
                          };
                        })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Section 6: Images (Reference Thumbnail Grid + Upload Zone + Drag Reorder) */}
        <section className="product-form-section">
          <h2 className="product-form-section-title">{t.images}</h2>

          {colors.length > 0 && (
            <div className="product-form-image-options" style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 16 }}>
              <div className="product-form-field" style={{ minWidth: 180 }}>
                <label>{lang === 'ar' ? 'تعيين الصور المرفوعة للون' : 'Assign uploads to'}</label>
                <select value={assignColor} onChange={(e) => setAssignColor(e.target.value)}>
                  <option value="">{lang === 'ar' ? 'اللون الافتراضي' : 'Default (no color)'}</option>
                  {colors.map((c) => (
                    <option key={c.color} value={c.color}>{c.color}</option>
                  ))}
                </select>
              </div>
              <div className="product-form-field" style={{ minWidth: 180 }}>
                <label>{lang === 'ar' ? 'عرض صور اللون' : 'Show images for'}</label>
                <select value={filterColor} onChange={(e) => setFilterColor(e.target.value)}>
                  <option value="">{lang === 'ar' ? 'كل الألوان' : 'All colors'}</option>
                  {colors.map((c) => (
                    <option key={c.color} value={c.color}>{c.color}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div
            className={`product-form-upload-zone ${dropActive ? 'product-form-upload-zone--drop-active' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter') fileInputRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); setDropActive(true); }}
            onDragLeave={() => setDropActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDropActive(false);
              const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
              if (!files.length || uploadingImages) return;
              void uploadImages(files);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/gif,image/webp"
              multiple
              disabled={uploadingImages}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (!files.length || uploadingImages) return;
                void uploadImages(files);
              }}
            />
            <p className="product-form-upload-text">
              {uploadingImages
                ? (lang === 'ar' ? 'جاري رفع الصور…' : 'Uploading images…')
                : (lang === 'ar' ? 'اضغط لرفع الصور أو اسحبها هنا' : 'Click to upload images')}
            </p>
            <p className="product-form-upload-hint">PNG, JPG, GIF, WebP · Max 5 MB each</p>
            {images.length > 0 && <p className="product-form-upload-hint" style={{ marginTop: 6 }}>{images.length} image(s)</p>}
          </div>
          {uploadError && <p role="alert" style={{ color: '#b91c1c' }}>{uploadError}</p>}

          <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="product-form-upload-hint" style={{ margin: 0 }}>
              {lang === 'ar' ? 'أو أضف رابط صورة:' : 'Or add image URL:'}
            </span>
            <input
              className="admin-input"
              style={{ flex: 1, minWidth: 180, padding: '6px 10px' }}
              placeholder={t.addImagePlaceholder}
              value={newImageUrl}
              onChange={(e) => setNewImageUrl(e.target.value)}
            />
            <button
              type="button"
              className="button small secondary"
              disabled={!newImageUrl.trim()}
              onClick={() => {
                const val = newImageUrl.trim();
                if (!val) return;
                updateImages([...images, val], [...imageColors, assignColor]);
                setNewImageUrl('');
              }}
            >
              {t.addImage}
            </button>
          </div>

          <div className="product-form-images">
            {images.map((url, idx) => {
              const color = imageColors[idx] ?? '';
              if (filterColor && color !== filterColor) return null;
              const canDrag = !filterColor;
              return (
                <div
                  key={`${url.slice(0, 40)}-${idx}`}
                  className={`product-form-image-wrap ${canDrag ? 'product-form-image-wrap--draggable' : ''} ${draggedIdx === idx ? 'product-form-image-wrap--dragging' : ''} ${dragOverIdx === idx && draggedIdx !== idx ? 'product-form-image-wrap--drag-over' : ''}`}
                  draggable={canDrag}
                  onDragStart={() => setDraggedIdx(idx)}
                  onDragOver={(e) => {
                    if (!canDrag) return;
                    e.preventDefault();
                    if (dragOverIdx !== idx) setDragOverIdx(idx);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (canDrag && draggedIdx !== null) moveImage(draggedIdx, idx);
                    setDraggedIdx(null);
                    setDragOverIdx(null);
                  }}
                  onDragEnd={() => {
                    setDraggedIdx(null);
                    setDragOverIdx(null);
                  }}
                >
                  <div className="product-form-gallery-desktop">
                    <img src={url} alt="" />
                    <button
                      type="button"
                      className="product-form-image-remove"
                      aria-label="Remove image"
                      onClick={() => {
                        const next = images.filter((_, i) => i !== idx);
                        const nextColors = imageColors.filter((_, i) => i !== idx);
                        updateImages(next, nextColors);
                      }}
                    >
                      ×
                    </button>
                    {colors.length > 0 && (
                      <select
                        className="product-form-image-color-select"
                        value={color}
                        onChange={(e) => {
                          const nextColors = [...imageColors];
                          nextColors[idx] = e.target.value;
                          setDraft((prev) => ({ ...prev, imageColors: nextColors }));
                        }}
                      >
                        <option value="">All</option>
                        {colors.map((c) => (
                          <option key={c.color} value={c.color}>{c.color}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {!filterColor && images.length > 1 && (
            <p className="product-form-hint" style={{ marginTop: 10 }}>
              {lang === 'ar'
                ? 'اسحب الصور لإعادة ترتيبها. الصورة الأولى هي الصورة الرئيسية.'
                : 'Drag images to reorder. The first image is the primary image.'}
            </p>
          )}
        </section>

        {/* Section 7: Card Display Settings */}
        {images.length > 0 && (
          <section className="product-form-section">
            <h2 className="product-form-section-title">{t.cardDisplay}</h2>
            <div style={{ display: 'grid', gap: 18 }}>
              <div>
                <p className="product-form-card-image-picker-title">{t.cardDefault}</p>
                <div className="product-form-card-image-picker">
                  {images.map((url, idx) => (
                    <button
                      key={`def-${url}-${idx}`}
                      type="button"
                      className={`product-form-card-image-tile ${draft.defaultImage === url ? 'product-form-card-image-tile--selected' : ''}`}
                      onClick={() => setDraft((prev) => ({ ...prev, defaultImage: url }))}
                    >
                      <img src={url} alt="" />
                      <span className="product-form-card-image-tile__badge">#{idx + 1}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="product-form-card-image-picker-title">{t.cardHover}</p>
                <div className="product-form-card-image-picker">
                  {images.map((url, idx) => (
                    <button
                      key={`hov-${url}-${idx}`}
                      type="button"
                      className={`product-form-card-image-tile ${draft.hoverImage === url ? 'product-form-card-image-tile--selected' : ''}`}
                      onClick={() => setDraft((prev) => ({ ...prev, hoverImage: url }))}
                    >
                      <img src={url} alt="" />
                      <span className="product-form-card-image-tile__badge">#{idx + 1}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Section 8: Videos */}
        <section className="product-form-section">
          <h2 className="product-form-section-title">Videos</h2>
          <div style={{ display: 'grid', gap: 8, marginBottom: videos.length ? 12 : 0 }}>
            {videos.map((v, idx) => (
              <div key={`${v}-${idx}`} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  className="admin-input"
                  style={{ flex: 1 }}
                  value={v}
                  onChange={(e) => {
                    setDraft((prev) => {
                      const next = [...(prev.videos ?? [])];
                      next[idx] = e.target.value;
                      return { ...prev, videos: next };
                    });
                  }}
                />
                <button
                  type="button"
                  className="admin-icon-button"
                  style={{ width: 32, height: 32, color: '#dc2626' }}
                  onClick={() => setDraft((prev) => ({ ...prev, videos: (prev.videos ?? []).filter((_, i) => i !== idx) }))}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              className="admin-input"
              style={{ flex: '1 1 280px' }}
              placeholder="/uploads/videos/... or https://..."
              value={newVideoUrl}
              onChange={(e) => setNewVideoUrl(e.target.value)}
            />
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                const val = newVideoUrl.trim();
                if (!val) return;
                setDraft((prev) => ({ ...prev, videos: [...(prev.videos ?? []), val] }));
                setNewVideoUrl('');
              }}
            >
              <Plus size={15} />
              Add video
            </button>
          </div>
        </section>

        {/* Actions */}
        <div className="product-form-actions">
          <button type="submit" className="button primary" disabled={saving || uploadingImages}>
            {uploadingImages ? (lang === 'ar' ? 'جاري رفع الصور…' : 'Uploading images…') : saving ? t.saving : isEdit ? t.save : t.create}
          </button>
          <button type="button" className="button secondary" disabled={saving || uploadingImages} onClick={onCancel}>
            {t.cancel}
          </button>
        </div>
      </form>
    </div>
  );
}
