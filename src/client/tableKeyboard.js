// Keep the native table and its existing tab stops. Arrow keys opt into cell
// navigation from the scroll region, leaving header and action controls alone.
export function navigateTable(event) {
  const { currentTarget: region, target, key } = event;
  if (event.altKey || event.shiftKey || event.metaKey) return;
  const boundary = key === 'Home' || key === 'End';
  if (event.ctrlKey && !boundary) return;
  const cell = target.matches('td[data-field]') ? target : null;
  if (!cell && target !== region) return;
  if (key === 'Escape' && cell) {
    event.preventDefault();
    event.stopPropagation();
    region.focus();
    return;
  }
  if (key === 'Enter' && cell) {
    event.preventDefault();
    cell.parentElement.querySelector('.record-open')?.click();
    return;
  }
  if (!boundary && !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(key)) return;
  const rows = region.querySelector('tbody')?.rows;
  if (!rows?.length) return;
  let y = cell?.parentElement.sectionRowIndex ?? 0;
  let x = cell?.cellIndex ?? 0;
  if (cell) {
    if (key === 'ArrowDown') y++;
    if (key === 'ArrowUp') y--;
    if (key === 'ArrowLeft') x--;
    if (key === 'ArrowRight') x++;
  }
  if (boundary && (event.ctrlKey || !cell)) y = key === 'Home' ? 0 : rows.length - 1;
  const row = rows[Math.max(0, Math.min(y, rows.length - 1))];
  const cells = row.querySelectorAll('td[data-field]');
  if (!cells.length) return;
  if (boundary) x = key === 'Home' ? 0 : cells.length - 1;
  event.preventDefault();
  cells[Math.max(0, Math.min(x, cells.length - 1))].focus();
}
