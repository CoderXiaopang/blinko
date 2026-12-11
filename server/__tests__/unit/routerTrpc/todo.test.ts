import { describe, test, expect, mock, beforeEach } from 'bun:test';

/** Todo router: ownership checks, status/completedAt handling, reorder and legacy import. */

const todo = {
  findMany: mock((_a: any) => Promise.resolve([] as any[])),
  findFirst: mock((_a: any) => Promise.resolve(null as any)),
  create: mock((a: any) => Promise.resolve({ id: 1, ...a.data })),
  update: mock((a: any) => ({ op: 'update', ...a })),
  deleteMany: mock((_a: any) => Promise.resolve({ count: 0 })),
  createMany: mock((a: any) => Promise.resolve({ count: a.data.length })),
};
const notebook = {
  findFirst: mock((_a: any) => Promise.resolve(null as any)),
  findMany: mock((_a: any) => Promise.resolve([] as any[])),
};
const notes = {
  findFirst: mock((_a: any) => Promise.resolve(null as any)),
  findMany: mock((_a: any) => Promise.resolve([] as any[])),
};
const $transaction = mock((ops: any[]) => Promise.resolve(ops));
mock.module('@server/prisma', () => ({ prisma: { todo, notebook, notes, $transaction } }));
mock.module('@prisma/client', () => ({ Prisma: {} }));

function createProcedureBuilder(): any {
  const builder: any = {};
  const self = () => builder;
  builder.input = self;
  builder.output = self;
  builder.use = self;
  builder.meta = self;
  builder.mutation = (resolver: any) => ({ _resolver: resolver });
  builder.query = (resolver: any) => ({ _resolver: resolver });
  return builder;
}
mock.module('@server/middleware', () => ({
  router: (procedures: any) => procedures,
  authProcedure: createProcedureBuilder(),
  demoAuthMiddleware: {},
}));

const { todoRouter } = await import('../../../routerTrpc/todo');
const call = (name: string, input: any) => (todoRouter as any)[name]._resolver({ input, ctx: { id: '7' } });

const allMocks = [...Object.values(todo), ...Object.values(notebook), ...Object.values(notes), $transaction];

describe('todo router', () => {
  beforeEach(() => {
    for (const fn of allMocks) (fn as any).mockClear();
  });

  test('create rejects a notebook owned by someone else', async () => {
    notebook.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call('create', { title: 'x', status: 'todo', priority: 0, allDay: true, description: '', notebookId: 3 })).rejects.toThrow('Notebook not found');
    expect(todo.create).not.toHaveBeenCalled();
  });

  test('create puts the task on top and stamps completedAt for done tasks', async () => {
    todo.findFirst.mockImplementationOnce(() => Promise.resolve({ sortOrder: -2 }));
    const created = await call('create', { title: 'Ship', status: 'done', priority: 2, allDay: true, description: '' });
    expect(created).toMatchObject({ title: 'Ship', status: 'done', accountId: 7, sortOrder: -3 });
    expect(created.completedAt).toBeInstanceOf(Date);
  });

  test('update on a missing task fails', async () => {
    todo.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call('update', { id: 9, title: 'x' })).rejects.toThrow('Task not found');
  });

  test('update reopening a done task clears completedAt', async () => {
    todo.findFirst.mockImplementationOnce(() => Promise.resolve({ status: 'done', completedAt: new Date() }));
    todo.update.mockImplementationOnce((a: any) => Promise.resolve({ id: a.where.id, ...a.data }) as any);
    const updated = await call('update', { id: 5, status: 'todo' });
    expect(updated).toMatchObject({ id: 5, status: 'todo', completedAt: null });
    expect(todo.update.mock.calls[0][0].where).toEqual({ id: 5, accountId: 7 });
  });

  test('delete is scoped to the caller', async () => {
    todo.deleteMany.mockImplementationOnce(() => Promise.resolve({ count: 1 }));
    expect(await call('delete', { id: 4 })).toBe(true);
    expect(todo.deleteMany).toHaveBeenCalledWith({ where: { id: 4, accountId: 7 } });
  });

  test('reorder skips foreign ids and moves the rest into the column', async () => {
    todo.findMany.mockImplementationOnce(() => Promise.resolve([
      { id: 1, status: 'todo', completedAt: null },
      { id: 3, status: 'doing', completedAt: null },
    ]));
    const res = await call('reorder', { status: 'done', ids: [3, 2, 1] });
    expect(res).toEqual({ count: 2 });
    const ops = $transaction.mock.calls[0][0];
    expect(ops.map((o: any) => [o.where.id, o.data.sortOrder, o.data.status])).toEqual([[3, 0, 'done'], [1, 1, 'done']]);
    expect(ops[0].data.completedAt).toBeInstanceOf(Date);
  });

  test('importFromNotes converts unlinked TODO notes', async () => {
    notes.findMany.mockImplementationOnce(() => Promise.resolve([
      { id: 11, content: '- [ ] Buy milk #home', metadata: { expireAt: '2026-12-12T09:00:00Z' }, isArchived: false, notebookId: null, createdAt: new Date() },
      { id: 12, content: 'Old thing', metadata: null, isArchived: true, notebookId: 2, createdAt: new Date() },
    ]));
    expect(await call('importFromNotes', undefined)).toEqual({ count: 2 });
    const rows = todo.createMany.mock.calls[0][0].data;
    expect(rows[0]).toMatchObject({ title: 'Buy milk', status: 'todo', noteId: 11, accountId: 7 });
    expect(rows[0].dueAt.toISOString()).toBe('2026-12-12T09:00:00.000Z');
    expect(rows[1]).toMatchObject({ title: 'Old thing', status: 'done', noteId: 12, notebookId: 2 });
    expect(notes.findMany.mock.calls[0][0].where).toMatchObject({ accountId: 7, isRecycle: false, todos: { none: {} } });
  });
});
