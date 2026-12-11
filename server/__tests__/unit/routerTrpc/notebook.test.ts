import { describe, test, expect, mock, beforeEach } from 'bun:test';

/**
 * Notebook router: ownership checks, empty-only delete and note moving.
 * Prisma and the tRPC middleware are mocked, following attachment.deleteMany.test.ts.
 */

const notebook = {
  findMany: mock((_args: any) => Promise.resolve([] as any[])),
  findFirst: mock((_args: any) => Promise.resolve(null as any)),
  create: mock((args: any) => Promise.resolve({ id: 99, ...args.data })),
  update: mock((args: any) => Promise.resolve({ id: args.where.id, ...args.data })),
  delete: mock((_args: any) => Promise.resolve({})),
};
const executeRaw = mock((..._args: any[]) => Promise.resolve(0));
const notes = {};
mock.module('@server/prisma', () => ({ prisma: { notebook, notes, $executeRaw: executeRaw } }));

/** Values interpolated into the last $executeRaw tagged template. */
const lastRawValues = () => executeRaw.mock.calls.at(-1)!.slice(1);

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

const { notebookRouter } = await import('../../../routerTrpc/notebook');
const call = (name: string, input: any, ctx: any = { id: '7' }) =>
  (notebookRouter as any)[name]._resolver({ input, ctx });

describe('notebook router', () => {
  beforeEach(() => {
    for (const fn of [...Object.values(notebook), executeRaw]) (fn as any).mockReset();
    notebook.findMany.mockImplementation(() => Promise.resolve([]));
    notebook.findFirst.mockImplementation(() => Promise.resolve(null));
    notebook.create.mockImplementation((args: any) => Promise.resolve({ id: 99, ...args.data }));
    notebook.update.mockImplementation((args: any) => Promise.resolve({ id: args.where.id, ...args.data }));
    executeRaw.mockImplementation(() => Promise.resolve(0));
  });

  test('create appends after the last sibling and stamps the account', async () => {
    notebook.findFirst.mockImplementationOnce(() => Promise.resolve({ sortOrder: 4 }));
    const created = await call('create', { name: 'Work', parentId: null, icon: '', color: '' });
    expect(created).toMatchObject({ name: 'Work', accountId: 7, sortOrder: 5 });
  });

  test('create rejects a parent owned by someone else', async () => {
    notebook.findMany.mockImplementationOnce(() => Promise.resolve([{ id: 1, parentId: null }]));
    await expect(call('create', { name: 'x', parentId: 2, icon: '', color: '' })).rejects.toThrow('Parent notebook not found');
    expect(notebook.create).not.toHaveBeenCalled();
  });

  test('update refuses to move a notebook under its own child', async () => {
    notebook.findMany.mockImplementationOnce(() => Promise.resolve([{ id: 1, parentId: null }, { id: 2, parentId: 1 }]));
    await expect(call('update', { id: 1, parentId: 2 })).rejects.toThrow();
    expect(notebook.update).not.toHaveBeenCalled();
  });

  test('delete only removes empty notebooks', async () => {
    notebook.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 1, _count: { children: 0, notes: 3 } }));
    await expect(call('delete', { id: 1 })).rejects.toThrow('Move or delete its notes first');

    notebook.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 1, _count: { children: 1, notes: 0 } }));
    await expect(call('delete', { id: 1 })).rejects.toThrow('sub-notebooks');

    notebook.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 1, _count: { children: 0, notes: 0 } }));
    expect(await call('delete', { id: 1 })).toBe(true);
    expect(notebook.delete).toHaveBeenCalledWith({ where: { id: 1, accountId: 7 } });
  });

  test('moveNotes only touches the caller\'s notes and checks the target', async () => {
    await expect(call('moveNotes', { noteIds: [1], notebookId: 5 })).rejects.toThrow('Notebook not found');
    expect(executeRaw).not.toHaveBeenCalled();

    notebook.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 5 }));
    executeRaw.mockImplementationOnce(() => Promise.resolve(2));
    expect(await call('moveNotes', { noteIds: [1, 2], notebookId: 5 })).toEqual({ count: 2 });
    // notebookId, note ids, owner account
    expect(lastRawValues()).toEqual([5, [1, 2], 7]);
  });

  test('moveNotes to null removes notes from any notebook', async () => {
    await call('moveNotes', { noteIds: [3], notebookId: null });
    expect(lastRawValues()).toEqual([null, [3], 7]);
  });
});
