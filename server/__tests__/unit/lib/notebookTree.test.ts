import { describe, test, expect } from 'bun:test';
import { collectDescendantIds, depthOf, subtreeHeight, validateParent, MAX_NOTEBOOK_DEPTH } from '../../../lib/notebookTree';

// 1 ─ 2 ─ 3
// └── 4
// 5
const tree = [
  { id: 1, parentId: null },
  { id: 2, parentId: 1 },
  { id: 3, parentId: 2 },
  { id: 4, parentId: 1 },
  { id: 5, parentId: null },
];

function chain(length: number) {
  return Array.from({ length }, (_, i) => ({ id: i + 1, parentId: i === 0 ? null : i }));
}

describe('notebookTree', () => {
  test('collectDescendantIds includes the root and every level below it', () => {
    expect(collectDescendantIds(tree, 1).sort()).toEqual([1, 2, 3, 4]);
    expect(collectDescendantIds(tree, 3)).toEqual([3]);
  });

  test('collectDescendantIds survives cyclic data', () => {
    const cyclic = [{ id: 1, parentId: 2 }, { id: 2, parentId: 1 }];
    expect(collectDescendantIds(cyclic, 1).sort()).toEqual([1, 2]);
  });

  test('depthOf and subtreeHeight', () => {
    expect(depthOf(tree, 1)).toBe(1);
    expect(depthOf(tree, 3)).toBe(3);
    expect(subtreeHeight(tree, 1)).toBe(3);
    expect(subtreeHeight(tree, 5)).toBe(1);
  });

  test('validateParent allows normal moves', () => {
    expect(validateParent(tree, null, null)).toBeNull();
    expect(validateParent(tree, null, 3)).toBeNull();
    expect(validateParent(tree, 5, 3)).toBeNull();
    expect(validateParent(tree, 2, null)).toBeNull();
  });

  test('validateParent rejects moving a notebook into itself or a descendant', () => {
    expect(validateParent(tree, 1, 1)).not.toBeNull();
    expect(validateParent(tree, 1, 3)).not.toBeNull();
  });

  test('validateParent rejects an unknown parent', () => {
    expect(validateParent(tree, null, 999)).toBe('Parent notebook not found');
  });

  test('validateParent enforces the maximum depth', () => {
    const full = chain(MAX_NOTEBOOK_DEPTH);
    expect(validateParent(full, null, MAX_NOTEBOOK_DEPTH)).not.toBeNull();
    expect(validateParent(full, null, MAX_NOTEBOOK_DEPTH - 1)).toBeNull();
    // moving a 3-level subtree under a depth-3 notebook would make 6 levels
    const forest = [...chain(3), { id: 10, parentId: null }, { id: 11, parentId: 10 }, { id: 12, parentId: 11 }];
    expect(validateParent(forest, 10, 3)).not.toBeNull();
    expect(validateParent(forest, 11, 3)).toBeNull();
  });
});
