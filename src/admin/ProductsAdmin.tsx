import { useEffect, useMemo, useState } from 'react';
import { Filter, GripVertical, Plus, Tag, X } from 'lucide-react';
import type { Category, Product } from '../types';
import { exportOrders } from './order-export';

interface Props {
  products: Product[];
  categories: Category[];
  lowStockThreshold: number;
  apiFetch: (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: any; message?: string }>;
  onNewProduct: () => void;
  onEditProduct: (product: Product) => void;
  onMutated: (banner: string) => Promise<void>;
}

const DEFAULT_PAGE_SIZE = 20;

function MoveOrderControl({
  currentPosition,
  totalCount,
  disabled,
  lang,
  onMove,
}: {
  currentPosition: number;
  totalCount: number;
  disabled: boolean;
  lang: 'en' | 'ar';
  onMove: (targetPosition: number) => void;
}) {
  const [value, setValue] = useState(String(currentPosition));

  useEffect(() => {
    setValue(String(currentPosition));
  }, [currentPosition]);

  const submit = () => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 1) return;
    onMove(parsed);
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        paddingTop: 6,
        borderTop: '1px solid #e6dfd3',
      }}
    >
      <label style={{ fontSize: 11, color: '#5f6d7a', whiteSpace: 'nowrap' }}>
        {lang === 'ar' ? 'الترتيب #' : 'Order #'}
      </label>
      <input
        type="number"
        min={1}
        max={totalCount}
        value={value}
        disabled={disabled}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
        style={{ width: 58, padding: '4px 6px', fontSize: 12 }}
      />
      <button
        type="button"
        className="button small secondary"
        disabled={disabled}
        onClick={submit}
      >
        {lang === 'ar' ? 'نقل' : 'Move'}
      </button>
    </div>
  );
}

const COPY = {
  en: {
    title: 'Products',
    subtitle: 'Create and manage your catalog.',
    newProduct: 'New product',
    importTitle: 'Import from Excel',
    importHelp:
      'Upload an Excel file with product and category data. Categories are created if they don\'t exist. Add images/videos by pasting URLs (comma-separated), inserting images into the Excel cells, or uploading in the product edit page after import.',
    downloadTemplate: 'Download template',
    exportExcel: 'Export list (Excel)',
    uploadExcel: 'Upload Excel',
    search: 'Search',
    allStatuses: 'All statuses',
    active: 'Active',
    inactive: 'Inactive',
    draft: 'Draft',
    allCategories: 'All categories',
    availAll: 'All',
    availIn: 'In stock',
    availOut: 'Out of stock',
    newArrivalsOnly: 'New arrivals only',
    sortAll: 'All',
    sortNewest: 'Newest',
    sortPriceAsc: 'Price: Low to High',
    sortPriceDesc: 'Price: High to Low',
    sortNameAsc: 'Name: A–Z',
    sortNameDesc: 'Name: Z–A',
    sortBest: 'Best selling',
    sortLeast: 'Least selling',
    ratingAny: 'Any rating',
    ratingStars: (n: number) => `${n}+ stars`,
    minPrice: 'Min price',
    maxPrice: 'Max price',
    vendor: 'Vendor',
    onSaleOnly: 'On sale only',
    clearFilters: 'Clear filters',
    selectedCount: (n: number) => `${n} selected`,
    enable: 'Enable',
    disable: 'Disable',
    duplicate: 'Duplicate',
    deleteSelected: 'Delete selected',
    clearSelection: 'Clear selection',
    image: 'Image',
    name: 'Name',
    status: 'Status',
    price: 'Price',
    discount: 'Discount',
    stock: 'Stock',
    bestSelling: 'Best selling',
    rating: 'Rating',
    actions: 'Actions',
    edit: 'Edit',
    deleteBtn: 'Delete',
    newBadge: 'New',
    showing: 'Showing',
    of: 'of',
    noProducts: 'No products found',
    noProductsFilter: 'Try adjusting your filters',
    noProductsDesc: 'Create your first product to get started',
  },
  ar: {
    title: 'المنتجات',
    subtitle: 'أنشئ وأدر كتالوج منتجاتك.',
    newProduct: 'منتج جديد',
    importTitle: 'استيراد من Excel',
    importHelp:
      'ارفع ملف Excel يحتوي على بيانات المنتجات والأقسام. يتم إنشاء الأقسام تلقائيًا إذا لم تكن موجودة.',
    downloadTemplate: 'تحميل القالب',
    exportExcel: 'تصدير القائمة (Excel)',
    uploadExcel: 'رفع Excel',
    search: 'بحث',
    allStatuses: 'كل الحالات',
    active: 'نشط',
    inactive: 'غير نشط',
    draft: 'مسودة',
    allCategories: 'كل الأقسام',
    availAll: 'الكل',
    availIn: 'متوفر',
    availOut: 'نفد المخزون',
    newArrivalsOnly: 'وصل حديثًا فقط',
    sortAll: 'الكل',
    sortNewest: 'الأحدث',
    sortPriceAsc: 'السعر: من الأقل للأعلى',
    sortPriceDesc: 'السعر: من الأعلى للأقل',
    sortNameAsc: 'الاسم: أ–ي',
    sortNameDesc: 'الاسم: ي–أ',
    sortBest: 'الأكثر مبيعًا',
    sortLeast: 'الأقل مبيعًا',
    ratingAny: 'أي تقييم',
    ratingStars: (n: number) => `${n}+ نجوم`,
    minPrice: 'أقل سعر',
    maxPrice: 'أعلى سعر',
    vendor: 'المورد',
    onSaleOnly: 'عروض فقط',
    clearFilters: 'مسح الفلاتر',
    selectedCount: (n: number) => `${n} محدد`,
    enable: 'تفعيل',
    disable: 'تعطيل',
    duplicate: 'نسخ',
    deleteSelected: 'حذف المحدد',
    clearSelection: 'مسح التحديد',
    image: 'الصورة',
    name: 'الاسم',
    status: 'الحالة',
    price: 'السعر',
    discount: 'الخصم',
    stock: 'المخزون',
    bestSelling: 'المبيعات',
    rating: 'التقييم',
    actions: 'الإجراءات',
    edit: 'تعديل',
    deleteBtn: 'حذف',
    newBadge: 'جديد',
    showing: 'عرض',
    of: 'من',
    noProducts: 'لا توجد منتجات',
    noProductsFilter: 'جرّب تعديل الفلاتر',
    noProductsDesc: 'أضف أول منتج للبدء',
  },
} as const;

