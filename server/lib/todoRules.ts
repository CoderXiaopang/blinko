/**
 * Pure rules for tasks ("todos"). Kept free of Prisma so they are unit-testable.
 */

export const TODO_STATUSES = ['todo', 'doing', 'done'] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];

export const MAX_TODO_TITLE = 500;

/** completedAt follows status: set when a task becomes done, cleared when it leaves done. */
export function applyStatusChange(
  prev: { status: string; completedAt: Date | null },
  next: TodoStatus,
  now: Date = new Date(),
): { status: TodoStatus; completedAt: Date | null } {
  if (next === 'done') {
    return { status: next, completedAt: prev.status === 'done' && prev.completedAt ? prev.completedAt : now };
  }
  return { status: next, completedAt: null };
}

/**
 * Prisma `where` fragment for tasks that touch the [from, to] window:
 * due inside it, starting inside it, or spanning across it.
 */
export function dateRangeWhere(from: Date, to: Date) {
  return {
    OR: [
      { dueAt: { gte: from, lte: to } },
      { startAt: { gte: from, lte: to } },
      { startAt: { lte: to }, dueAt: { gte: from } },
    ],
  };
}

/** Builds a task title from a legacy TODO note's markdown. */
export function titleFromNoteContent(content: string): string {
  const lines = (content ?? '').split('\n');
  for (const raw of lines) {
    const line = raw
      .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s*)?|\d+\.\s+)/, '')
      .replace(/(^|\s)#[^\s#]+/g, ' ')
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (line) return line.slice(0, MAX_TODO_TITLE);
  }
  return 'Untitled';
}
