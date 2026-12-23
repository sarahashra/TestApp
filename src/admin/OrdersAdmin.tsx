import { useState } from 'react';
import type { OrderRecord } from './AdminApp';
import { cairoDate } from './report-tools';
import { exportOrders } from './order-export';

const statuses = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'refunded'];
const channels = ['Website', 'Instagram', 'Facebook', 'WhatsApp', 'TikTok', 'Other'];
const initialFilters = { search: '', status: '', payment: '', channel: '', preOrderOnly: false };
const label = (status: string) => status.charAt(0).toUpperCase() + status.slice(1);
const amount = (value: number | null | undefined) => typeof value === 'number' ? value.toFixed(2) + ' EGP' : '—';
const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Africa/Cairo',
});
const date = (value: string) => shortDate.format(new Date(value)).replace(/\b(am|pm)\b/gi, period => period.toUpperCase());
const days = (value: string) => {
  const delta = Math.floor((Date.parse(cairoDate(Date.now())) - Date.parse(cairoDate(value))) / 86400000);
  return delta > 0 ? delta + 'd' : 'Today';
};
const variant = (item: OrderRecord['items'][number]) => [item.color, item.size].filter(Boolean).join(' / ');
const payment = (order: OrderRecord) => order.payment_method || 'COD';
const channel = (order: OrderRecord) => order.channel || 'Website';
const path = '/api/admin/orders';
const pageSize = 20;
type Props = {
  orders: OrderRecord[];
  preset?: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<{ success: boolean; data?: { changed?: number }; message?: string }>;
  onUpdated: () => Promise<void>;
};

