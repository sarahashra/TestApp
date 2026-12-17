import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react';
import type { Category, Product } from '../types';
import { exportOrders } from './order-export';

export type AdminCategory = Category & {
  status?: 'visible' | 'hidden';
  comingSoon?: boolean;
  productOrder?: string[];
};

interface Props {
  categories: AdminCategory[];
  products: Product[];
  apiFetch: (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: any; message?: string }>;
  onMutated: (banner: string) => Promise<void>;
}

const COPY = {
  en: {
    title: 'Categories',
    subtitle: 'Organize your products into categories.',
    addCategory: 'Add category',
    editCategory: 'Edit category',
    newCategory: 'New category',
    search: 'Search',
    exportExcel: 'Export Excel',
    importBtn: 'Import',
    selectedCount: (n: number) => `${n} selected`,
    showSelected: 'Show selected',
    hideSelected: 'Hide selected',
    deleteSelected: 'Delete selected',
    clearSelection: 'Clear selection',
    name: 'Name',
    visibility: 'Store visibility',
    availability: 'Availability',
    actions: 'Actions',
    visible: 'Visible',
    hidden: 'Hidden',
    availableNow: 'Available now',
    comingSoon: 'Coming soon',
    edit: 'Edit',
    deleteBtn: 'Delete',
    noCategories: 'No categories found.',
    nameEn: 'Name (EN)',
    nameAr: 'Name (AR)',
    descEn: 'Description (EN)',
    descAr: 'Description (AR)',
    markComingSoon: 'Mark as coming soon',
    create: 'Create',
    update: 'Update',
    cancel: 'Cancel',
  },
  ar: {
    title: 'الأقسام',
    subtitle: 'نظّم منتجاتك في أقسام وكوليكشنز.',
    addCategory: 'إضافة قسم',
    editCategory: 'تعديل القسم',
    newCategory: 'قسم جديد',
    search: 'بحث',
    exportExcel: 'تصدير Excel',
    importBtn: 'استيراد',
    selectedCount: (n: number) => `${n} محدد`,
    showSelected: 'إظهار المحدد',
    hideSelected: 'إخفاء المحدد',
    deleteSelected: 'حذف المحدد',
    clearSelection: 'مسح التحديد',
    name: 'الاسم',
    visibility: 'الظهور في المتجر',
    availability: 'التوفر',
    actions: 'الإجراءات',
    visible: 'ظاهر',
    hidden: 'مخفي',
    availableNow: 'متاح الآن',
    comingSoon: 'قريباً',
    edit: 'تعديل',
    deleteBtn: 'حذف',
    noCategories: 'لا توجد أقسام.',
    nameEn: 'الاسم (إنجليزي)',
    nameAr: 'الاسم (عربي)',
    descEn: 'الوصف (إنجليزي)',
    descAr: 'الوصف (عربي)',
    markComingSoon: 'تحديد كـ قريباً',
    create: 'إنشاء',
    update: 'تحديث',
    cancel: 'إلغاء',
  },
} as const;

