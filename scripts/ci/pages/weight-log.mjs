// Opt-in upgrade for the protected Otherhours release. The regular packer,
// local builds and other read-only workspaces retain their declared permissions.
export function enableWeightLog(config, snapshot) {
  const source = config.sources.find(s => s.id === 'weights');
  const page = config.pages.find(p => p.id === 'weight');
  const view = config.views.find(v => v.id === 'weights' && v.source === source?.id);
  const trend = page?.blocks.find(b => b.type === 'line' && b.view === view?.id);
  if (source?.schema !== 'public' || source.relation !== 'Weight' ||
      source.fields.Date !== 'text' || source.fields.Weight !== 'number' ||
      Object.keys(source.fields).length !== 2 || source.identity.join() !== 'Date' ||
      source.permissions.join() !== 'read' || source.writable.length ||
      !view || trend?.x !== 'Date' || trend.y !== 'Weight' ||
      trend.dateFormat !== 'iso-or-english-month' || (trend.unit && trend.unit !== 'lb') ||
      page.blocks.some(b => b.type === 'form') ||
      !page.blocks.some(b => b.type === 'table' && b.view === view.id)) {
    throw new Error('Expected the legacy read-only Weight configuration.');
  }
  source.fields.Date = 'date';
  source.permissions.push('create');
  source.writable = ['Date', 'Weight'];
  delete trend.dateFormat;
  trend.unit = 'lb';
  page.blocks.unshift({
    id: 'entry', type: 'form', title: 'Log weight (lb)', source: source.id,
    action: 'create', fields: ['Date', 'Weight'],
  });
  const table = snapshot?.tables.find(t => t.name === source.relation);
  if (table) table.types = table.columns.map(name => name === 'Date' ? 'date' : 'numeric');
}
