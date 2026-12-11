import { makeAutoObservable, runInAction } from 'mobx';
import dayjs from 'dayjs';
import { Store } from './standard/base';
import { PromiseCall } from './standard/PromiseState';
import { StorageState } from './standard/StorageState';
import { RootStore } from './root';
import { ToastPlugin } from './module/Toast/Toast';
import { api } from '@/lib/trpc';
import i18n from '@/lib/i18n';

export type TodoItem = Awaited<ReturnType<typeof api.todos.list.mutate>>[number];
export type TodoStatus = 'todo' | 'doing' | 'done';
export type TodoView = 'list' | 'board' | 'calendar';

export const TODO_STATUSES: TodoStatus[] = ['todo', 'doing', 'done'];

export const PRIORITY_META: Record<number, { key: string; color: string; icon: string }> = {
  0: { key: 'priority-none', color: 'text-default-400', icon: 'mdi:flag-outline' },
  1: { key: 'priority-low', color: 'text-sky-500', icon: 'mdi:flag' },
  2: { key: 'priority-medium', color: 'text-amber-500', icon: 'mdi:flag' },
  3: { key: 'priority-high', color: 'text-red-500', icon: 'mdi:flag' },
};

export type TodoDraft = {
  title: string;
  description?: string;
  status?: TodoStatus;
  priority?: number;
  startAt?: Date | null;
  dueAt?: Date | null;
  allDay?: boolean;
  notebookId?: number | null;
};

/** Buckets for the list view. */
export function groupForList(items: TodoItem[], now = dayjs()) {
  const today = now.startOf('day');
  const groups = { overdue: [] as TodoItem[], today: [] as TodoItem[], upcoming: [] as TodoItem[], someday: [] as TodoItem[], done: [] as TodoItem[] };
  for (const t of items) {
    if (t.status === 'done') groups.done.push(t);
    else if (!t.dueAt) groups.someday.push(t);
    else if (dayjs(t.dueAt).isBefore(today)) groups.overdue.push(t);
    else if (dayjs(t.dueAt).isSame(today, 'day')) groups.today.push(t);
    else groups.upcoming.push(t);
  }
  const byDue = (a: TodoItem, b: TodoItem) => +new Date(a.dueAt!) - +new Date(b.dueAt!) || b.priority - a.priority;
  groups.overdue.sort(byDue);
  groups.today.sort((a, b) => b.priority - a.priority || a.sortOrder - b.sortOrder);
  groups.upcoming.sort(byDue);
  groups.someday.sort((a, b) => b.priority - a.priority || a.sortOrder - b.sortOrder);
  groups.done.sort((a, b) => +new Date(b.completedAt ?? b.updatedAt) - +new Date(a.completedAt ?? a.updatedAt));
  return groups;
}

export class TodoStore implements Store {
  sid = 'TodoStore';

  items: TodoItem[] = [];
  loading = false;
  view = new StorageState<TodoView>({ key: 'xishi-todo-view', default: 'list' });
  calendarMonth = dayjs().startOf('month').toDate();
  searchText = '';

  constructor() {
    makeAutoObservable(this);
  }

  get filtered(): TodoItem[] {
    const q = this.searchText.trim().toLowerCase();
    if (!q) return this.items;
    return this.items.filter((t) => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q));
  }

  byStatus(status: TodoStatus) {
    return this.filtered.filter((t) => t.status === status).sort((a, b) => a.sortOrder - b.sortOrder || b.id - a.id);
  }

  get openCount() {
    return this.items.filter((t) => t.status !== 'done').length;
  }

  async load() {
    this.loading = true;
    try {
      const items = await api.todos.list.mutate({});
      runInAction(() => (this.items = items));
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      runInAction(() => (this.loading = false));
    }
  }

  private upsertLocal(item: TodoItem) {
    const i = this.items.findIndex((t) => t.id === item.id);
    if (i >= 0) this.items[i] = item;
    else this.items.unshift(item);
  }

  async create(draft: TodoDraft) {
    const title = draft.title.trim();
    if (!title) return;
    try {
      const item = await api.todos.create.mutate({ ...draft, title } as any);
      runInAction(() => this.upsertLocal(item));
      return item;
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    }
  }

  async update(id: number, patch: Partial<TodoDraft> & { sortOrder?: number }) {
    // optimistic for snappy checkboxes and drags
    const prev = this.items.find((t) => t.id === id);
    if (prev) {
      const optimistic: any = { ...prev, ...patch };
      if (patch.status) optimistic.completedAt = patch.status === 'done' ? prev.completedAt ?? new Date() : null;
      this.upsertLocal(optimistic);
    }
    try {
      const item = await api.todos.update.mutate({ id, ...patch } as any);
      runInAction(() => this.upsertLocal(item));
      return item;
    } catch (e: any) {
      if (prev) runInAction(() => this.upsertLocal(prev));
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    }
  }

  toggleDone(item: TodoItem) {
    return this.update(item.id, { status: item.status === 'done' ? 'todo' : 'done' });
  }

  async remove(id: number) {
    const res = await PromiseCall(api.todos.delete.mutate({ id }), { autoAlert: false });
    if (res) runInAction(() => (this.items = this.items.filter((t) => t.id !== id)));
  }

  /** Persist a kanban column after a drag. */
  async reorderColumn(status: TodoStatus, ids: number[]) {
    const snapshot = this.items.map((t) => ({ ...t }));
    ids.forEach((id, index) => {
      const t = this.items.find((x) => x.id === id);
      if (t) {
        if (t.status !== status) t.completedAt = status === 'done' ? (new Date() as any) : null;
        t.status = status;
        t.sortOrder = index;
      }
    });
    try {
      await api.todos.reorder.mutate({ status, ids });
    } catch (e: any) {
      runInAction(() => (this.items = snapshot as any));
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    }
  }

  async importLegacy() {
    const res = await PromiseCall(api.todos.importFromNotes.mutate());
    if (res) {
      RootStore.Get(ToastPlugin).success(i18n.t('imported-n-tasks', { count: res.count }));
      await this.load();
    }
  }

  shiftMonth(delta: number) {
    this.calendarMonth = dayjs(this.calendarMonth).add(delta, 'month').startOf('month').toDate();
  }

  goToday() {
    this.calendarMonth = dayjs().startOf('month').toDate();
  }
}
