// Wait for the loaded representation. An empty shell or a loading notice is
// insufficient evidence that a configured block accepted the synthetic rows.
export function blockTarget(block) {
  switch (block.type) {
    case 'table':
      if (['gallery', 'board'].includes(block.display?.layout)) return '.record-card';
      if (block.display) return '.date-list .record-open';
      return 'tbody td';
    case 'form': return 'form';
    case 'line':
    case 'area': return 'svg[role=img]';
    case 'breakdown':
    case 'bar':
    case 'donut': return '.breakdown-row';
    case 'metric': return '.metric-value';
    case 'markdown': return '.rich-text';
    case 'activity': return 'time';
    case 'scatter': return '.scatter-point';
    default: throw new Error('Unknown block type ' + block.type);
  }
}
