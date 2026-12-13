# Taste

## Workflow & Safety

- Treats the Hermes agent environment on shared hosts as off-limits — never inspect or modify it, even when granting full permissions / yolo mode. Confidence: 0.75
- For major migrations or rewrites, prefers working on a separate branch with 1:1 exact behavior parity to the original, rather than landing a partial or approximate replacement on the main branch. Confidence: 0.8
- On large tasks, prefers the assistant to finish all remaining known work autonomously to a production-ready, verified standard rather than stopping at a partial milestone to ask whether to continue. Confidence: 0.8

## Build & Tooling

- Prefers frontends built on demand from source at build time (bundler-generated artifacts) over committed/shipped prebuilt bundled chunks in `public/`; objects to patching captured bundles instead of editing source. Confidence: 0.9

## Performance & UX

- Dislikes over-optimized on-demand lazy loading that blocks UX — including product/catalog data loading on scroll or in small paginated batches; prefers the first component/view to render fast and other components/chunks and product data to load/preload up front (e.g. all products in one request) in the background rather than waiting for scroll, clicks, or each component on demand; prefers thumbnail-first progressive loading — all items (e.g. product cards) painted together with a small thumbnail first, then full/sharp variants loaded in the background. Confidence: 0.95
