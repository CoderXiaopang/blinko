import { makeAutoObservable } from 'mobx';
import { Store } from './standard/base';
import { PromiseCall, PromiseState } from './standard/PromiseState';
import { api } from '@/lib/trpc';

export type NotebookItem = Awaited<ReturnType<typeof api.notebooks.list.query>>[number];

export type NotebookTreeNode = {
  id: number;
  name: string;
  children: NotebookTreeNode[];
  metadata: { icon: string; color: string; noteCount: number; parentId: number | null; sortOrder: number };
};

/** HTML attribute that marks a sidebar notebook row as a drop target for dragged notes. */
export const NOTEBOOK_DROP_ATTR = 'data-notebook-drop-id';

/** Returns the notebook id under a screen point, or null when there is none. */
export function notebookIdAtPoint(x: number, y: number): number | null {
  if (typeof document === 'undefined' || !document.elementsFromPoint) return null;
  for (const el of document.elementsFromPoint(x, y)) {
    const target = (el as HTMLElement).closest?.(`[${NOTEBOOK_DROP_ATTR}]`);
    if (target) {
      const id = Number(target.getAttribute(NOTEBOOK_DROP_ATTR));
      return Number.isFinite(id) ? id : null;
    }
  }
  return null;
}

export class NotebookStore implements Store {
  sid = 'NotebookStore';

  /** Notebook currently hovered while a note card is being dragged. */
  dragHoverId: number | null = null;
  isDraggingNote = false;

  notebookList = new PromiseState({
    function: async () => api.notebooks.list.query(),
  });

  constructor() {
    makeAutoObservable(this);
  }

  get tree(): NotebookTreeNode[] {
    const list = this.notebookList.value ?? [];
    const byParent = new Map<number | null, NotebookItem[]>();
    for (const nb of list) {
      const key = nb.parentId ?? null;
      byParent.set(key, [...(byParent.get(key) ?? []), nb]);
    }
    const build = (parentId: number | null, seen: Set<number>): NotebookTreeNode[] =>
      (byParent.get(parentId) ?? [])
        .filter((nb) => !seen.has(nb.id))
        .map((nb) => {
          const nextSeen = new Set(seen).add(nb.id);
          return {
            id: nb.id,
            name: nb.name,
            children: build(nb.id, nextSeen),
            metadata: { icon: nb.icon, color: nb.color, noteCount: nb.noteCount, parentId: nb.parentId, sortOrder: nb.sortOrder },
          };
        });
    return build(null, new Set());
  }

  get options(): { id: number; label: string }[] {
    const result: { id: number; label: string }[] = [];
    const walk = (nodes: NotebookTreeNode[], prefix: string) => {
      for (const node of nodes) {
        const label = prefix ? `${prefix} / ${node.name}` : node.name;
        result.push({ id: node.id, label });
        walk(node.children, label);
      }
    };
    walk(this.tree, '');
    return result;
  }

  findById(id: number | null | undefined) {
    if (id == null) return undefined;
    return this.notebookList.value?.find((nb) => nb.id === id);
  }

  siblingsOf(id: number) {
    const nb = this.findById(id);
    if (!nb) return [];
    return (this.notebookList.value ?? []).filter((x) => (x.parentId ?? null) === (nb.parentId ?? null));
  }

  async refresh() {
    await this.notebookList.call();
  }

  async create(name: string, parentId: number | null = null) {
    const res = await PromiseCall(api.notebooks.create.mutate({ name, parentId }));
    await this.refresh();
    return res;
  }

  async update(params: { id: number; name?: string; icon?: string; color?: string; parentId?: number | null; sortOrder?: number }) {
    const res = await PromiseCall(api.notebooks.update.mutate(params));
    await this.refresh();
    return res;
  }

  async remove(id: number) {
    const res = await PromiseCall(api.notebooks.delete.mutate({ id }));
    await this.refresh();
    return res;
  }

  /** Swaps the notebook with its previous (-1) or next (+1) sibling. */
  async move(id: number, direction: -1 | 1) {
    const siblings = this.siblingsOf(id).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    const index = siblings.findIndex((x) => x.id === id);
    const other = siblings[index + direction];
    if (index < 0 || !other) return;
    // Re-number the whole sibling group so equal sortOrders cannot make swaps a no-op.
    const reordered = [...siblings];
    [reordered[index], reordered[index + direction]] = [reordered[index + direction]!, reordered[index]!];
    await Promise.all(
      reordered.map((nb, i) => (nb.sortOrder === i ? null : api.notebooks.update.mutate({ id: nb.id, sortOrder: i }))),
    );
    await this.refresh();
  }

  async moveNotes(noteIds: number[], notebookId: number | null) {
    if (noteIds.length === 0) return;
    const res = await PromiseCall(api.notebooks.moveNotes.mutate({ noteIds, notebookId }));
    await this.refresh();
    return res;
  }
}
