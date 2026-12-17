import { useEffect, useState } from 'react';
import { Category, CatalogQuery, Lang, Product } from '../types';
import { getColorHex, matchCategorySlug, UI_COPY } from '../i18n';
import { api } from '../api/client';
import { normalizeProducts } from '../api/normalize';
import { navigateTo } from '../router';
import { ProductCard } from './ProductCard';
import { SlidersHorizontal, X } from 'lucide-react';

interface CatalogViewProps {
  lang: Lang;
  currencySymbol: string;
  categories: Category[];
  query: CatalogQuery;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onSelectProduct: (product: Product, color?: string) => void;
  onQuickAdd: (product: Product, color: string, size: string) => void;
}

interface ColorOption { value: string; labelEn?: string; labelAr?: string; hex?: string; productCount: number }
interface SizeOption { value: string; label: string; productCount: number }
interface SortOption { value: string; labelEn: string; labelAr: string }

const SORT_FALLBACK: SortOption[] = [
  { value: 'CREATED_DESC', labelEn: 'Newest', labelAr: 'الأحدث' },
  { value: 'PRICE_ASC', labelEn: 'Price: Low to High', labelAr: 'السعر: من الأقل للأعلى' },
  { value: 'PRICE_DESC', labelEn: 'Price: High to Low', labelAr: 'السعر: من الأعلى للأقل' },
  { value: 'TITLE_ASC', labelEn: 'Title A–Z', labelAr: 'العنوان أ–ي' },
  { value: 'BEST_SELLING', labelEn: 'Best selling', labelAr: 'الأكثر مبيعاً' },
];

