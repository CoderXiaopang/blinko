import { describe, test, expect } from 'bun:test';
import { applyStatusChange, dateRangeWhere, titleFromNoteContent } from '../../../lib/todoRules';

describe('todoRules', () => {
  const now = new Date('2026-12-11T10:00:00Z');
  const earlier = new Date('2026-12-01T10:00:00Z');

  test('becoming done stamps completedAt', () => {
    expect(applyStatusChange({ status: 'todo', completedAt: null }, 'done', now)).toEqual({ status: 'done', completedAt: now });
  });

  test('staying done keeps the original completion time', () => {
    expect(applyStatusChange({ status: 'done', completedAt: earlier }, 'done', now).completedAt).toBe(earlier);
  });

  test('leaving done clears completedAt', () => {
    expect(applyStatusChange({ status: 'done', completedAt: earlier }, 'doing', now)).toEqual({ status: 'doing', completedAt: null });
  });

  test('dateRangeWhere covers due, start and spanning tasks', () => {
    const from = new Date('2026-12-01');
    const to = new Date('2026-12-31');
    expect(dateRangeWhere(from, to).OR).toEqual([
      { dueAt: { gte: from, lte: to } },
      { startAt: { gte: from, lte: to } },
      { startAt: { lte: to }, dueAt: { gte: from } },
    ]);
  });

  test('titleFromNoteContent strips markdown, tags and blank lines', () => {
    expect(titleFromNoteContent('\n\n- [ ] **Write** weekly report #work/report\nmore')).toBe('Write weekly report');
    expect(titleFromNoteContent('# 周会 准备')).toBe('周会 准备');
    expect(titleFromNoteContent('#only-tag')).toBe('Untitled');
    expect(titleFromNoteContent('x'.repeat(600))).toHaveLength(500);
  });
});
