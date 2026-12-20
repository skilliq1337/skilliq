/**
 * Pure helpers for reordering playlist lessons and keeping `orderIndex` contiguous (0..n-1).
 */
export function reorderList<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    !Array.isArray(items) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function moveItemByDelta<T>(items: T[], index: number, delta: number): T[] {
  const targetIndex = index + delta;
  return reorderList(items, index, targetIndex);
}

export function reindexLessons<T extends { orderIndex: number }>(items: T[]): T[] {
  return items.map((item, idx) =>
    item.orderIndex === idx ? item : { ...item, orderIndex: idx }
  );
}