export function CatalogView({ lang, currencySymbol, categories, query, wishlistIds, onToggleWishlist, onSelectProduct, onQuickAdd }: CatalogViewProps) {
  const t = UI_COPY[lang];
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchDraft, setSearchDraft] = useState(query.search || '');
  const [colors, setColors] = useState<ColorOption[]>([]);
  const [sizes, setSizes] = useState<SizeOption[]>([]);
  const [priceBounds, setPriceBounds] = useState<{ minPrice: number; maxPrice: number }>({ minPrice: 0, maxPrice: 0 });
  const [sorts, setSorts] = useState<SortOption[]>(SORT_FALLBACK);
  const [minPrice, setMinPrice] = useState(query.minPrice != null ? String(query.minPrice) : '');
  const [maxPrice, setMaxPrice] = useState(query.maxPrice != null ? String(query.maxPrice) : '');
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    setSearchDraft(query.search || '');
    setMinPrice(query.minPrice != null ? String(query.minPrice) : '');
    setMaxPrice(query.maxPrice != null ? String(query.maxPrice) : '');
  }, [query.search, query.minPrice, query.maxPrice]);

  const update = (patch: Partial<CatalogQuery>) => {
    navigateTo({ view: 'catalog', lang, query: { ...query, ...patch, page: patch.page ?? 1 } });
  };

  const applyDraftInputs = () => {
    const parsedMin = minPrice.trim() !== '' && Number.isFinite(Number(minPrice)) ? Number(minPrice) : undefined;
    const parsedMax = maxPrice.trim() !== '' && Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : undefined;
    const nextSearch = searchDraft.trim() || undefined;
    if (nextSearch !== query.search || parsedMin !== query.minPrice || parsedMax !== query.maxPrice) {
      update({ search: nextSearch, minPrice: parsedMin, maxPrice: parsedMax });
    }
    setFiltersOpen(false);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    const limit = query.allProducts ? 100 : 12;
    const params = new URLSearchParams({
      page: String(query.page || 1), limit: String(limit), status: 'ACTIVE',
      sort: query.sort || 'CREATED_DESC', for: 'storefront',
    });
    if (query.category) params.set('category', query.category);
    if (query.search) params.set('search', query.search);
    if (query.color) params.set('color', query.color);
    if (query.size) params.set('size', query.size);
    if (query.availability && query.availability !== 'all') params.set('availability', query.availability);
    if (query.newArrival != null) params.set('newArrival', String(query.newArrival));
    if (query.minPrice != null) params.set('minPrice', String(query.minPrice));
    if (query.maxPrice != null) params.set('maxPrice', String(query.maxPrice));
    if (query.minRating != null) params.set('minRating', String(query.minRating));
    api.get(`/api/products?${params}`, { skipCache: true })
      .then(async (res) => {
        if (!active) return;
        const pg = res.pagination;
        let allProducts = normalizeProducts(res.data);
        if (query.allProducts && pg && pg.totalPages > 1) {
          const pages = await Promise.all(Array.from({ length: pg.totalPages - 1 }, (_, i) => {
            const pageParams = new URLSearchParams(params);
            pageParams.set('page', String(i + 2));
            return api.get(`/api/products?${pageParams}`, { skipCache: true });
          }));
          allProducts = allProducts.concat(...pages.map((page) => normalizeProducts(page.data)));
        }
        if (!active) return;
        setProducts(allProducts);
        setTotal(pg?.total ?? allProducts.length);
        setTotalPages(query.allProducts ? 1 : (pg?.totalPages ?? 1));
        setLoading(false);
      })
      .catch(() => { if (active) { setProducts([]); setLoading(false); } });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(query)]);

  useEffect(() => {
    let active = true;
    api.get<ColorOption[]>('/api/products/filters/colors').then((r) => { if (active && Array.isArray(r.data)) setColors(r.data); }).catch(() => { });
    api.get<SizeOption[]>('/api/products/filters/sizes').then((r) => { if (active && Array.isArray(r.data)) setSizes(r.data); }).catch(() => { });
    api.get<{ minPrice: number; maxPrice: number }>('/api/products/filters/price').then((r) => {
      if (active && r.data && typeof r.data.minPrice === 'number' && typeof r.data.maxPrice === 'number') {
        setPriceBounds(r.data);
      }
    }).catch(() => { });
    api.get<SortOption[]>('/api/products/filters/sort').then((r) => {
      if (active && Array.isArray(r.data) && r.data.length) {
        setSorts(r.data.map((s) => ({ value: s.value, labelEn: s.labelEn || s.value, labelAr: s.labelAr || s.labelEn || s.value })));
      }
    }).catch(() => { });
    return () => { active = false; };
  }, []);

  const activeCategoryObj = query.category
    ? categories.find((c) => c.slug === query.category || matchCategorySlug(c.name.en, query.category || ''))
    : undefined;

  return (
    <section className="section catalog-page">
      <div className="catalog-toolbar">
        <button type="button" className="catalog-filter-toggle" onClick={() => setFiltersOpen(true)}><SlidersHorizontal size={18} /> {lang === 'ar' ? 'تصفية' : 'Filters'}</button>
        <span>{total} {lang === 'ar' ? 'منتج' : 'products'}</span>
        <select className="catalog-toolbar-sort" value={query.sort || 'CREATED_DESC'} onChange={(e) => update({ sort: e.target.value === 'CREATED_DESC' ? undefined : e.target.value })} aria-label={t.sortLabel}>
          {sorts.map((s) => <option key={s.value} value={s.value}>{lang === 'ar' ? s.labelAr : s.labelEn}</option>)}
        </select>
      </div>
      {filtersOpen && <div className="catalog-filter-backdrop" onClick={() => setFiltersOpen(false)} />}
      <aside className={`catalog-filter-drawer ${filtersOpen ? 'is-open' : ''}`} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="catalog-filter-heading"><strong>{lang === 'ar' ? 'تصفية' : 'FILTERS'}</strong><button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close filters"><X size={20} /></button></div>
        <div className="catalog-filter-body">
          {activeCategoryObj && <div className="catalog-current-category">{activeCategoryObj.name[lang] || activeCategoryObj.name.en}</div>}
          <div className="catalog-controls">
            <div className="category-pills">
              <button type="button" className={`cat-pill ${!query.category ? 'active' : ''}`} onClick={() => update({ category: undefined })}>{t.allProducts}</button>
              {categories.map((cat) => {
                const isActive = query.category === cat.slug || Boolean(query.category && matchCategorySlug(cat.name.en, query.category));
                return (
                  <button key={cat.id} type="button" className={`cat-pill ${isActive ? 'active' : ''}`}
                    disabled={cat.comingSoon}
                    onClick={() => { if (!cat.comingSoon) update({ category: cat.slug }); }}>
                    {cat.name[lang] || cat.name.en}{cat.comingSoon ? ` (${lang === 'ar' ? 'قريباً' : 'Soon'})` : ''}
                  </button>
                );
              })}
            </div>

            <div className="catalog-filters-right">
              <input type="search" className="catalog-search-input catalog-filter-search" value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                onBlur={() => update({ search: searchDraft.trim() || undefined })}
                onKeyDown={(e) => { if (e.key === 'Enter') update({ search: searchDraft.trim() || undefined }); }}
                placeholder={t.searchPlaceholder} aria-label={t.searchPlaceholder} />

              <select className="catalog-select catalog-filter-availability" value={query.availability || 'all'}
                onChange={(e) => update({ availability: e.target.value === 'all' ? undefined : e.target.value })}
                aria-label={lang === 'ar' ? 'التوفر' : 'Availability'}>
                <option value="all">{lang === 'ar' ? 'الكل' : 'All'}</option>
                <option value="inStock">{t.inStockOnly}</option>
                <option value="outOfStock">{t.outOfStock}</option>
              </select>

              <label className="catalog-filter-new" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem' }}>
                <input type="checkbox" checked={Boolean(query.newArrival)}
                  onChange={(e) => update({ newArrival: e.target.checked || undefined })} />
                {t.newArrivals}
              </label>

              <div className="catalog-filter-price" style={{ display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                  <span style={{ fontWeight: 600, letterSpacing: '0.12em' }}>{lang === 'ar' ? 'السعر' : 'PRICE'}</span>
                  {priceBounds.maxPrice > 0 && (
                    <span style={{ color: 'var(--color-text-muted)' }}>
                      {priceBounds.minPrice.toLocaleString()} – {priceBounds.maxPrice.toLocaleString()} {currencySymbol}
                    </span>
                  )}
                </div>
                {priceBounds.maxPrice > priceBounds.minPrice && (
                  <div style={{ display: 'grid', gap: 6 }}>
                    <input
                      type="range"
                      min={priceBounds.minPrice}
                      max={priceBounds.maxPrice}
                      step={50}
                      value={minPrice !== '' ? Math.min(Number(minPrice), maxPrice !== '' ? Number(maxPrice) : priceBounds.maxPrice) : priceBounds.minPrice}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setMinPrice(String(val));
                        if (maxPrice !== '' && val > Number(maxPrice)) setMaxPrice(String(val));
                      }}
                      aria-label={lang === 'ar' ? 'أقل سعر' : 'Min price slider'}
                    />
                    <input
                      type="range"
                      min={priceBounds.minPrice}
                      max={priceBounds.maxPrice}
                      step={50}
                      value={maxPrice !== '' ? Math.max(Number(maxPrice), minPrice !== '' ? Number(minPrice) : priceBounds.minPrice) : priceBounds.maxPrice}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setMaxPrice(String(val));
                        if (minPrice !== '' && val < Number(minPrice)) setMinPrice(String(val));
                      }}
                      aria-label={lang === 'ar' ? 'أعلى سعر' : 'Max price slider'}
                    />
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="number"
                    min={priceBounds.minPrice}
                    max={priceBounds.maxPrice || undefined}
                    className="catalog-search-input"
                    style={{ flex: 1 }}
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    onBlur={() => update({ minPrice: minPrice.trim() !== '' && Number.isFinite(Number(minPrice)) ? Number(minPrice) : undefined })}
                    onKeyDown={(e) => { if (e.key === 'Enter') update({ minPrice: minPrice.trim() !== '' && Number.isFinite(Number(minPrice)) ? Number(minPrice) : undefined }); }}
                    placeholder={priceBounds.maxPrice > 0 ? String(priceBounds.minPrice) : (lang === 'ar' ? 'أقل سعر' : 'Min')}
                    aria-label="Min price"
                  />
                  <input
                    type="number"
                    min={priceBounds.minPrice}
                    max={priceBounds.maxPrice || undefined}
                    className="catalog-search-input"
                    style={{ flex: 1 }}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    onBlur={() => update({ maxPrice: maxPrice.trim() !== '' && Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : undefined })}
                    onKeyDown={(e) => { if (e.key === 'Enter') update({ maxPrice: maxPrice.trim() !== '' && Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : undefined }); }}
                    placeholder={priceBounds.maxPrice > 0 ? String(priceBounds.maxPrice) : (lang === 'ar' ? 'أعلى سعر' : 'Max')}
                    aria-label="Max price"
                  />
                </div>
              </div>

              <select className="catalog-select catalog-filter-rating" value={query.minRating || ''}
                onChange={(e) => update({ minRating: e.target.value ? Number(e.target.value) : undefined })}
                aria-label={lang === 'ar' ? 'التقييم' : 'Rating'}>
                <option value="">{lang === 'ar' ? 'أي تقييم' : 'Any rating'}</option>
                {[4, 3, 2, 1].map((n) => (<option key={n} value={n}>{n}★+</option>))}
              </select>

              <select className="catalog-select catalog-filter-sort" value={query.sort || 'CREATED_DESC'}
                onChange={(e) => update({ sort: e.target.value === 'CREATED_DESC' ? undefined : e.target.value })}
                aria-label={t.sortLabel}>
                {sorts.map((s) => (<option key={s.value} value={s.value}>{lang === 'ar' ? s.labelAr : s.labelEn}</option>))}
              </select>
            </div>
          </div>

          {colors.length > 0 && (
            <div className="catalog-filter-colors" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 18 }}>
              <button
                type="button"
                className={`catalog-color-all ${!query.color ? 'active' : ''}`}
                onClick={() => update({ color: undefined })}
                title={lang === 'ar' ? 'كل الألوان' : 'All colors'}
                aria-label={lang === 'ar' ? 'كل الألوان' : 'All colors'}
              >
                {lang === 'ar' ? 'الكل' : 'All'}
              </button>
              {colors.map((c) => {
                const label = (lang === 'ar' ? c.labelAr : c.labelEn) || c.labelEn || c.value;
                const hex = c.hex || getColorHex(c.value);
                const active = query.color === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    className={`catalog-color-circle ${active ? 'active' : ''}`}
                    style={{ backgroundColor: hex }}
                    onClick={() => update({ color: active ? undefined : c.value })}
                    title={`${label} (${c.productCount})`}
                    aria-label={label}
                    aria-pressed={active}
                  />
                );
              })}
            </div>
          )}
          {sizes.length > 0 && (
            <div className="catalog-filter-sizes" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
              <button
                type="button"
                className={`cat-pill ${!query.size ? 'active' : ''}`}
                onClick={() => update({ size: undefined })}
              >
                {lang === 'ar' ? 'كل المقاسات' : 'All sizes'}
              </button>
              {sizes.map((s) => {
                const active = query.size === s.value;
                return (
                  <button
                    key={s.value}
                    type="button"
                    className={`cat-pill ${active ? 'active' : ''}`}
                    onClick={() => update({ size: active ? undefined : s.value })}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="catalog-filter-footer" style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="catalog-filter-clear"
            onClick={() => {
              navigateTo({ view: 'catalog', lang, query: {} });
              setFiltersOpen(false);
            }}
          >
            {t.clearFilters}
          </button>
          <button type="button" onClick={applyDraftInputs}>{lang === 'ar' ? 'تطبيق' : 'Apply'}</button>
        </div>
      </aside>

      {loading ? (
        <div style={{ minHeight: '75vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <p role="status" style={{ padding: '32px 0', color: 'var(--color-text-muted)', letterSpacing: '0.08em' }}>…</p>
        </div>
      ) : products.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '56px 12px' }}>
          <p style={{ marginBottom: 18, color: 'var(--color-neutral-muted)' }}>{t.noResults}</p>
          <button type="button" className="btn" onClick={() => navigateTo({ view: 'catalog', lang, query: {} })}>{t.clearFilters}</button>
        </div>
      ) : (
        <>
          <div className="product-grid">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} lang={lang} currencySymbol={currencySymbol}
                isWishlisted={wishlistIds.includes(product.id)}
                initialColor={query.color}
                onSelect={onSelectProduct} onToggleWishlist={onToggleWishlist} onQuickAdd={onQuickAdd} />
            ))}
          </div>
          {totalPages > 1 && (
            <nav aria-label={lang === 'ar' ? 'صفحات' : 'Pages'} style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 28, flexWrap: 'wrap' }}>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" className={`cat-pill ${(query.page || 1) === n ? 'active' : ''}`}
                  onClick={() => update({ page: n })} aria-current={(query.page || 1) === n ? 'page' : undefined}>{n}</button>
              ))}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
