import { describe, expect, it } from 'vitest';
import { moveItemByDelta, reindexLessons, reorderList } from '../src/shared/syllabusOrder.ts';

describe('syllabusOrder helpers', () => {
  it('moves lesson 1 to position 2 and re-indexes sequentially', () => {
    const lessons = [
      { id: 'v4', title: 'Lesson 4', orderIndex: 0 },
      { id: 'v1', title: 'Lesson 1', orderIndex: 1 },
      { id: 'v2', title: 'Lesson 2', orderIndex: 2 },
      { id: 'v3', title: 'Lesson 3', orderIndex: 3 },
    ];
    const reordered = reindexLessons(reorderList(lessons, 0, 3));
    expect(reordered.map((l) => l.id)).toEqual(['v1', 'v2', 'v3', 'v4']);
    expect(reordered.map((l) => l.orderIndex)).toEqual([0, 1, 2, 3]);
  });

  it('handles moveItemByDelta up/down and ignores out-of-range moves', () => {
    const items = ['A', 'B', 'C'];
    expect(moveItemByDelta(items, 0, -1)).toBe(items);
    expect(moveItemByDelta(items, 2, 1)).toBe(items);
    expect(moveItemByDelta(items, 0, 1)).toEqual(['B', 'A', 'C']);
    expect(moveItemByDelta(items, 2, -1)).toEqual(['A', 'C', 'B']);
  });
});
