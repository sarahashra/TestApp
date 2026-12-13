# Taste

## Workflow & Safety

- Treats the Hermes agent environment on shared hosts as off-limits — never inspect or modify it, even when granting full permissions / yolo mode. Confidence: 0.75

## Build & Tooling

- Prefers frontends built on demand from source at build time (bundler-generated artifacts) over committed/shipped prebuilt bundled chunks in `public/`; objects to patching captured bundles instead of editing source. Confidence: 0.9

## Performance & UX

- Dislikes over-optimized on-demand lazy loading that blocks UX — including product/catalog data loading on scroll or in small paginated batches; prefers the first component/view to render fast and other components/chunks and product data to load/preload up front (e.g. all products in one request) in the background rather than waiting for scroll, clicks, or each component on demand. Confidence: 0.95