export function CategoriesAdmin({ categories, products, apiFetch, onMutated }: Props) {
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'
  );
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reorderCat, setReorderCat] = useState<AdminCategory | null>(null);
  const [reorderItems, setReorderItems] = useState<Product[]>([]);
  const [dragProdIdx, setDragProdIdx] = useState<number | null>(null);
  const [dragOverProdIdx, setDragOverProdIdx] = useState<number | null>(null);
  const [manageCat, setManageCat] = useState<AdminCategory | null>(null);
  const [manageIds, setManageIds] = useState<Set<string>>(new Set());
  const [manageSearch, setManageSearch] = useState('');
  const [form, setForm] = useState({
    nameEn: '',
    nameAr: '',
    descriptionEn: '',
    descriptionAr: '',
    status: 'visible' as 'visible' | 'hidden',
    comingSoon: false,
  });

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

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => `${c.name.en} ${c.name.ar} ${c.slug}`.toLowerCase().includes(q));
  }, [categories, search]);

  const allSelected = visibleRows.length > 0 && visibleRows.every((c) => selected.includes(c.id));

  function openNew() {
    setEditingId(null);
    setForm({ nameEn: '', nameAr: '', descriptionEn: '', descriptionAr: '', status: 'visible', comingSoon: false });
    setError('');
    setModalOpen(true);
  }

  function openEdit(c: AdminCategory) {
    setEditingId(c.id);
    setForm({
      nameEn: c.name.en || '',
      nameAr: c.name.ar || '',
      descriptionEn: c.description?.en || '',
      descriptionAr: c.description?.ar || '',
      status: c.status === 'hidden' ? 'hidden' : 'visible',
      comingSoon: Boolean(c.comingSoon),
    });
    setError('');
    setModalOpen(true);
  }

  function productsForCategory(c: AdminCategory) {
    const list = products.filter((p) => p.categoryId === c.id || Boolean(p.categoryIds?.includes(c.id)));
    const order = c.productOrder ?? [];
    if (order.length > 0) {
      const rank = new Map(order.map((id, idx) => [id, idx]));
      list.sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    }
    return list;
  }

  function openReorder(c: AdminCategory) {
    setReorderCat(c);
    setReorderItems(productsForCategory(c));
    setDragProdIdx(null);
    setDragOverProdIdx(null);
  }

  function moveReorderItem(from: number, to: number) {
    if (to < 0 || to >= reorderItems.length || from === to) return;
    const next = [...reorderItems];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setReorderItems(next);
  }

  async function saveReorder() {
    if (!reorderCat) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/admin/categories/${reorderCat.id}/reorder`, {
        method: 'PUT',
        body: JSON.stringify({ productIds: reorderItems.map((p) => p.id) }),
      });
      if (res.success) {
        setReorderCat(null);
        await onMutated(lang === 'ar' ? 'تم حفظ ترتيب المنتجات داخل القسم.' : 'Category product order saved.');
      }
    } finally {
      setBusy(false);
    }
  }

  function openManageProducts(c: AdminCategory) {
    setManageCat(c);
    setManageIds(new Set(productsForCategory(c).map((p) => p.id)));
    setManageSearch('');
  }

  function toggleManageProduct(productId: string) {
    setManageIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  async function saveManageProducts() {
    if (!manageCat) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/admin/categories/${manageCat.id}/products`, {
        method: 'PUT',
        body: JSON.stringify({ productIds: [...manageIds] }),
      });
      if (res.success) {
        setManageCat(null);
        await onMutated(lang === 'ar' ? 'تم تحديث منتجات القسم.' : 'Category products updated.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitModal(e: FormEvent) {
    e.preventDefault();
    if (!form.nameEn.trim()) return;
    setBusy(true);
    setError('');
    try {
      const payload = {
        name: { en: form.nameEn.trim(), ar: form.nameAr.trim() || form.nameEn.trim() },
        description: { en: form.descriptionEn.trim(), ar: form.descriptionAr.trim() },
        status: form.status,
        comingSoon: form.comingSoon,
      };
      const res = await apiFetch(
        editingId ? `/api/admin/categories/${editingId}` : '/api/admin/categories',
        { method: editingId ? 'PUT' : 'POST', body: JSON.stringify(payload) }
      );
      if (!res.success) {
        setError(res.message || 'Could not save category.');
        return;
      }
      setModalOpen(false);
      await onMutated(editingId ? 'Category updated.' : 'Category created.');
    } finally {
      setBusy(false);
    }
  }

  async function updateOne(id: string, patch: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/admin/categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      if (res.success) await onMutated('Saved.');
    } finally {
      setBusy(false);
    }
  }

  async function bulkVisibility(nextStatus: 'visible' | 'hidden') {
    setBusy(true);
    try {
      await Promise.all(
        selected.map((id) =>
          apiFetch(`/api/admin/categories/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: nextStatus }),
          })
        )
      );
      setSelected([]);
      await onMutated('Categories updated.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteIds(ids: string[]) {
    setBusy(true);
    try {
      await Promise.all(ids.map((id) => apiFetch(`/api/admin/categories/${id}`, { method: 'DELETE' })));
      setSelected((prev) => prev.filter((id) => !ids.includes(id)));
      await onMutated('Category deleted.');
    } finally {
      setBusy(false);
    }
  }

  function handleExportExcel() {
    const rows: (string | number)[][] = [
      ['NameEn', 'NameAr', 'DescriptionEn', 'DescriptionAr', 'Status', 'ComingSoon'],
      ...visibleRows.map((c) => [
        c.name.en,
        c.name.ar,
        c.description?.en || '',
        c.description?.ar || '',
        c.status === 'hidden' ? 'hidden' : 'visible',
        String(Boolean(c.comingSoon)),
      ]),
    ];
    exportOrders(rows, 'categories.xlsx', 'Categories');
  }

  async function handleImport(file: File) {
    setBusy(true);
    setError('');
    try {
      const text = await file.text();
      let created = 0;
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text);
        for (const item of Array.isArray(parsed) ? parsed : []) {
          const nameEn = item?.name?.en || item?.nameEn;
          if (!nameEn) continue;
          const res = await apiFetch('/api/admin/categories', {
            method: 'POST',
            body: JSON.stringify({
              name: { en: nameEn, ar: item?.name?.ar || item?.nameAr || nameEn },
              status: item?.status === 'hidden' ? 'hidden' : 'visible',
              comingSoon: Boolean(item?.comingSoon),
            }),
          });
          if (res.success) created++;
        }
      } else {
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (lines.length > 1) {
          const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
          const idx = (k: string) => headers.indexOf(k);
          for (const line of lines.slice(1)) {
            const cols = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
            const nameEn = cols[idx('nameen')] || cols[0] || '';
            const nameAr = cols[idx('namear')] || nameEn;
            if (!nameEn) continue;
            const res = await apiFetch('/api/admin/categories', {
              method: 'POST',
              body: JSON.stringify({
                name: { en: nameEn, ar: nameAr },
                description: { en: cols[idx('descriptionen')] || '', ar: cols[idx('descriptionar')] || '' },
                status: cols[idx('status')] === 'hidden' ? 'hidden' : 'visible',
                comingSoon: (cols[idx('comingsoon')] || '').toLowerCase() === 'true',
              }),
            });
            if (res.success) created++;
          }
        }
      }
      await onMutated(`${created} category(ies) created.`);
    } catch {
      setError('Could not import categories.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dashboard-overview">
      {error && (
        <div className="product-form-error" role="alert">
          {error}
        </div>
      )}

      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <h1 className="admin-page-title">{t.title}</h1>
          <p style={{ margin: '6px 0 0', color: '#5f6d7a' }}>{t.subtitle}</p>
        </div>
        <button type="button" className="button primary" onClick={openNew}>
          {t.addCategory}
        </button>
      </div>

      {/* Main Card */}
      <div className="card">
        <div className="filters" style={{ marginBottom: 12 }}>
          <input
            className="admin-input"
            placeholder={t.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: 220 }}
          />
          <button type="button" className="button secondary" onClick={handleExportExcel} disabled={!visibleRows.length}>
            {t.exportExcel}
          </button>
          <label className="button secondary" style={{ marginBottom: 0 }}>
            {t.importBtn}
            <input
              type="file"
              accept=".csv,.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleImport(file);
              }}
            />
          </label>
        </div>

        {visibleRows.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: '#5f6d7a' }}>{t.selectedCount(selected.length)}</span>
            <button type="button" className="button secondary" disabled={!selected.length || busy} onClick={() => void bulkVisibility('visible')}>
              {t.showSelected}
            </button>
            <button type="button" className="button secondary" disabled={!selected.length || busy} onClick={() => void bulkVisibility('hidden')}>
              {t.hideSelected}
            </button>
            <button type="button" className="button secondary" disabled={!selected.length || busy} onClick={() => void deleteIds(selected)}>
              {t.deleteSelected}
            </button>
            <button type="button" className="button secondary" disabled={!selected.length || busy} onClick={() => setSelected([])}>
              {t.clearSelection}
            </button>
          </div>
        )}

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all visible rows"
                    checked={allSelected}
                    onChange={() =>
                      setSelected((prev) =>
                        allSelected
                          ? prev.filter((id) => !visibleRows.some((c) => c.id === id))
                          : [...new Set([...prev, ...visibleRows.map((c) => c.id)])]
                      )
                    }
                  />
                </th>
                <th>{t.name}</th>
                <th>{lang === 'ar' ? 'المنتجات والترتيب' : 'Products & order'}</th>
                <th>{t.visibility}</th>
                <th>{t.availability}</th>
                <th>{t.actions}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ color: '#5f6d7a' }}>{t.noCategories}</td>
                </tr>
              )}
              {visibleRows.map((c) => {
                const catProducts = productsForCategory(c);
                return (
                <tr key={c.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${c.name.en}`}
                      checked={selected.includes(c.id)}
                      onChange={() =>
                        setSelected((prev) => (prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]))
                      }
                    />
                  </td>
                  <td>
                    <strong>{lang === 'ar' ? c.name.ar || c.name.en : c.name.en}</strong>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="button small secondary"
                        onClick={() => openManageProducts(c)}
                      >
                        {lang === 'ar' ? `المنتجات (${catProducts.length})` : `Products (${catProducts.length})`}
                      </button>
                      <button
                        type="button"
                        className="button small secondary"
                        onClick={() => openReorder(c)}
                      >
                        {lang === 'ar' ? 'ترتيب' : 'Reorder'}
                      </button>
                    </div>
                  </td>
                  <td>
                    <select
                      className="admin-select"
                      style={{ minWidth: 120, width: 'auto' }}
                      value={c.status === 'hidden' ? 'hidden' : 'visible'}
                      disabled={busy}
                      onChange={(e) => void updateOne(c.id, { status: e.target.value })}
                    >
                      <option value="visible">{t.visible}</option>
                      <option value="hidden">{t.hidden}</option>
                    </select>
                  </td>
                  <td>
                    <select
                      className="admin-select"
                      style={{ minWidth: 130, width: 'auto' }}
                      value={c.comingSoon ? 'soon' : 'now'}
                      disabled={busy}
                      onChange={(e) => void updateOne(c.id, { comingSoon: e.target.value === 'soon' })}
                    >
                      <option value="now">{t.availableNow}</option>
                      <option value="soon">{t.comingSoon}</option>
                    </select>
                  </td>
                  <td>
                    <details>
                      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t.actions}</summary>
                      <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                        <button type="button" className="button small secondary" onClick={() => openManageProducts(c)}>
                          {lang === 'ar' ? 'إضافة / إزالة منتجات' : 'Manage products'}
                        </button>
                        <button type="button" className="button small secondary" onClick={() => openReorder(c)}>
                          {lang === 'ar' ? 'ترتيب المنتجات' : 'Reorder products'}
                        </button>
                        <button type="button" className="button small secondary" onClick={() => openEdit(c)}>
                          {t.edit}
                        </button>
                        <button
                          type="button"
                          className="button small secondary"
                          style={{ color: '#b91c1c' }}
                          disabled={busy}
                          onClick={() => void deleteIds([c.id])}
                        >
                          {t.deleteBtn}
                        </button>
                      </div>
                    </details>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manage Category Products Modal */}
      {manageCat && (() => {
        const mq = manageSearch.trim().toLowerCase();
        const filteredProducts = mq
          ? products.filter((p) => `${p.name.en} ${p.name.ar}`.toLowerCase().includes(mq))
          : products;
        return (
          <div className="modal-overlay" onClick={() => setManageCat(null)}>
            <div
              className="admin-card"
              style={{ width: 'min(640px, 100%)', maxHeight: '85dvh', display: 'flex', flexDirection: 'column' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <h3 style={{ margin: 0 }}>
                  {lang === 'ar'
                    ? `منتجات قسم "${manageCat.name.ar || manageCat.name.en}" (${manageIds.size})`
                    : `Products in "${manageCat.name.en}" (${manageIds.size})`}
                </h3>
                <button type="button" className="admin-icon-button" aria-label="Close" onClick={() => setManageCat(null)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <input
                  type="search"
                  value={manageSearch}
                  onChange={(e) => setManageSearch(e.target.value)}
                  placeholder={lang === 'ar' ? 'ابحث عن منتج...' : 'Search products...'}
                  style={{ flex: 1, minWidth: 180 }}
                />
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() => setManageIds(new Set(products.map((p) => p.id)))}
                >
                  {lang === 'ar' ? 'تحديد الكل' : 'Select all'}
                </button>
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() => setManageIds(new Set())}
                >
                  {lang === 'ar' ? 'إلغاء الكل' : 'Clear all'}
                </button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gap: 6, marginBottom: 16 }}>
                {filteredProducts.map((p) => {
                  const checked = manageIds.has(p.id);
                  return (
                    <label
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 10px',
                        border: '1px solid #d9d0c1',
                        borderRadius: 8,
                        background: checked ? '#f5f1e8' : '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleManageProduct(p.id)}
                      />
                      {p.defaultImage && (
                        <img
                          src={p.defaultImage}
                          alt=""
                          style={{ width: 34, height: 42, objectFit: 'cover', borderRadius: 5, flexShrink: 0 }}
                        />
                      )}
                      <span style={{ flex: 1, fontWeight: 600, fontSize: 13 }}>
                        {lang === 'ar' ? p.name.ar || p.name.en : p.name.en}
                      </span>
                      <span style={{ fontSize: 11, color: '#5f6d7a' }}>
                        {p.categoryName?.[lang] || p.categoryName?.en || ''}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="button secondary" onClick={() => setManageCat(null)}>
                  {t.cancel}
                </button>
                <button type="button" className="button primary" disabled={busy} onClick={() => void saveManageProducts()}>
                  {lang === 'ar' ? 'حفظ' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Reorder Category Products Modal */}
      {reorderCat && (
        <div className="modal-overlay" onClick={() => setReorderCat(null)}>
          <div
            className="admin-card"
            style={{ width: 'min(620px, 100%)', maxHeight: '85dvh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}>
                {lang === 'ar'
                  ? `ترتيب المنتجات في "${reorderCat.name.ar || reorderCat.name.en}"`
                  : `Reorder products in "${reorderCat.name.en}"`}
              </h3>
              <button type="button" className="admin-icon-button" aria-label="Close" onClick={() => setReorderCat(null)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#5f6d7a' }}>
              {lang === 'ar'
                ? 'اسحب المنتجات أو استخدم أزرار ↑/↓ لتحديد ترتيب ظهورها داخل هذا القسم.'
                : 'Drag products or use ↑/↓ to set their display order inside this category.'}
            </p>
            <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gap: 8, marginBottom: 16 }}>
              {reorderItems.length === 0 ? (
                <p style={{ color: '#5f6d7a', margin: '12px 0' }}>
                  {lang === 'ar' ? 'لا توجد منتجات في هذا القسم.' : 'No products in this category.'}
                </p>
              ) : (
                reorderItems.map((p, idx) => (
                  <div
                    key={p.id}
                    draggable
                    onDragStart={() => setDragProdIdx(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverProdIdx !== idx) setDragOverProdIdx(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragProdIdx !== null) moveReorderItem(dragProdIdx, idx);
                      setDragProdIdx(null);
                      setDragOverProdIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragProdIdx(null);
                      setDragOverProdIdx(null);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: `1px solid ${dragOverProdIdx === idx ? '#204566' : '#e3dccd'}`,
                      background: dragProdIdx === idx ? '#f0ece3' : '#faf7f0',
                      cursor: 'grab',
                    }}
                  >
                    <GripVertical size={16} style={{ color: '#5f6d7a', flexShrink: 0 }} />
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#204566', minWidth: 26 }}>#{idx + 1}</span>
                    {p.defaultImage ? (
                      <img
                        src={p.defaultImage}
                        alt=""
                        style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 8, background: '#fff' }}
                      />
                    ) : (
                      <span style={{ width: 42, height: 42, borderRadius: 8, background: '#e3dccd', display: 'inline-block' }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {lang === 'ar' ? p.name.ar || p.name.en : p.name.en}
                      </div>
                      <div style={{ fontSize: 12, color: '#5f6d7a' }}>EGP {p.discountPrice ?? p.price}</div>
                    </div>
                    <button
                      type="button"
                      className="admin-icon-button"
                      style={{ width: 30, height: 30 }}
                      disabled={idx === 0}
                      onClick={() => moveReorderItem(idx, idx - 1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="admin-icon-button"
                      style={{ width: 30, height: 30 }}
                      disabled={idx === reorderItems.length - 1}
                      onClick={() => moveReorderItem(idx, idx + 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="button secondary" onClick={() => setReorderCat(null)}>
                {t.cancel}
              </button>
              <button type="button" className="button primary" disabled={busy || reorderItems.length === 0} onClick={() => void saveReorder()}>
                {lang === 'ar' ? 'حفظ الترتيب' : 'Save order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="admin-card" style={{ width: 'min(520px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{editingId ? t.editCategory : t.newCategory}</h3>
            <form onSubmit={submitModal} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <input
                className="admin-input"
                required
                placeholder={t.nameEn}
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
              />
              <input
                className="admin-input"
                dir="rtl"
                placeholder={t.nameAr}
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              />
              <input
                className="admin-input"
                placeholder={t.descEn}
                value={form.descriptionEn}
                onChange={(e) => setForm({ ...form, descriptionEn: e.target.value })}
              />
              <input
                className="admin-input"
                dir="rtl"
                placeholder={t.descAr}
                value={form.descriptionAr}
                onChange={(e) => setForm({ ...form, descriptionAr: e.target.value })}
              />
              <select
                className="admin-select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'visible' | 'hidden' })}
              >
                <option value="visible">{t.visible}</option>
                <option value="hidden">{t.hidden}</option>
              </select>
              <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={form.comingSoon}
                  onChange={(e) => setForm({ ...form, comingSoon: e.target.checked })}
                />
                {t.markComingSoon}
              </label>
              <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
                <button type="submit" className="button primary" disabled={busy}>
                  {editingId ? t.update : t.create}
                </button>
                <button type="button" className="button secondary" onClick={() => setModalOpen(false)}>
                  {t.cancel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
