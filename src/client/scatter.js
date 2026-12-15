// Scale after dividing by a common magnitude to avoid overflowing on extreme values.
export function scatterData(rows, xField, yField) {
  const points = rows.filter(row => Number.isFinite(row[xField]) && Number.isFinite(row[yField]));
  if (!points.length) return { points: [], omitted: rows.length };
  function axis(field) {
    let min = Infinity, max = -Infinity;
    for (const row of points) {
      min = Math.min(min, row[field]);
      max = Math.max(max, row[field]);
    }
    const magnitude = Math.max(Math.abs(min), Math.abs(max)) || 1;
    const low = min / magnitude, high = max / magnitude;
    return { min, max, position: value => min === max ? 0.5 :
      (value / magnitude - low) / (high - low) };
  }
  const x = axis(xField), y = axis(yField);
  return {
    points: points.map(row => ({ row, x: x.position(row[xField]), y: y.position(row[yField]) })),
    x, y, omitted: rows.length - points.length,
  };
}
