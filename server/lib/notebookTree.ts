/**
 * Pure helpers for the notebook hierarchy. Kept free of Prisma so they can be
 * unit-tested directly and reused by the router.
 */

export const MAX_NOTEBOOK_DEPTH = 5;

export interface NotebookNode {
  id: number;
  parentId: number | null;
}

function childrenIndex(all: NotebookNode[]): Map<number | null, number[]> {
  const index = new Map<number | null, number[]>();
  for (const nb of all) {
    const list = index.get(nb.parentId) ?? [];
    list.push(nb.id);
    index.set(nb.parentId, list);
  }
  return index;
}

/** The notebook itself plus every notebook below it. */
export function collectDescendantIds(all: NotebookNode[], rootId: number): number[] {
  const index = childrenIndex(all);
  const result: number[] = [];
  const seen = new Set<number>();
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue; // guard against corrupt cyclic data
    seen.add(id);
    result.push(id);
    stack.push(...(index.get(id) ?? []));
  }
  return result;
}

/** Depth of a notebook, where a top-level notebook has depth 1. */
export function depthOf(all: NotebookNode[], id: number): number {
  const byId = new Map(all.map((nb) => [nb.id, nb]));
  let depth = 0;
  let current = byId.get(id);
  const seen = new Set<number>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    depth++;
    current = current.parentId == null ? undefined : byId.get(current.parentId);
  }
  return depth;
}

/** Number of levels in the subtree rooted at id (a leaf has height 1). */
export function subtreeHeight(all: NotebookNode[], id: number): number {
  const index = childrenIndex(all);
  const walk = (nodeId: number, seen: Set<number>): number => {
    if (seen.has(nodeId)) return 0;
    seen.add(nodeId);
    const kids = index.get(nodeId) ?? [];
    return 1 + kids.reduce((max, kid) => Math.max(max, walk(kid, seen)), 0);
  };
  return walk(id, new Set());
}

/**
 * Checks whether `id` may be placed under `newParentId`.
 * Returns an error message, or null when the move is allowed.
 */
export function validateParent(all: NotebookNode[], id: number | null, newParentId: number | null): string | null {
  if (newParentId == null) {
    if (id != null && subtreeHeight(all, id) > MAX_NOTEBOOK_DEPTH) {
      return `Notebooks can be nested at most ${MAX_NOTEBOOK_DEPTH} levels`;
    }
    return null;
  }
  if (!all.some((nb) => nb.id === newParentId)) {
    return 'Parent notebook not found';
  }
  if (id != null && collectDescendantIds(all, id).includes(newParentId)) {
    return 'A notebook cannot be moved into itself or its sub-notebooks';
  }
  const height = id == null ? 1 : subtreeHeight(all, id);
  if (depthOf(all, newParentId) + height > MAX_NOTEBOOK_DEPTH) {
    return `Notebooks can be nested at most ${MAX_NOTEBOOK_DEPTH} levels`;
  }
  return null;
}
