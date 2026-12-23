import { memo, useEffect, useMemo, useState } from 'react';
import { Heart } from 'lucide-react';
import { Lang, Product } from '../types';
import { getColorHex, UI_COPY } from '../i18n';
import { getResponsiveImageProps, preloadImages, sharpUrl, thumbnailUrl } from '../utils/responsiveImage';

interface ProductCardProps {
  product: Product;
  lang: Lang;
  currencySymbol: string;
  isWishlisted: boolean;
  onSelect: (product: Product, color?: string) => void;
  onToggleWishlist: (productId: string) => void;
  onQuickAdd: (product: Product, color: string, size: string) => void;
  initialColor?: string;
}

/**
 * Cards render together immediately: the tiny ?w=400 thumbnail is the first
 * paint for every card (no scroll-triggered mounting), then the sharp
 * ?w=800 image and every color/hover variant preload in the background
 * and swap in when ready. Nothing waits for scroll.
 */
export const ProductCard = memo(function ProductCard({
  product,
  lang,
  currencySymbol,
  isWishlisted,
  onSelect,
  onToggleWishlist,
  onQuickAdd,
  initialColor,
}: ProductCardProps) {
  const t = UI_COPY[lang];
  const matchedInitialColor = initialColor
    ? product.colors.find((c) => c.color.trim().toLowerCase() === initialColor.trim().toLowerCase())?.color
    : undefined;
  const defaultImageColor = product.defaultImage
    ? product.colors.find((c) => c.imageUrl && c.imageUrl === product.defaultImage)?.color
    : undefined;
  const firstAvailableColor =
    matchedInitialColor ||
    defaultImageColor ||
    product.colors.find((c) => c.available && !c.outOfStock)?.color ||
    product.colors[0]?.color ||
    'Default';
  const [selectedColor, setSelectedColor] = useState(firstAvailableColor);
  const [colorChosen, setColorChosen] = useState(Boolean(matchedInitialColor));
  const [sharpReady, setSharpReady] = useState(false);

  useEffect(() => {
    if (matchedInitialColor) {
      setSelectedColor(matchedInitialColor);
      setColorChosen(true);
    } else {
      setSelectedColor(firstAvailableColor);
      setColorChosen(false);
    }
  }, [product.id, matchedInitialColor, firstAvailableColor]);

  const activeColorObj = product.colors.find((c) => c.color === selectedColor);
  const cardImage = colorChosen ? activeColorObj?.imageUrl || product.defaultImage : product.defaultImage;
  const sharpMain = sharpUrl(cardImage);
  const thumbMain = thumbnailUrl(cardImage);
  const showDefaultHover = !colorChosen || cardImage === product.defaultImage;
  const sharpHover = showDefaultHover && product.hoverImage ? sharpUrl(product.hoverImage) : '';
  const hoverImage = sharpHover && sharpHover !== sharpMain ? sharpHover : '';

  const hasSale =
    product.discountPrice !== null &&
    product.discountPrice !== undefined &&
    product.discountPrice < product.price;

  const activeColorOutOfStock = Boolean(
    activeColorObj && (activeColorObj.outOfStock || activeColorObj.available === false)
  );
  const activeColorVariants = product.variants.filter(
    (v) => v.color.trim().toLowerCase() === selectedColor.trim().toLowerCase()
  );
  const activeColorHasVariantStock =
    activeColorVariants.length > 0
      ? activeColorVariants.some((v) => !v.outOfStock && v.stock > 0)
      : true;
  const inStock = product.stock > 0 && !activeColorOutOfStock && activeColorHasVariantStock;
  const canPreOrder = !inStock && Boolean(product.preOrderEnabled);

  // Background-preload every variant (all colors + hover) once, immediately —
  // never gated on scroll/hover. Deduped globally in responsiveImage.ts.
  useEffect(() => {
    const urls: Array<string | undefined> = [
      sharpMain,
      sharpHover || undefined,
      ...product.colors.map((c) => sharpUrl(c.imageUrl)),
      ...(product.images || []).map((u) => sharpUrl(u)),
    ];
    preloadImages(urls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  // Reset sharp swap when the selected color's image changes.
  useEffect(() => {
    setSharpReady(false);
    if (!sharpMain || sharpMain === thumbMain) {
      setSharpReady(true);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { if (!cancelled) setSharpReady(true); };
    img.onerror = () => { if (!cancelled) setSharpReady(true); };
    img.src = sharpMain;
    return () => { cancelled = true; };
  }, [sharpMain, thumbMain]);

  const responsiveProps = useMemo(
    () => getResponsiveImageProps(sharpReady ? sharpMain : thumbMain, '(max-width: 768px) 48vw, (max-width: 1200px) 30vw, 280px'),
    [sharpMain, thumbMain, sharpReady]
  );

  return (
    <article className="product-card">
      <div className="product-media" onClick={() => onSelect(product, colorChosen ? selectedColor : undefined)}>
        {thumbMain && (
          <img
            {...responsiveProps}
            alt={product.name[lang] || product.name.en}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            className={`product-img-main ${hoverImage ? 'has-hover' : ''}`}
          />
        )}
        {hoverImage && (
          <img
            {...getResponsiveImageProps(hoverImage, '(max-width: 768px) 48vw, (max-width: 1200px) 30vw, 280px')}
            alt=""
            loading="eager"
            decoding="async"
            className="product-img-hover has-hover"
          />
        )}

        {hasSale && <span className="product-badge-sale">{t.sale} {Math.round((1 - (product.discountPrice || 0) / product.price) * 100)}%</span>}

        <button
          type="button"
          className="product-wishlist-btn"
          aria-label={t.wishlist}
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist(product.id);
          }}
        >
          <Heart
            size={16}
            fill={isWishlisted ? '#c4384a' : 'none'}
            color={isWishlisted ? '#c4384a' : 'currentColor'}
          />
        </button>

        <button
          type="button"
          className="product-quick-add"
          disabled={!inStock && !canPreOrder}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAdd(product, colorChosen ? selectedColor : '', '');
          }}
        >
          {inStock ? `+ ${t.addToBag}` : canPreOrder ? `+ ${t.preOrder}` : t.outOfStock}
        </button>
      </div>

      <div className="product-info">
        <h3 className="product-name" onClick={() => onSelect(product, colorChosen ? selectedColor : undefined)}>
          {product.name[lang] || product.name.en}
        </h3>
        {product.ratingCount > 0 && <div className="product-card-rating" aria-label={`${product.averageRating} out of 5 stars, ${product.ratingCount} ratings`}><span>★★★★★</span> ({product.ratingCount})</div>}

        {product.colors.length > 0 && (
          <div className="swatch-row">
            {product.colors.map((c) => (
              <button
                key={c.color}
                type="button"
                title={c.color}
                aria-label={c.color}
                className={`swatch-dot ${selectedColor === c.color ? 'active' : ''}`}
                style={{
                  backgroundColor: getColorHex(c.color),
                }}
                onClick={() => { setSelectedColor(c.color); setColorChosen(true); }}
              />
            ))}
          </div>
        )}
        {product.sizes.length > 0 && <div className="product-sizes">{product.sizes.map((size) => <span key={size}>{size}</span>)}</div>}
        <div className="product-price-row">
          {hasSale ? <><span className="price-sale">{currencySymbol === 'LE' ? 'EGP' : currencySymbol} {product.discountPrice?.toLocaleString()}</span><span className="price-original">{currencySymbol === 'LE' ? 'EGP' : currencySymbol} {product.price.toLocaleString()}</span></> : <span className="price-current">{currencySymbol === 'LE' ? 'EGP' : currencySymbol} {product.price.toLocaleString()}</span>}
        </div>
      </div>
    </article>
  );
});
