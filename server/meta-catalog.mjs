const columns = [
  'id', 'title', 'description', 'availability', 'condition', 'price',
  'link', 'image_link', 'brand', 'sale_price',
];

const extendedColumns = [
  'id', 'title', 'description', 'availability', 'condition', 'price',
  'link', 'image_link', 'additional_image_link', 'brand', 'sale_price',
  'product_type', 'google_product_category', 'item_group_id', 'color', 'size', 'inventory',
];

function imageUrl(path, origin) {
  if (!path) return '';
  try {
    const url = new URL(path, origin);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function csvCell(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}

function price(value) {
  return value.toFixed(2) + ' EGP';
}

function resolveOrigin(req) {
  const protocol = req.get('x-forwarded-proto') === 'https' ? 'https' : req.protocol;
  return process.env.STOREFRONT_URL || `${protocol}://${req.get('host')}`;
}

export function registerMetaCatalog(app, store, requireAdmin) {
  app.get('/api/store/meta-catalog.csv', (req, res) => {
    const origin = resolveOrigin(req);
    const rows = [columns.join(',')];
    const ids = new Set();
    for (const product of store.listProducts({ activeOnly: true })) {
      const id = String(product.id ?? '');
      const title = product.name.ar || product.name.en;
      const slug = product.slug.ar || product.slug.en;
      const image = imageUrl(product.defaultImage || product.colors?.find(color => color.imageUrl)?.imageUrl, origin);
      if (!id || ids.has(id) || !title || !slug || !image || !Number.isFinite(product.price) || product.price <= 0) continue;
      const description = (product.description.ar || product.description.en || '')
        .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const salePrice = product.discountPrice;
      const link = new URL('/ar/product/' + encodeURIComponent(slug), origin).href;
      rows.push([
        id, title, description || title, product.stock > 0 ? 'in stock' : 'out of stock',
        'new', price(product.price), link, image, 'Nisa',
        salePrice > 0 && salePrice < product.price ? price(salePrice) : '',
      ].map(csvCell).join(','));
      ids.add(id);
    }
    res.set('Cache-Control', 'no-store').type('text/csv').send(rows.join('\r\n') + '\r\n');
  });

  app.get('/api/store/meta-catalog-extended.csv', (req, res) => {
    const origin = resolveOrigin(req);
    const lang = req.query.lang === 'en' ? 'en' : 'ar';
    const categoryMap = new Map((store.listCategories?.() ?? []).map(c => [c.id, c.name?.[lang] || c.name?.en || '']));
    const rows = [extendedColumns.join(',')];
    const ids = new Set();
    for (const product of store.listProducts({ activeOnly: true })) {
      const id = String(product.id ?? '');
      const title = product.name?.[lang] || product.name?.en || product.name?.ar;
      const slug = product.slug?.[lang] || product.slug?.en || product.slug?.ar;
      const primaryImage = imageUrl(product.defaultImage || product.colors?.find(c => c.imageUrl)?.imageUrl, origin);
      if (!id || ids.has(id) || !title || !slug || !primaryImage || !Number.isFinite(product.price) || product.price <= 0) continue;
      const extraImages = (product.colors || [])
        .map(c => imageUrl(c.imageUrl, origin))
        .filter(u => u && u !== primaryImage);
      const description = (product.description?.[lang] || product.description?.en || product.description?.ar || '')
        .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const salePrice = product.discountPrice;
      const link = new URL('/' + lang + '/product/' + encodeURIComponent(slug), origin).href;
      const colors = (product.colors || []).map(c => c.color || c.name).filter(Boolean).join('/');
      const sizes = Array.isArray(product.sizes) ? product.sizes.join('/') : '';
      const category = categoryMap.get(product.categoryId) || 'Modest Fashion';

      rows.push([
        id,
        title,
        description || title,
        product.stock > 0 ? 'in stock' : 'out of stock',
        'new',
        price(product.price),
        link,
        primaryImage,
        [...new Set(extraImages)].slice(0, 5).join(','),
        'Nisa',
        salePrice > 0 && salePrice < product.price ? price(salePrice) : '',
        category,
        'Apparel & Accessories > Clothing',
        id,
        colors,
        sizes,
        Math.max(0, Number(product.stock ?? 0)),
      ].map(csvCell).join(','));
      ids.add(id);
    }
    res.set('Cache-Control', 'no-store').type('text/csv').send(rows.join('\r\n') + '\r\n');
  });

  if (requireAdmin) {
    app.get('/api/admin/meta-catalog/audit', requireAdmin, (req, res) => {
      const origin = resolveOrigin(req);
      const products = store.listProducts({ activeOnly: true });
      let eligibleCount = 0;
      let inStockCount = 0;
      let outOfStockCount = 0;
      const issues = [];
      for (const p of products) {
        const image = imageUrl(p.defaultImage || p.colors?.find(c => c.imageUrl)?.imageUrl, origin);
        const title = p.name?.ar || p.name?.en || '';
        const slug = p.slug?.ar || p.slug?.en || '';
        const desc = (p.description?.ar || p.description?.en || '').replace(/<[^>]*>/g, ' ').trim();
        const reasons = [];
        if (!image) reasons.push('Missing product image');
        if (!title) reasons.push('Missing title');
        if (!slug) reasons.push('Missing URL slug');
        if (!Number.isFinite(p.price) || p.price <= 0) reasons.push('Invalid price');
        if (reasons.length) {
          issues.push({ id: p.id, name: title || p.id, reasons });
        } else {
          eligibleCount++;
          if ((p.stock ?? 0) > 0) inStockCount++;
          else outOfStockCount++;
          if (desc.length < 10) {
            issues.push({ id: p.id, name: title, reasons: ['Short or missing description (recommended for Meta Ads)'] });
          }
        }
      }
      res.set('Cache-Control', 'no-store').json({
        success: true,
        data: {
          totalActive: products.length,
          eligibleCount,
          inStockCount,
          outOfStockCount,
          excludedCount: products.length - eligibleCount,
          issues: issues.slice(0, 15),
        },
      });
    });
  }
}
