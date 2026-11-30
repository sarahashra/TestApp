export function exportRows(name: string, rows: (string | number)[][]) {
  const csv = rows.map(row => row.map(value => {
    const text = String(value);
    return '"' + (/^[=+@\-\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const cairoDate = (value: string | number | Date) =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