export function OrdersAdmin({ orders, preset, apiFetch, onUpdated }: Props) {
  const [filters, setFilters] = useState({ ...initialFilters, status: preset ?? '' });
  const [applied, setApplied] = useState(filters);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState('confirmed');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<{ title: string; url: string; method: string; body: object }>();
  const [line, setLine] = useState<{ order: OrderRecord; index: number }>();
  const detailId = window.location.pathname.match(/^\/admin\/orders\/([\w-]{16,})$/)?.[1];
  const detail = orders.find(order => order.id === detailId);
  const importMode = ['127.0.0.1', 'localhost'].includes(window.location.hostname) &&
    new URLSearchParams(window.location.search).has('localImport');
  const rows = orders.filter(order => {
    const query = applied.search.trim().toLowerCase();
    return (!applied.status || order.status === applied.status) &&
      (!applied.payment || payment(order).toLowerCase() === applied.payment.toLowerCase()) &&
      (!applied.channel || applied.channel === channel(order)) &&
      (!applied.preOrderOnly || order.items.some(item => item.isPreOrder)) &&
      [order.order_number, order.customer_name, order.customer_phone, order.customer_email].some(value => value?.toLowerCase().includes(query));
  });
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages);
  const offset = (current - 1) * pageSize;
  const visible = rows.slice(offset, offset + pageSize);
  const allSelected = visible.length > 0 && visible.every(order => selected.includes(order.id));
  const orderPath = (order: OrderRecord) => path + '/' + encodeURIComponent(order.id);
  const detailPath = (order: OrderRecord) => '/admin/orders/' + encodeURIComponent(order.id);

  async function mutate(url: string, method: string, body: object) {
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch(url, { method, body: JSON.stringify(body) });
      if (!result.success) throw new Error(result.message || 'Could not update orders.');
      await onUpdated();
      setNotice(result.data?.changed !== undefined ? 'Updated ' + result.data.changed + ' orders.' : 'Order updated.');
      setSelected([]);
      setConfirm(undefined);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update orders.');
      return false;
    } finally { setBusy(false); }
  }

  const update = (order: OrderRecord, body: object) => mutate(orderPath(order), 'PATCH', body);
  const bulk = (body: object) => mutate(path + '/bulk', 'POST', body);
  const askBulk = (title: string, body: object) => setConfirm({ title, url: path + '/bulk', method: 'POST', body });
  const statusOptions = (includeRefunded: boolean) => statuses.filter(value => includeRefunded || value !== 'refunded')
    .map(value => <option key={value} value={value}>{label(value)}</option>);
  const confirmation = confirm && <div className="admin-card admin-report-controls" role="group" aria-label="Confirm order action">
    <strong>{confirm.title}</strong>
    <button className="admin-btn" disabled={busy} onClick={() => void mutate(confirm.url, confirm.method, confirm.body)}>Confirm</button>
    <button className="admin-btn" disabled={busy} onClick={() => setConfirm(undefined)}>Cancel</button>
  </div>;
  const hiddenForm = line && <form className="admin-card admin-report-controls" onSubmit={async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (await update(line.order, { line: line.index, hiddenQuantity: Number(data.get('quantity')) })) setLine(undefined);
  }}>
    <strong>{line.order.items[line.index].name}</strong>
    <label>Hidden quantity<input name="quantity" className="admin-input" type="number" required min={0} max={10000}
      defaultValue={line.order.items[line.index].hiddenQuantity ?? 0} /></label>
    <button className="admin-btn" disabled={busy}>Save</button>
    <button className="admin-btn" type="button" disabled={busy} onClick={() => setLine(undefined)}>Cancel</button>
  </form>;

  if (detailId) return <div className="admin-orders-detail">
    <div><a className="admin-btn admin-btn-outline" href="/admin/orders">← Back to orders</a></div>
    {notice && <p role="status">{notice}</p>}{confirmation}{hiddenForm}
    {detail && <>
      <div className="admin-orders-detail-grid">
        <section className="admin-card">
          <h2>Order {detail.order_number}</h2>
          <p>Customer: {detail.customer_name || '—'}</p><p>Customer email: {detail.customer_email || '—'}</p>
          <p>Customer phone: {detail.customer_phone || '—'}</p><p>Channel: {channel(detail)}</p>
          <p>Date: {date(detail.created_at)}</p><p>Days since order: {days(detail.created_at)}</p>
          <p>Address: {[detail.address, detail.city].filter(Boolean).join(', ') || '—'}</p><p>Delivery fee: {amount(detail.shipping_fee)}</p>
          <p>Status: <span className={'admin-pill ' + detail.status}>{label(detail.status)}</span></p>
          {!['cancelled', 'refunded', 'delivered'].includes(detail.status) && <button className="admin-btn admin-btn-danger" disabled={busy}
            onClick={() => setConfirm({ title: 'Cancel this order?', url: orderPath(detail), method: 'PATCH', body: { status: 'cancelled' } })}>Cancel order</button>}
        </section>
        <section className="admin-card"><h2>Payment</h2><p>Method: {payment(detail)}</p>
          <p>Status: <span className={'admin-pill ' + (detail.payment_status === 'PAID' ? 'delivered' : 'pending')}>{detail.payment_status || 'UNPAID'}</span></p>
          {detail.payment_status !== 'PAID' && !['cancelled', 'refunded'].includes(detail.status) &&
            <button className="admin-btn" disabled={busy} onClick={() => void update(detail, { paid: true })}>Mark as paid</button>}
        </section>
      </div>
      <form className="admin-card admin-report-controls" style={{ marginBottom: 0 }} onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        void update(detail, { discount: Number(values.get('discount')), note: values.get('note') });
      }}>
        <h2>Manual discount</h2>
        <label>Discount amount<input className="admin-input" name="discount" required type="number" min={0} step="0.01" defaultValue={detail.manual_discount ?? 0} /></label>
        <label>Note to customer (optional)<input className="admin-input" name="note" maxLength={500} defaultValue={detail.manual_discount_note ?? ''} /></label>
        <button className="admin-btn" disabled={busy || detail.payment_status === 'PAID' || ['cancelled', 'refunded'].includes(detail.status)}>Apply discount</button>
      </form>
      <section className="admin-card"><h2>Items</h2><div className="admin-table-wrap"><table className="admin-table">
        <thead><tr>{['Product', 'Color / size', 'Qty', 'Price', 'Subtotal'].map(value => <th key={value}>{value}</th>)}</tr></thead>
        <tbody>{detail.items.map((item, index) => <tr key={index}>
          <td>{item.name}{item.isPreOrder && <span className="admin-pill pending" style={{ marginInlineStart: 6 }}>Pre-order</span>}</td><td>{variant(item) || '—'}</td>
          <td>{item.quantity} {Boolean(item.hiddenQuantity) && <span>({item.hiddenQuantity} hidden)</span>}{' '}
            <button type="button" className="admin-btn admin-btn-outline" disabled={busy} onClick={() => setLine({ order: detail, index })}>Add quantity (hidden)</button></td>
          <td>{amount(item.unitPrice)}</td><td>{amount(item.lineTotal ?? (item.unitPrice == null ? null : item.quantity * item.unitPrice))}</td>
        </tr>)}</tbody>
      </table></div>
        <p>Total order price: {amount(detail.subtotal)}</p><p>Delivery fees: {amount(detail.shipping_fee)}</p>
        {Boolean(detail.discount_amount) && <p>Discount {detail.discount_code || ''}: {amount(detail.discount_amount)}</p>}
        <p><strong>Total: {amount(detail.total)}</strong></p>
      </section>
    </>}
    {!detail && <p>{orders.length ? 'Order not found.' : 'Loading order…'}</p>}
  </div>;

  function download() {
    exportOrders([['OrderId', 'Date', 'UpdatedAt', 'CustomerName', 'CustomerEmail', 'Status', 'PaymentMethod', 'PaymentStatus',
      'Channel', 'DeliveryFee', 'DiscountCode', 'DiscountAmount', 'Total', 'LineItems'],
    ...rows.map(order => [order.id, order.created_at, order.updated_at ?? '', order.customer_name, order.customer_email,
      order.status.toUpperCase(), payment(order), order.payment_status || 'UNPAID', channel(order), order.shipping_fee, order.discount_code ?? '',
      (order.discount_amount ?? 0) + (order.manual_discount ?? 0), order.total, order.items.map(item => item.name + ' ×' + item.quantity).join('; ')])]);
  }

  return <>
    <div className="admin-orders-header">
      <p>Track fulfillment and payment status.</p>
      <button type="button" className="admin-btn admin-btn-outline" disabled={busy} onClick={() => askBulk('Mark delivered orders as paid?', { action: 'mark-delivered-paid' })}>Mark delivered as paid</button>
    </div>
    {notice && <p role="status">{notice}</p>}{confirmation}{hiddenForm}
    {importMode && <form className="admin-card admin-report-controls" data-reference-orders={orders.filter(order => order.reference_imported && !order.reference_detail_imported).map(order => order.id).join(' ')}
      onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        try {
          const records = JSON.parse(String(new FormData(form).get('records')));
          if (await mutate(path + '/import-details', 'POST', { records })) form.reset();
        } catch { setNotice('Invalid order details.'); }
      }}>
      <label>Reference order details<textarea name="records" className="admin-input" required /></label>
      <button className="admin-btn" disabled={busy}>Import reference details</button>
    </form>}
    <form className="admin-card admin-report-controls" onSubmit={event => {
      event.preventDefault(); setApplied(filters); setPage(1); setSelected([]);
    }}>
      <input className="admin-input" style={{ width: 'auto', minWidth: 200 }} type="search" aria-label="Search" placeholder="Search" value={filters.search}
        onChange={event => setFilters({ ...filters, search: event.target.value })} />
      <select className="admin-select" style={{ width: 'auto' }} aria-label="Order status" value={filters.status}
        onChange={event => setFilters({ ...filters, status: event.target.value })}>
        <option value="">All statuses</option>{statusOptions(true)}</select>
      <select className="admin-select" style={{ width: 'auto' }} aria-label="Payment method" value={filters.payment}
        onChange={event => setFilters({ ...filters, payment: event.target.value })}>
        <option value="">All payments</option><option>COD</option><option>InstaPay</option></select>
      <select className="admin-select" style={{ width: 'auto' }} aria-label="Order channel" value={filters.channel}
        onChange={event => setFilters({ ...filters, channel: event.target.value })}>
        <option value="">All channels</option>{channels.map(value => <option key={value}>{value}</option>)}</select>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
        <input type="checkbox" checked={filters.preOrderOnly} onChange={event => setFilters({ ...filters, preOrderOnly: event.target.checked })} />
        Pre-orders only
      </label>
      <button className="admin-btn">Apply filters</button>
      <button className="admin-btn admin-btn-outline" type="button" disabled={!rows.length} onClick={download}>Export Excel</button>
    </form>
    {rows.length ? <section className="admin-card">
      <div className="admin-report-controls">
        <span>{selected.length} selected</span>
        <select className="admin-select" style={{ width: 'auto' }} aria-label="New status for selected orders" value={bulkStatus}
          onChange={event => setBulkStatus(event.target.value)}>{statusOptions(false)}</select>
        <button type="button" className="admin-btn" disabled={busy || !selected.length} onClick={() => void bulk({ action: 'status', ids: selected, status: bulkStatus })}>Apply status</button>
        <button type="button" className="admin-btn admin-btn-danger" disabled={busy || !selected.length} onClick={() => askBulk('Delete selected orders?', { action: 'delete', ids: selected })}>Delete selected</button>
        <button type="button" className="admin-btn admin-btn-outline" disabled={!selected.length} onClick={() => setSelected([])}>Clear selection</button>
      </div>
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th><input type="checkbox" aria-label="Select all visible orders" checked={allSelected} onChange={() => {
          const ids = visible.map(order => order.id);
          setSelected(current => allSelected ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])]);
        }} /></th>{['Order', 'Date', 'Days', 'Customer', 'Email', 'Phone', 'Status', 'Payment', 'Total', 'Update', 'Actions']
          .map(value => <th key={value}>{value}</th>)}</tr></thead>
        <tbody>{visible.map(order => <tr key={order.id}>
          <td><input type="checkbox" aria-label={'Select order ' + order.order_number} checked={selected.includes(order.id)} onChange={() => {
            setSelected(current => current.includes(order.id) ? current.filter(id => id !== order.id) : [...current, order.id]);
          }} /></td>
          <td><strong>{order.order_number}</strong>
            {order.items.some(item => item.isPreOrder) && <span className="admin-pill pending" style={{ marginInlineStart: 6 }}>Pre-order</span>}
            {order.status === 'pending' && order.items.map((item, index) => <div className="admin-orders-pending-item" key={index}>
              <span>{item.name}{variant(item) && ' · ' + variant(item)} × {item.quantity}</span>
              <button type="button" className="admin-btn admin-btn-outline" aria-label={'Add hidden quantity for ' + item.name}
                disabled={busy} onClick={() => setLine({ order, index })}>Add quantity (hidden)</button>
            </div>)}</td>
          <td>{date(order.created_at)}</td><td>{days(order.created_at)}</td><td>{order.customer_name || '—'}</td>
          <td>{order.customer_email || '—'}</td><td>{order.customer_phone || '—'}</td>
          <td><span className={'admin-pill ' + order.status}>{label(order.status)}</span></td>
          <td>{payment(order)} / <span className={'admin-pill ' + (order.payment_status === 'PAID' ? 'delivered' : 'pending')}>{order.payment_status || 'UNPAID'}</span></td>
          <td>{amount(order.total)}</td>
          <td>{order.status !== 'refunded' && <select className="admin-select" style={{ width: 'auto', minWidth: 115 }} aria-label={'Update status for ' + order.order_number}
            disabled={busy} value={order.status} onChange={event => void update(order, { status: event.target.value })}>{statusOptions(false)}</select>}</td>
          <td><details className="admin-orders-actions-menu"><summary>Actions</summary><div className="admin-orders-actions-list">
            <a className="admin-btn admin-btn-outline" href={detailPath(order)}>View</a>
            <button type="button" className="admin-btn admin-btn-danger" disabled={busy} onClick={() => askBulk('Delete this order?', { action: 'delete', ids: [order.id] })}>Delete</button>
          </div></details></td>
        </tr>)}</tbody>
      </table></div>
      {pages > 1 && <div className="admin-orders-pagination">
        <button type="button" className="admin-btn admin-btn-outline" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}>‹</button>
        {Array.from({ length: pages }, (_, index) => index + 1).map(value =>
          <button type="button" className="admin-btn admin-btn-outline" key={value} aria-pressed={current === value} onClick={() => setPage(value)}>{value}</button>)}
        <button type="button" className="admin-btn admin-btn-outline" aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)}>›</button>
        <span>Showing {offset + 1}–{Math.min(offset + pageSize, rows.length)} of {rows.length}</span>
      </div>}
    </section> : <section className="admin-card"><h2>No orders found</h2><p>Orders will appear here when customers place them.</p></section>}
  </>;
}
