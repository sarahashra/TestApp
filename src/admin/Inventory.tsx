import { useState } from 'react';
import type { Product } from '../types';
import { exportRows } from './report-tools';
import { lowStockThreshold } from './inventory-constants';
type View = 'inventory' | 'low-stock' | 'out-of-stock';
type Row = { product: Product; variant?: { color: string; size: string }; stock: number };
type Props = { view: View; products: Product[]; threshold?: number; onOpen: (product: Product) => void };

export function Inventory({ view, products, threshold = lowStockThreshold, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const rows = products.flatMap<Row>(product => {
    if (!product.variants.length || product.stock <= 0) return [{ product, stock: product.stock }];
    return product.variants.map(variant => ({ product, variant, stock: variant.stock }));
  }).filter(({ product, variant }) => [product.name.en, product.name.ar, variant?.color, variant?.size]
    .some(value => value?.toLowerCase().includes(query.trim().toLowerCase())));
  const low = rows.filter(row => row.stock > 0 && row.stock <= threshold).sort((a, b) => a.stock - b.stock);
  const out = rows.filter(row => row.stock <= 0);
  const selected = view === 'low-stock' ? low : view === 'out-of-stock' ? out : [...low, ...out];
  const title = view === 'inventory' ? 'Inventory' : view === 'low-stock' ? 'Low stock' : 'Out of stock';
  const columns = ['Image', 'Product', 'Color / Size', 'Stock', 'Update'];
  const variantLabel = (row: Row) => row.variant ? row.variant.color + ' / ' + row.variant.size : 'All colors/sizes';

  function table(label: string, entries: Row[], soldOut = false) {
    return <section className="admin-card">
      <h2>{label}</h2>
      {soldOut && <p>Includes specific colors/sizes that are sold out, even when the product still has stock in other variants.</p>}
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{entries.map(row => {
          const { product, variant } = row;
          const image = product.colors.find(color => color.color === variant?.color)?.imageUrl || product.defaultImage;
          return <tr key={JSON.stringify([product.id, variant?.color, variant?.size])}>
            <td>{image && <a href={image} target="_blank" rel="noopener noreferrer" aria-label={'View image for ' + product.name.en}>
              <img src={image} alt="" width={48} height={56} style={{ objectFit: 'cover' }} loading="lazy" /></a>}</td>
            <td><a href={'/admin/products/' + encodeURIComponent(product.id) + '/edit'} onClick={event => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              onOpen(product);
            }}>{product.name.en || product.name.ar}</a>
              {!!product.variants.length && <div>Edit stock by color and size in the product editor.</div>}</td>
            <td>{variantLabel(row)}</td>
            <td><span className="admin-chip">{row.stock}</span></td>
            <td><details><summary>Actions</summary><button className="admin-btn" type="button" onClick={() => onOpen(product)}>Open product</button></details></td>
          </tr>;
        })}
        {!entries.length && <tr><td colSpan={5}>No matching stock items.</td></tr>}</tbody>
      </table></div>
    </section>;
  }
  return <>
    <h1 className="admin-page-title">{title}</h1>
    <p>{view === 'inventory' ? 'Low stock threshold: 5. Update stock manually.' :
      view === 'low-stock' ? 'Items with stock from 1 up to the low-stock threshold (5).' : 'Products and variants that are sold out.'}</p>
    <p>Open a product to update stock by color and size.</p>
    <div className="admin-card admin-report-controls">
      <label>Search<input className="admin-input" type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button className="admin-btn" disabled={!selected.length} onClick={() => exportRows(view,
        [['Product', 'Color / Size', 'Stock'], ...selected.map(row => [row.product.name.en, variantLabel(row), row.stock])])}>Export</button>
    </div>
    {view !== 'out-of-stock' && table('Low stock (1 – 5)', low)}
    {view !== 'low-stock' && table('Out of stock', out, true)}
  </>;
}
