export async function readPages<T extends { id: string }>(
  fetchPage: (from: number, to: number) => Promise<T[]>, size = 100
): Promise<T[]> {
  const rows = new Map<string,T>();
  for (let offset = 0; ; offset += size) {
    const page = await fetchPage(offset, offset + size - 1);
    const before = rows.size;
    for (const row of page) rows.set(row.id, row);
    if (page.length < size) return [...rows.values()];
    if (rows.size === before) throw new Error('Paginación interrumpida');
  }
}
