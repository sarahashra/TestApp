import rawVariants from '../data/image-variants.json';

interface ImageVariantEntry {
  w: number;
  h: number;
  variants: [number, string][];
}

const variantManifest = rawVariants as unknown as Record<string, ImageVariantEntry>;

function encodeSrcSetUrl(url: string): string {
  return encodeURI(url).replace(/,/g, '%2C');
}

export interface ResponsiveImageProps {
  src: string;
  srcSet?: string;
  sizes?: string;
}

export function hasResponsiveVariants(src: string | undefined): boolean {
  if (!src) return false;
  const entry = variantManifest[src];
  return Boolean(entry && entry.variants.length > 0);
}

/**
 * Returns responsive srcSet/sizes attributes when pre-generated size variants exist
 * for the given asset path, falling back to plain `src` for newly uploaded or external images.
 */
export function getResponsiveImageProps(
  src: string | undefined,
  sizes: string
): ResponsiveImageProps {
  if (!src) return { src: '' };
  const base = src.split('?')[0];
  const entry = variantManifest[src] || variantManifest[base];
  if (!entry || entry.variants.length === 0) {
    return { src };
  }

  const candidates = [
    ...entry.variants.map(([width, url]) => `${encodeSrcSetUrl(url)} ${width}w`),
    `${encodeSrcSetUrl(src)} ${entry.w}w`,
  ];

  return {
    src,
    srcSet: candidates.join(', '),
    sizes,
  };
}

/**
 * Rewrite an uploads URL to the requested width variant (`?w=`), mirroring
 * server/reference-storefront.mjs responsiveImageUrl. Returns the URL
 * unchanged for external/non-image URLs.
 */
export function withWidth(url: string | undefined, width: number): string {
  if (!url) return '';
  if (!url.startsWith('/uploads/')) return url;
  if (/[?&]w=\d+/.test(url) || /-\d+w\.webp$/i.test(url.split('?')[0])) {
    return url.replace(/([?&])w=\d+/, `$1w=${width}`);
  }
  const pathname = url.split('?')[0];
  if (!/\.(?:webp|jpe?g|png|gif|avif)$/i.test(pathname)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}w=${width}`;
}

/** Small always-available thumbnail (~17 KB) used for first paint. */
export function thumbnailUrl(url: string | undefined): string {
  return withWidth(url, 400);
}

/** Sharp card/detail image; product detail galleries stay at 800 per parity. */
export function sharpUrl(url: string | undefined): string {
  return withWidth(url, 800);
}

const preloaded = new Set<string>();

/** Warm the browser cache for a URL (deduped). Fire-and-forget, never blocks. */
export function preloadImage(url: string | undefined): void {
  if (!url || typeof window === 'undefined') return;
  if (preloaded.has(url)) return;
  preloaded.add(url);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  } catch {
    // preload is best-effort
  }
}

export function preloadImages(urls: Array<string | undefined>): void {
  for (const url of urls) preloadImage(url);
}

/** Test helper. */
export function __resetPreloadCache(): void {
  preloaded.clear();
}
