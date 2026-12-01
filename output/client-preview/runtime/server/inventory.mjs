const validQuantity = value => Number.isInteger(value) && value >= 0 && value <= 1_000_000;

export function applyVariantStock(product, changes) {
  if (!Array.isArray(changes) || !changes.length || changes.length > product.variants.length) {
    throw new Error('Choose valid variants.');
  }
  const variants = [...product.variants];
  const edited = new Set();
  for (const change of changes) {
    if (!change || !validQuantity(change.stock) || !validQuantity(change.previous)) throw new Error('Enter a valid stock quantity.');
    const index = variants.findIndex(row => row.color === change.color && row.size === change.size);
    if (index < 0 || edited.has(index)) throw new Error('Choose valid variants.');
    if (variants[index].stock !== change.previous) {
      throw new Error('Stock was changed elsewhere. Reopen the product before editing.');
    }
    variants[index] = { ...variants[index], stock: change.stock, outOfStock: change.stock === 0 };
    edited.add(index);
  }
  const colors = product.colors.map(color => {
    const entries = variants.filter(variant => variant.color === color.color);
    if (!entries.length) return color;
    const available = entries.some(variant => variant.stock > 0);
    return { ...color, available, outOfStock: !available };
  });
  return { variants, colors, stock: variants.reduce((total, row) => total + row.stock, 0) };
}
