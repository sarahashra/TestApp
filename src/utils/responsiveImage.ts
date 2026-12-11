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
  const entry = variantManifest[src];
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
