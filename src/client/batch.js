// Sequential single-record requests preserve each revision check. Stop on the
// first failure so an expired session or uncertain write never cascades.
export async function runBatch(items, write, signal, progress) {
  const outcomes = items.map(() => ({ status: 'Not attempted' }));
  for (const [index, item] of items.entries()) {
    if (signal.aborted) break;
    try {
      await write(item);
      outcomes[index] = { status: 'Saved' };
    } catch (error) {
      const status = [404, 409, 412].includes(error.status) ? 'Conflict'
        : !error.status || error.status >= 500 || error.status === 408 ? 'Unconfirmed' : 'Failed';
      outcomes[index] = { status, message: error.message };
      break;
    }
    progress(index + 1);
  }
  return outcomes;
}
