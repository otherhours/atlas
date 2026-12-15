function cell(value) {
  let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  // Quoting alone does not prevent spreadsheets from evaluating text as formulas.
  if (typeof value === 'string' && /^\s*[=+@\-＝＋＠－]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function viewCsv(columns, matches) {
  const lines = [columns.map(cell).join(',')];
  for (const { row } of matches)
    lines.push(columns.map((key) => cell(row[key])).join(','));
  return lines.join('\r\n') + '\r\n';
}

export function downloadView(id, columns, matches) {
  const blob = new Blob(['\uFEFF', viewCsv(columns, matches)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = id + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
