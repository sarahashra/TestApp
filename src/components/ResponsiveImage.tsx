import { memo, useLayoutEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { getResponsiveImageProps, hasResponsiveVariants } from '../utils/responsiveImage';

type ResizeCallback = (width: number) => void;

let sharedObserver: ResizeObserver | null = null;
const observerCallbacks = new WeakMap<Element, ResizeCallback>();

function getSharedResizeObserver(): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') return null;
  if (!sharedObserver) {
    sharedObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cb = observerCallbacks.get(entry.target);
        if (!cb) continue;
        const inlineSize = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
        const w = Math.round(inlineSize);
        if (w > 0) cb(w);
      }
    });
  }
  return sharedObserver;
}

export interface ResponsiveImageProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'sizes'> {
  src?: string;
  /** Optional alternate image (e.g. mobile crop) selected by this component's rendered width. */
  mobileSrc?: string;
  /** Component width threshold (px) below which `mobileSrc` is used. Defaults to 480. */
  mobileBreakpoint?: number;
  /** Fallback `sizes` if `ResizeObserver` is unavailable. */
  fallbackSizes?: string;
}

/**
 * Renders an `<img>` whose `sizes` (and optional `mobileSrc`) are driven by the
 * component's own rendered width via a single shared `ResizeObserver`, avoiding
 * viewport-based `vw` guesses and double-fetches on initial mount.
 */
export const ResponsiveImage = memo(function ResponsiveImage({
  src,
  mobileSrc,
  mobileBreakpoint = 480,
  fallbackSizes = '100vw',
  ...imgProps
}: ResponsiveImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const needsMeasure =
    Boolean(mobileSrc) || (Boolean(src) && hasResponsiveVariants(src));
  const [width, setWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = imgRef.current;
    if (!el || !needsMeasure) return;

    const updateWidth = (next: number) => {
      setWidth((prev) => {
        if (prev !== null && Math.abs(next - prev) < 4) return prev;
        return next;
      });
    };

    const initialWidth = Math.round(el.getBoundingClientRect().width);
    if (initialWidth > 0) {
      updateWidth(initialWidth);
    }

    const observer = getSharedResizeObserver();
    if (!observer) return;

    observerCallbacks.set(el, updateWidth);
    observer.observe(el);
    return () => {
      observer.unobserve(el);
      observerCallbacks.delete(el);
    };
  }, [needsMeasure]);

  const activeSrc =
    mobileSrc && width !== null && width < mobileBreakpoint ? mobileSrc : src;

  // Defer setting src/srcSet until measured when variants exist so the browser
  // never starts fetching a fallback size before useLayoutEffect runs.
  const canResolveNow = !needsMeasure || width !== null || typeof ResizeObserver === 'undefined';
  const responsiveProps = canResolveNow
    ? getResponsiveImageProps(activeSrc, width !== null ? `${width}px` : fallbackSizes)
    : { src: undefined };

  return <img ref={imgRef} {...imgProps} {...responsiveProps} />;
});
