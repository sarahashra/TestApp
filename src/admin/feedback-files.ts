export type Feedback = {
  id: string;
  productId: string;
  product: { en: string; ar: string };
  customerName: string;
  message: string;
  rating: number;
  image: string;
  approved: boolean;
  displayOrder: number;
  verifiedPurchase: boolean;
  createdAt: string;
  updatedAt: string;
  hasUploadedImage?: boolean;
};

const headers = ['FeedbackId', 'ProductId', 'Product', 'Customer', 'Message', 'Rating', 'Image', 'Approved', 'Order', 'CreatedAt', 'UpdatedAt'];
const formulaStart = /^\s*[=+\-@]/;

export function exportFeedback(rows: Feedback[]) {
  const entries = rows.map(row => [row.id, row.productId, row.product.en, row.customerName, row.message,
    row.rating, row.image, row.approved, row.displayOrder, row.createdAt, row.updatedAt]);
  const csv = [headers, ...entries].map(row => row.map(cell => {
    const text = String(cell);
    const escaped = typeof cell === 'string' && formulaStart.test(text) ? "'" + text : text;
    return '"' + escaped.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'feedback.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importFeedback(file: File) {
  if (file.size > 4 * 1024 * 1024) throw new Error('Choose a spreadsheet up to 4 MB.');
  const { read, utils } = await import('xlsx');
  const contents = /\.csv$/i.test(file.name) ? (await file.text()).replace(/^\uFEFF/, '') : await file.arrayBuffer();
  const workbook = read(contents, { type: typeof contents === 'string' ? 'string' : 'array',
    raw: true, cellDates: true, sheetRows: 502, sheets: 0, dense: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('The spreadsheet is empty.');
  const [headings, ...rows] = utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true, blankrows: false });
  const keys = headings?.map(cell => String(cell).trim().toLowerCase()) ?? [];
  if ((!keys.includes('productid') && !keys.includes('product')) ||
      !['customer', 'message', 'rating'].every(key => keys.includes(key))) throw new Error('Use the column headings in feedback.csv.');
  if (!rows.length || rows.length > 500) throw new Error('Import between 1 and 500 rows.');
  return rows.map((row, index) => {
    const cell = (header: string) => {
      const raw = row[keys.indexOf(header.toLowerCase())] ?? '';
      const value = raw instanceof Date ? raw.toISOString() : String(raw).trim();
      return value.startsWith("'") && formulaStart.test(value.slice(1)) ? value.slice(1) : value;
    };
    const status = cell('Approved').toLowerCase();
    if (!['', 'true', 'false', '1', '0', 'yes', 'no', 'published', 'pending review'].includes(status)) {
      throw new Error('Row ' + (index + 2) + ' — Enter a valid publication status.');
    }
    return {
      id: cell('FeedbackId'), productId: cell('ProductId'), productName: cell('Product'), customerName: cell('Customer'),
      message: cell('Message'), rating: Number(cell('Rating')), image: cell('Image'),
      approved: ['true', '1', 'yes', 'published'].includes(status), displayOrder: Number(cell('Order') || 0),
      createdAt: cell('CreatedAt'), updatedAt: cell('UpdatedAt'),
    };
  });
}
