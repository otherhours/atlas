// Derived pages use only the operator's existing views and forms. Never
// shadow a configured slug, or replace a custom landing page.
export function workspacePages(pages) {
  const byId = (id) => pages.find((page) => page.id === id);
  const full = byId('tables') && byId('weight') && byId('morning-planning') && byId('finance');
  const extra = [];
  if (full && !byId('home')) {
    const blocks = [];
    function preview(id, title, page, pick, width) {
      const block = byId(page)?.blocks.find(pick);
      if (block)
        blocks.push({
          ...block,
          id,
          title,
          page,
          section: block.id,
          width,
          type: block.type === 'line' ? 'line' : 'preview',
        });
    }
    preview('weight', 'Weight over time', 'weight', (b) => b.type === 'line', 7);
    preview(
      'accounts',
      'Account balances',
      'finance',
      (b) => b.type === 'table' && b.id === 'accounts',
      5,
    );
    if (byId('work')?.blocks.some((b) => b.type === 'table' && b.view === 'all-work')) {
      preview(
        'tasks',
        'Upcoming tasks',
        'work',
        (b) => b.type === 'table' && b.view === 'all-work',
        7,
      );
    } else {
      preview(
        'tasks',
        'Upcoming tasks',
        'morning-planning',
        (b) => b.type === 'table' && ['today', 'management'].includes(b.id),
        7,
      );
    }
    preview(
      'decisions',
      'Recent decisions',
      'morning-planning',
      (b) => b.type === 'table' && ['recent', 'decisions'].includes(b.id),
      5,
    );
    if (blocks.length) extra.push({ id: 'home', title: 'Home', overview: true, blocks });
  }
  if (!byId('capture')) {
    const forms = new Map();
    for (const page of pages) {
      for (const block of page.blocks) {
        if (block.type !== 'form') continue;
        const key = JSON.stringify([block.source, block.fields]);
        if (!forms.has(key))
          forms.set(key, { ...block, id: page.id + '.' + block.id, page: page.id });
      }
    }
    if (full || forms.size > 1)
      extra.push({
        id: 'capture',
        title: 'Capture',
        layout: 'capture',
        blocks: [...forms.values()],
      });
  }
  return [...extra, ...pages];
}

export function layoutOf(page) {
  if (
    page.id === 'tables' &&
    page.layout !== 'dashboard' &&
    page.blocks.every((block) => block.type === 'table')
  )
    return 'database';
  if (page.id === 'finance' && !page.layout && page.blocks.every((block) => block.type === 'table'))
    return 'database';
  return page.layout || 'dashboard';
}
