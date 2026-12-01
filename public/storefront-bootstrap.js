// Read the current local catalog after edits rather than an older browser cache.
try {
  localStorage.removeItem('nisa.cache.storeHome.v1');
  localStorage.removeItem('nisa.cache.storeSettings.v1');
} catch { /* The storefront also works when browser storage is unavailable. */ }