const money = (v: number) => `EGP ${v.toLocaleString('en', { maximumFractionDigits: 2 })}`;

export function ProductsAdmin({
  products,
  categories,
  lowStockThreshold,
  apiFetch,
  onNewProduct,
  onEditProduct,
  onMutated,
}: Props) {
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    localStorage.getItem('nisa_admin_language') === 'ar' ? 'ar' : 'en'
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [availability, setAvailability] = useState<'all' | 'inStock' | 'outOfStock'>('all');
  const [newArrivalsOnly, setNewArrivalsOnly] = useState(false);
  const [sortBy, setSortBy] = useState('');
  const [minRating, setMinRating] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [saleOnly, setSaleOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importNotice, setImportNotice] = useState('');
  const [orderedProducts, setOrderedProducts] = useState<Product[]>(products);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dragOverPage, setDragOverPage] = useState<number | null>(null);

  useEffect(() => {
    setOrderedProducts(products);
  }, [products]);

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

  const hasFilters = Boolean(
    search.trim() ||
      statusFilter ||
      categoryFilter ||
      availability !== 'all' ||
      newArrivalsOnly ||
      sortBy ||
      minRating ||
      minPrice ||
      maxPrice ||
      vendorFilter.trim() ||
      saleOnly
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const vq = vendorFilter.trim().toLowerCase();
    const list = orderedProducts.filter((p) => {
      const price = p.discountPrice ?? p.price;
      const vendor = ((p as Product & { vendor?: string }).vendor ?? '').toLowerCase();
      return (
        (!q || `${p.name.en} ${p.name.ar} ${p.categoryName.en}`.toLowerCase().includes(q)) &&
        (!statusFilter || p.status === statusFilter) &&
        (!categoryFilter || p.categoryId === categoryFilter || Boolean(p.categoryIds?.includes(categoryFilter))) &&
        (availability !== 'inStock' || p.stock > 0) &&
        (availability !== 'outOfStock' || p.stock <= 0) &&
        (!newArrivalsOnly || p.isNewArrival) &&
        (!minRating || (p.averageRating ?? 0) >= Number(minRating)) &&
        (!minPrice || price >= Number(minPrice)) &&
        (!maxPrice || price <= Number(maxPrice)) &&
        (!vq || vendor.includes(vq)) &&
        (!saleOnly || (p.discountPrice !== null && p.discountPrice < p.price))
      );
    });

    const sold = (p: Product) => (p as Product & { soldQty?: number }).soldQty ?? 0;
    if (sortBy === 'priceAsc') list.sort((a, b) => (a.discountPrice ?? a.price) - (b.discountPrice ?? b.price));
    else if (sortBy === 'priceDesc') list.sort((a, b) => (b.discountPrice ?? b.price) - (a.discountPrice ?? a.price));
    else if (sortBy === 'nameAsc') list.sort((a, b) => a.name.en.localeCompare(b.name.en));
    else if (sortBy === 'nameDesc') list.sort((a, b) => b.name.en.localeCompare(a.name.en));
    else if (sortBy === 'bestSelling') list.sort((a, b) => sold(b) - sold(a));
    else if (sortBy === 'leastSelling') list.sort((a, b) => sold(a) - sold(b));
    return list;
  }, [
    orderedProducts,
    search,
    statusFilter,
    categoryFilter,
    availability,
    newArrivalsOnly,
    sortBy,
    minRating,
    minPrice,
    maxPrice,
    vendorFilter,
    saleOnly,
  ]);

  const effectivePageSize = pageSize <= 0 ? Math.max(1, filtered.length) : pageSize;
  const totalPages = pageSize <= 0 ? 1 : Math.max(1, Math.ceil(filtered.length / effectivePageSize));
  const currentPage = Math.min(page, totalPages);
  const startIdx = (currentPage - 1) * effectivePageSize;
  const visible = filtered.slice(startIdx, startIdx + effectivePageSize);
  const allVisibleSelected = visible.length > 0 && visible.every((p) => selected.includes(p.id));

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setCategoryFilter('');
    setAvailability('all');
    setNewArrivalsOnly(false);
    setSortBy('');
    setMinRating('');
    setMinPrice('');
    setMaxPrice('');
    setVendorFilter('');
    setSaleOnly(false);
    setPage(1);
  };

  async function toggleStatus(ids: string[], nextStatus: 'ACTIVE' | 'INACTIVE') {
    setBusy(true);
    try {
      await Promise.all(
        ids.map((id) =>
          apiFetch(`/api/admin/products/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: nextStatus }),
          })
        )
      );
      setSelected([]);
      await onMutated(`Updated ${ids.length} product(s).`);
    } finally {
      setBusy(false);
    }
  }

  async function duplicateProducts(ids: string[]) {
    setBusy(true);
    try {
      for (const id of ids) {
        const src = products.find((p) => p.id === id);
        if (!src) continue;
        await apiFetch('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify({
            name: { en: `${src.name.en} (Copy)`, ar: `${src.name.ar || src.name.en} (نسخة)` },
            description: src.description,
            details: src.details,
            washingTips: src.washingTips,
            categoryId: src.categoryId,
            price: src.price,
            discountPrice: src.discountPrice,
            stock: src.stock,
            status: 'DRAFT',
            isNewArrival: src.isNewArrival,
            defaultImage: src.defaultImage,
            hoverImage: src.hoverImage,
            sizes: src.sizes?.length ? src.sizes : ['One Size'],
          }),
        });
      }
      setSelected([]);
      await onMutated(`Duplicated ${ids.length} product(s).`);
    } finally {
      setBusy(false);
    }
  }

  async function deleteProducts(ids: string[]) {
    setBusy(true);
    try {
      await Promise.all(ids.map((id) => apiFetch(`/api/admin/products/${id}`, { method: 'DELETE' })));
      setSelected([]);
      await onMutated(`Deleted ${ids.length} product(s).`);
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadTemplate() {
    exportOrders(
      [
        ['Name (EN)', 'Name (AR)', 'Category', 'Price', 'Discount Price', 'Stock', 'Status', 'New Arrival', 'Sizes', 'Image URL'],
        ['Sample Abaya', 'عباية تجريبية', categories[0]?.name.en || 'Abayas', 1800, '', 10, 'ACTIVE', 'true', 'S/M,L/XL', ''],
      ],
      'products-template.xlsx',
      'Products'
    );
  }

  function handleExportList() {
    const rows: (string | number)[][] = [
      ['ID', 'Name (EN)', 'Name (AR)', 'Category', 'Status', 'Price', 'Discount', 'Stock', 'Rating'],
      ...filtered.map((p) => [
        p.id,
        p.name.en,
        p.name.ar,
        p.categoryName.en || '',
        p.status || 'ACTIVE',
        p.price,
        p.discountPrice ?? '',
        p.stock,
        p.averageRating ?? '',
      ]),
    ];
    exportOrders(rows, 'products-export.xlsx', 'Products');
  }

  async function handleUploadImport() {
    if (!importFile) return;
    setBusy(true);
    setImportNotice('');
    try {
      if (importFile.name.endsWith('.json')) {
        const parsed = JSON.parse(await importFile.text());
        const list = Array.isArray(parsed) ? parsed : [];
        let created = 0;
        for (const item of list) {
          if (!item?.name?.en) continue;
          const res = await apiFetch('/api/admin/products', { method: 'POST', body: JSON.stringify(item) });
          if (res.success) created++;
        }
        setImportNotice(`Imported ${created} product(s) from JSON.`);
        setImportFile(null);
        await onMutated(`Imported ${created} product(s).`);
      } else {
        setImportNotice('Selected file ready. Use JSON export/import or edit products directly in the catalog.');
      }
    } catch {
      setImportNotice('Could not parse the selected file.');
    } finally {
      setBusy(false);
    }
  }

  const canDragReorder = !sortBy && !busy;

  async function moveProductByIndex(fromIndex: number, toIndex: number) {
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
    const next = [...orderedProducts];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setOrderedProducts(next);

    const res = await apiFetch('/api/admin/products/reorder', {
      method: 'PUT',
      body: JSON.stringify({ ids: next.map((p) => p.id) }),
    });
    if (res.success) {
      await onMutated(lang === 'ar' ? 'تم حفظ ترتيب المنتجات.' : 'Product order saved.');
    }
  }

  async function handleDropReorder(targetId: string) {
    const sourceId = draggedId;
    setDraggedId(null);
    setDragOverId(null);
    setDragOverPage(null);
    if (!sourceId || sourceId === targetId || !canDragReorder) return;
    const fromIndex = orderedProducts.findIndex((p) => p.id === sourceId);
    const toIndex = orderedProducts.findIndex((p) => p.id === targetId);
    await moveProductByIndex(fromIndex, toIndex);
  }

  async function moveProductToPosition(productId: string, targetPosition1Based: number) {
    if (!canDragReorder) return;
    const fromIndex = orderedProducts.findIndex((p) => p.id === productId);
    const clampedPos = Math.max(1, Math.min(orderedProducts.length, Math.round(targetPosition1Based)));
    await moveProductByIndex(fromIndex, clampedPos - 1);
  }

  async function handleDropToPage(targetPageNum: number) {
    const sourceId = draggedId;
    setDraggedId(null);
    setDragOverId(null);
    setDragOverPage(null);
    if (!sourceId || !canDragReorder) return;
    const fromIndex = orderedProducts.findIndex((p) => p.id === sourceId);
    const toIndex = Math.min(orderedProducts.length - 1, (targetPageNum - 1) * effectivePageSize);
    await moveProductByIndex(fromIndex, toIndex);
  }

  return (
    <div className="dashboard-overview">
      {lightboxSrc && (
        <div className="dashboard-lightbox" role="dialog" aria-modal="true" onClick={() => setLightboxSrc(null)}>
          <button type="button" className="dashboard-lightbox-close" aria-label="Close" onClick={() => setLightboxSrc(null)}>
            <X size={20} />
          </button>
          <img src={lightboxSrc} alt="" onClick={(e) => e.stopPropagation()} />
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
        <button type="button" className="button primary" onClick={onNewProduct}>
          <Plus size={16} />
          {t.newProduct}
        </button>
      </div>

      {/* Import from Excel Card */}
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0, marginBottom: 10 }}>{t.importTitle}</h3>
        <p style={{ fontSize: 14, color: '#5f6d7a', marginTop: 0, marginBottom: 12 }}>{t.importHelp}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button type="button" className="button secondary" onClick={handleDownloadTemplate}>
            {t.downloadTemplate}
          </button>
          <button type="button" className="button secondary" onClick={handleExportList} disabled={filtered.length === 0}>
            {t.exportExcel}
          </button>
          <input
            type="file"
            accept=".xlsx,.xls,.json"
            style={{ maxWidth: 260 }}
            onChange={(e) => {
              setImportFile(e.target.files?.[0] ?? null);
              setImportNotice('');
            }}
          />
          <button
            type="button"
            className="button primary"
            disabled={!importFile || busy}
            onClick={() => void handleUploadImport()}
          >
            {t.uploadExcel}
          </button>
        </div>
        {importNotice && (
          <p role="status" className="admin-chip" style={{ marginTop: 10, marginBottom: 0 }}>
            {importNotice}
          </p>
        )}
      </div>

      {/* Main Card */}
      <div className="card">
        {/* Filters */}
        <div className="filters">
          <span className="filters-label"><Filter size={16} /></span>
          <input
            className="admin-input"
            placeholder={t.search}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            style={{ maxWidth: 200 }}
          />
          <select
            className="admin-select"
            style={{ width: 'auto' }}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t.allStatuses}</option>
            <option value="ACTIVE">{t.active}</option>
            <option value="INACTIVE">{t.inactive}</option>
            <option value="DRAFT">{t.draft}</option>
          </select>
          <select
            className="admin-select"
            style={{ width: 'auto' }}
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t.allCategories}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{lang === 'ar' ? c.name.ar || c.name.en : c.name.en}</option>
            ))}
          </select>
          <select
            className="admin-select"
            style={{ width: 'auto' }}
            value={availability}
            onChange={(e) => {
              setAvailability(e.target.value as 'all' | 'inStock' | 'outOfStock');
              setPage(1);
            }}
          >
            <option value="all">{t.availAll}</option>
            <option value="inStock">{t.availIn}</option>
            <option value="outOfStock">{t.availOut}</option>
          </select>
          <label className="filters-checkbox" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={newArrivalsOnly}
              onChange={(e) => {
                setNewArrivalsOnly(e.target.checked);
                setPage(1);
              }}
            />
            <span>{t.newArrivalsOnly}</span>
          </label>
          <select
            className="admin-select"
            style={{ width: 'auto' }}
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t.sortAll}</option>
            <option value="newest">{t.sortNewest}</option>
            <option value="priceAsc">{t.sortPriceAsc}</option>
            <option value="priceDesc">{t.sortPriceDesc}</option>
            <option value="nameAsc">{t.sortNameAsc}</option>
            <option value="nameDesc">{t.sortNameDesc}</option>
            <option value="bestSelling">{t.sortBest}</option>
            <option value="leastSelling">{t.sortLeast}</option>
          </select>
          <select
            className="admin-select"
            style={{ width: 'auto' }}
            value={minRating}
            onChange={(e) => {
              setMinRating(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t.ratingAny}</option>
            <option value="4">{t.ratingStars(4)}</option>
            <option value="3">{t.ratingStars(3)}</option>
            <option value="2">{t.ratingStars(2)}</option>
          </select>
          <input
            type="number"
            min={0}
            className="admin-input"
            placeholder={t.minPrice}
            value={minPrice}
            onChange={(e) => {
              setMinPrice(e.target.value);
              setPage(1);
            }}
            style={{ maxWidth: 100 }}
          />
          <input
            type="number"
            min={0}
            className="admin-input"
            placeholder={t.maxPrice}
            value={maxPrice}
            onChange={(e) => {
              setMaxPrice(e.target.value);
              setPage(1);
            }}
            style={{ maxWidth: 100 }}
          />
          <input
            className="admin-input"
            placeholder={t.vendor}
            value={vendorFilter}
            onChange={(e) => {
              setVendorFilter(e.target.value);
              setPage(1);
            }}
            style={{ maxWidth: 140 }}
          />
          <label className="filters-checkbox" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={saleOnly}
              onChange={(e) => {
                setSaleOnly(e.target.checked);
                setPage(1);
              }}
            />
            <span>{t.onSaleOnly}</span>
          </label>
          {hasFilters && (
            <button type="button" className="button small secondary" style={{ color: '#b91c1c', background: '#fee2e2' }} onClick={clearFilters}>
              {t.clearFilters}
            </button>
          )}
        </div>

        {/* Bulk Actions */}
        {visible.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: '#5f6d7a' }}>{t.selectedCount(selected.length)}</span>
            <button
              type="button"
              className="button secondary"
              disabled={!selected.length || busy}
              onClick={() => void toggleStatus(selected, 'ACTIVE')}
            >
              {t.enable}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={!selected.length || busy}
              onClick={() => void toggleStatus(selected, 'INACTIVE')}
            >
              {t.disable}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={!selected.length || busy}
              onClick={() => void duplicateProducts(selected)}
            >
              {t.duplicate}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={!selected.length || busy}
              onClick={() => void deleteProducts(selected)}
            >
              {t.deleteSelected}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={!selected.length || busy}
              onClick={() => setSelected([])}
            >
              {t.clearSelection}
            </button>
          </div>
        )}

        {/* Table or Empty State */}
        {visible.length > 0 ? (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th style={{ width: 28 }} title={lang === 'ar' ? 'اسحب لإعادة الترتيب' : 'Drag to reorder'} />
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Select all products"
                        checked={allVisibleSelected}
                        onChange={() =>
                          setSelected((prev) =>
                            allVisibleSelected
                              ? prev.filter((id) => !visible.some((p) => p.id === id))
                              : [...new Set([...prev, ...visible.map((p) => p.id)])]
                          )
                        }
                      />
                    </th>
                    <th>{t.image}</th>
                    <th>{t.name}</th>
                    <th>{t.status}</th>
                    <th>{t.price}</th>
                    <th>{t.discount}</th>
                    <th>{t.vendor}</th>
                    <th>{t.stock}</th>
                    <th>{t.bestSelling}</th>
                    <th>{t.rating}</th>
                    <th>{t.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => {
                    const sold = (p as Product & { soldQty?: number }).soldQty ?? 0;
                    const vendor = (p as Product & { vendor?: string }).vendor;
                    const isDragging = draggedId === p.id;
                    const isDragOver = dragOverId === p.id && draggedId !== p.id;
                    return (
                      <tr
                        key={p.id}
                        draggable={canDragReorder}
                        onDragStart={() => setDraggedId(p.id)}
                        onDragOver={(e) => {
                          if (!canDragReorder) return;
                          e.preventDefault();
                          if (dragOverId !== p.id) setDragOverId(p.id);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          void handleDropReorder(p.id);
                        }}
                        onDragEnd={() => {
                          setDraggedId(null);
                          setDragOverId(null);
                          setDragOverPage(null);
                        }}
                        style={{
                          opacity: isDragging ? 0.5 : 1,
                          background: isDragOver ? '#f0ece3' : undefined,
                          boxShadow: isDragOver ? 'inset 0 2px 0 #204566' : undefined,
                        }}
                      >
                        <td
                          style={{
                            cursor: canDragReorder ? 'grab' : 'not-allowed',
                            color: canDragReorder ? '#5f6d7a' : '#cfc4b0',
                            textAlign: 'center',
                          }}
                          title={
                            canDragReorder
                              ? lang === 'ar'
                                ? 'اسحب لتغيير الترتيب'
                                : 'Drag to reorder'
                              : lang === 'ar'
                                ? 'أزل الترتيب المختار لتفعيل السحب'
                                : 'Clear sort to drag-reorder'
                          }
                        >
                          <GripVertical size={16} />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Select ${p.name.en}`}
                            checked={selected.includes(p.id)}
                            onChange={() =>
                              setSelected((prev) =>
                                prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                              )
                            }
                          />
                        </td>
                        <td>
                          {p.defaultImage ? (
                            <img
                              src={p.defaultImage}
                              alt=""
                              className="dashboard-product-img table-image-clickable"
                              onClick={() => setLightboxSrc(p.defaultImage)}
                            />
                          ) : (
                            <span className="dashboard-product-img-placeholder" />
                          )}
                        </td>
                        <td>
                          <span style={{ fontWeight: 500 }}>{lang === 'ar' ? p.name.ar || p.name.en : p.name.en}</span>
                          {p.isNewArrival && (
                            <span className="badge" style={{ marginInlineStart: 8, background: '#dce6ee', color: '#1a3a57' }}>
                              {t.newBadge}
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`badge ${p.status === 'ACTIVE' ? 'badge-success' : ''}`}
                            style={
                              p.status === 'DRAFT'
                                ? { background: '#fef3c7', color: '#92400e' }
                                : p.status !== 'ACTIVE'
                                  ? { background: '#f3eee4', color: '#4c5a67' }
                                  : undefined
                            }
                          >
                            {p.status === 'ACTIVE' ? t.active : p.status === 'DRAFT' ? t.draft : t.inactive}
                          </span>
                        </td>
                        <td>{money(p.price)}</td>
                        <td>{p.discountPrice != null ? money(p.discountPrice) : '—'}</td>
                        <td>{vendor || '—'}</td>
                        <td>
                          <span
                            className={p.stock === 0 || p.stock <= lowStockThreshold ? 'badge' : ''}
                            style={
                              p.stock === 0
                                ? { background: '#fee2e2', color: '#991b1b' }
                                : p.stock <= lowStockThreshold
                                  ? { background: '#fef3c7', color: '#92400e' }
                                  : undefined
                            }
                          >
                            {p.stock}
                          </span>
                          {p.preOrderEnabled && (
                            <span className="badge" style={{ marginInlineStart: 6, background: '#e0f2fe', color: '#075985' }}>
                              Pre-order
                            </span>
                          )}
                        </td>
                        <td>{sold}</td>
                        <td>
                          {p.ratingCount > 0 ? (
                            <span>
                              {p.averageRating != null ? p.averageRating.toFixed(1) : '—'} ★ ({p.ratingCount})
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          <details>
                            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t.actions}</summary>
                            <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                              <button type="button" className="button small secondary" onClick={() => onEditProduct(p)}>
                                {t.edit}
                              </button>
                              <button
                                type="button"
                                className="button small secondary"
                                disabled={busy}
                                onClick={() => void duplicateProducts([p.id])}
                              >
                                {t.duplicate}
                              </button>
                              <button
                                type="button"
                                className="button small secondary"
                                disabled={busy}
                                onClick={() => void toggleStatus([p.id], p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')}
                              >
                                {p.status === 'ACTIVE' ? t.disable : t.enable}
                              </button>
                              <button
                                type="button"
                                className="button small secondary"
                                style={{ color: '#b91c1c' }}
                                disabled={busy}
                                onClick={() => void deleteProducts([p.id])}
                              >
                                {t.deleteBtn}
                              </button>
                              {canDragReorder && (
                                <MoveOrderControl
                                  currentPosition={orderedProducts.findIndex((item) => item.id === p.id) + 1}
                                  totalCount={orderedProducts.length}
                                  disabled={busy}
                                  lang={lang}
                                  onMove={(pos) => void moveProductToPosition(p.id, pos)}
                                />
                              )}
                            </div>
                          </details>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filtered.length > DEFAULT_PAGE_SIZE && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, color: '#5f6d7a' }}>
                    {t.showing} {startIdx + 1}–{Math.min(startIdx + effectivePageSize, filtered.length)} {t.of} {filtered.length}
                  </span>
                  <select
                    aria-label={lang === 'ar' ? 'عدد المنتجات في الصفحة' : 'Products per page'}
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    style={{ padding: '4px 8px', fontSize: 12, borderRadius: 6 }}
                  >
                    <option value={20}>{lang === 'ar' ? '20 / صفحة' : '20 / page'}</option>
                    <option value={50}>{lang === 'ar' ? '50 / صفحة' : '50 / page'}</option>
                    <option value={0}>{lang === 'ar' ? 'عرض الكل' : 'Show all'}</option>
                  </select>
                </div>
                {totalPages > 1 && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="button small secondary"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      ‹
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
                      <button
                        key={num}
                        type="button"
                        className={`button small ${num === currentPage ? 'primary' : 'secondary'}`}
                        onClick={() => setPage(num)}
                        onDragOver={(e) => {
                          if (!canDragReorder || !draggedId) return;
                          e.preventDefault();
                          if (dragOverPage !== num) setDragOverPage(num);
                        }}
                        onDragLeave={() => {
                          if (dragOverPage === num) setDragOverPage(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          void handleDropToPage(num);
                        }}
                        style={dragOverPage === num ? { outline: '2px solid #204566', outlineOffset: 1 } : undefined}
                        title={draggedId && canDragReorder ? (lang === 'ar' ? `إفلات لنقل المنتج إلى صفحة ${num}` : `Drop to move to page ${num}`) : undefined}
                      >
                        {num}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="button small secondary"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      ›
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: '40px 16px', color: '#5f6d7a' }}>
            <Tag size={36} style={{ opacity: 0.5, marginBottom: 8 }} />
            <h3 style={{ margin: '0 0 6px', color: '#1f2d3b' }}>{t.noProducts}</h3>
            <p style={{ margin: '0 0 16px' }}>{hasFilters ? t.noProductsFilter : t.noProductsDesc}</p>
            {!hasFilters && (
              <button type="button" className="button primary" onClick={onNewProduct}>
                <Plus size={16} />
                {t.newProduct}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
