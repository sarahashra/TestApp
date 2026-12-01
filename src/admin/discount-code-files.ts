export type DiscountCode = {
  code: string;
  type: 'FIXED' | 'PERCENT';
  value: number;
  minOrderAmount: number | null;
  validFrom: string;
  validUntil: string;
  usageLimit: number | null;
  usedCount: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

const columns = ['Code', 'Type', 'Value', 'MinOrderAmount', 'ValidFrom', 'ValidUntil', 'UsageLimit', 'UsedCount',
  'Enabled', 'CreatedAt', 'UpdatedAt'] as const;
const formula = /^\s*[=+\-@]/;

export function exportDiscountCodes(rows: DiscountCode[]) {
  const records = rows.map(row => [
    row.code, row.type, row.value, row.minOrderAmount, row.validFrom, row.validUntil, row.usageLimit,
    row.usedCount, row.enabled, row.createdAt, row.updatedAt,
  ]);
  const csv = [columns, ...records].map(row => row.map(cell => {
    const text = String(cell ?? '');
    const safeText = typeof cell === 'string' && formula.test(text) ? "'" + text : text;
    return '"' + safeText.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'discount-codes.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importDiscountCodes(file: File) {
  if (file.size > 4 * 1024 * 1024) throw new Error('Choose a spreadsheet up to 4 MB.');
  const { read, utils } = await import('xlsx');
  const contents = /\.csv$/i.test(file.name) ? (await file.text()).replace(/^\uFEFF/, '') : await file.arrayBuffer();
  const workbook = read(contents, { type: typeof contents === 'string' ? 'string' : 'array',
    raw: true, cellDates: true, sheetRows: 502, sheets: 0, dense: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('The spreadsheet is empty.');
  const [headings, ...rows] = utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true, blankrows: false });
  const keys = headings?.map(cell => String(cell).trim().toLowerCase()) ?? [];
  if (!['code', 'type', 'value'].every(key => keys.includes(key))) throw new Error('Use the column headings in discount-codes.csv.');
  if (rows.length < 1 || rows.length > 500) throw new Error('Import between 1 and 500 codes.');
  return rows.map((row, index) => {
    const cell = (key: typeof columns[number]) => {
      const raw = row[keys.indexOf(key.toLowerCase())] ?? '';
      const value = raw instanceof Date ? raw.toISOString() : String(raw).trim();
      return value.startsWith("'") && formula.test(value.slice(1)) ? value.slice(1) : value;
    };
    const number = (key: typeof columns[number]) => {
      const value = cell(key);
      if (!value) return null;
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) throw new Error('Row ' + (index + 2) + ' — Enter a valid number in ' + key + '.');
      return parsed;
    };
    const enabled = cell('Enabled').toLowerCase() || 'true';
    if (!['true', 'false', '1', '0', 'yes', 'no', 'active', 'inactive', 'enabled', 'disabled'].includes(enabled)) {
      throw new Error('Row ' + (index + 2) + ' — Enter a valid status.');
    }
    return {
      code: cell('Code'), type: cell('Type').toUpperCase(), value: number('Value'),
      minOrderAmount: number('MinOrderAmount'), validFrom: cell('ValidFrom'), validUntil: cell('ValidUntil'),
      usageLimit: number('UsageLimit'), usedCount: number('UsedCount'), enabled: ['true', '1', 'yes', 'active', 'enabled'].includes(enabled),
      createdAt: cell('CreatedAt'), updatedAt: cell('UpdatedAt'),
    };
  });
}
