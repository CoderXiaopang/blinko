import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@server/prisma';
import { todoSchema } from '@shared/lib/prismaZodType';
import { NoteType } from '@shared/lib/types';
import { collectDescendantIds } from '../lib/notebookTree';
import { MAX_TODO_TITLE, TODO_STATUSES, applyStatusChange, dateRangeWhere, titleFromNoteContent } from '../lib/todoRules';

const statusSchema = z.enum(TODO_STATUSES);
const prioritySchema = z.number().int().min(0).max(3);
const titleSchema = z.string().trim().min(1).max(MAX_TODO_TITLE);
const dateSchema = z.coerce.date().nullable();

const todoWithNotebookSchema = todoSchema.merge(
  z.object({ notebook: z.object({ id: z.number().int(), name: z.string() }).nullable() }),
);

const withNotebook = { notebook: { select: { id: true, name: true } } } as const;

async function assertNotebookOwned(accountId: number, notebookId: number | null | undefined) {
  if (notebookId == null) return;
  const nb = await prisma.notebook.findFirst({ where: { id: notebookId, accountId }, select: { id: true } });
  if (!nb) throw new Error('Notebook not found');
}

async function assertNoteOwned(accountId: number, noteId: number | null | undefined) {
  if (noteId == null) return;
  const note = await prisma.notes.findFirst({ where: { id: noteId, accountId }, select: { id: true } });
  if (!note) throw new Error('Note not found');
}

export const todoRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'POST', path: '/v1/todos/list', summary: 'List tasks', protect: true, tags: ['Todo'] } })
    .input(
      z.object({
        status: z.array(statusSchema).optional(),
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
        notebookId: z.number().int().nullable().optional(),
        includeSubNotebooks: z.boolean().default(true),
        searchText: z.string().max(200).optional(),
        limit: z.number().int().min(1).max(2000).default(1000),
      }).default({}),
    )
    .output(z.array(todoWithNotebookSchema))
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const and: Prisma.todoWhereInput[] = [{ accountId }];
      if (input.status?.length) and.push({ status: { in: input.status } });
      if (input.from && input.to) and.push(dateRangeWhere(input.from, input.to));
      if (input.notebookId != null) {
        const ids = input.includeSubNotebooks
          ? collectDescendantIds(await prisma.notebook.findMany({ where: { accountId }, select: { id: true, parentId: true } }), input.notebookId)
          : [input.notebookId];
        and.push({ notebookId: { in: ids } });
      }
      if (input.searchText?.trim()) {
        const q = input.searchText.trim();
        and.push({ OR: [{ title: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] });
      }
      return prisma.todo.findMany({
        where: { AND: and },
        orderBy: [{ sortOrder: 'asc' }, { dueAt: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }],
        take: input.limit,
        include: withNotebook,
      });
    }),

  create: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/todos/create', summary: 'Create a task', protect: true, tags: ['Todo'] } })
    .input(
      z.object({
        title: titleSchema,
        description: z.string().max(100_000).default(''),
        status: statusSchema.default('todo'),
        priority: prioritySchema.default(0),
        startAt: dateSchema.optional(),
        dueAt: dateSchema.optional(),
        allDay: z.boolean().default(true),
        notebookId: z.number().int().nullable().optional(),
        noteId: z.number().int().nullable().optional(),
      }),
    )
    .output(todoWithNotebookSchema)
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      await assertNotebookOwned(accountId, input.notebookId);
      await assertNoteOwned(accountId, input.noteId);
      // New tasks go to the top of their column.
      const first = await prisma.todo.findFirst({
        where: { accountId, status: input.status },
        orderBy: { sortOrder: 'asc' },
        select: { sortOrder: true },
      });
      const { status, completedAt } = applyStatusChange({ status: 'todo', completedAt: null }, input.status);
      return prisma.todo.create({
        data: { ...input, status, completedAt, accountId, sortOrder: (first?.sortOrder ?? 1) - 1 },
        include: withNotebook,
      });
    }),

  update: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/todos/update', summary: 'Update a task', protect: true, tags: ['Todo'] } })
    .input(
      z.object({
        id: z.number().int(),
        title: titleSchema.optional(),
        description: z.string().max(100_000).optional(),
        status: statusSchema.optional(),
        priority: prioritySchema.optional(),
        startAt: dateSchema.optional(),
        dueAt: dateSchema.optional(),
        allDay: z.boolean().optional(),
        notebookId: z.number().int().nullable().optional(),
        noteId: z.number().int().nullable().optional(),
        sortOrder: z.number().int().optional(),
      }),
    )
    .output(todoWithNotebookSchema)
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const { id, status, ...rest } = input;
      const existing = await prisma.todo.findFirst({ where: { id, accountId }, select: { status: true, completedAt: true } });
      if (!existing) throw new Error('Task not found');
      await assertNotebookOwned(accountId, rest.notebookId);
      await assertNoteOwned(accountId, rest.noteId);
      const data: Prisma.todoUncheckedUpdateInput = { ...rest };
      if (status) Object.assign(data, applyStatusChange(existing, status));
      return prisma.todo.update({ where: { id, accountId }, data, include: withNotebook });
    }),

  delete: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/todos/delete', summary: 'Delete a task', protect: true, tags: ['Todo'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.boolean())
    .mutation(async function ({ input, ctx }) {
      const result = await prisma.todo.deleteMany({ where: { id: input.id, accountId: Number(ctx.id) } });
      if (result.count === 0) throw new Error('Task not found');
      return true;
    }),

  reorder: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/todos/reorder', summary: 'Set the order (and status) of a kanban column', protect: true, tags: ['Todo'] } })
    .input(z.object({ status: statusSchema, ids: z.array(z.number().int()).max(2000) }))
    .output(z.object({ count: z.number().int() }))
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const owned = await prisma.todo.findMany({
        where: { id: { in: input.ids }, accountId },
        select: { id: true, status: true, completedAt: true },
      });
      const byId = new Map(owned.map((t) => [t.id, t]));
      const now = new Date();
      const updates = input.ids
        .filter((id) => byId.has(id))
        .map((id, index) =>
          prisma.todo.update({
            where: { id, accountId },
            data: { sortOrder: index, ...applyStatusChange(byId.get(id)!, input.status, now) },
          }),
        );
      await prisma.$transaction(updates);
      return { count: updates.length };
    }),

  importFromNotes: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/todos/import-from-notes', summary: 'Turn legacy TODO notes into tasks (idempotent)', protect: true, tags: ['Todo'] } })
    .input(z.void())
    .output(z.object({ count: z.number().int() }))
    .mutation(async function ({ ctx }) {
      const accountId = Number(ctx.id);
      const notes = await prisma.notes.findMany({
        where: { accountId, type: NoteType.TODO, isRecycle: false, todos: { none: {} } },
        select: { id: true, content: true, metadata: true, isArchived: true, notebookId: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      });
      const now = new Date();
      const data = notes.map((note, i) => {
        const expireAt = (note.metadata as any)?.expireAt;
        const due = expireAt ? new Date(expireAt) : null;
        return {
          accountId,
          title: titleFromNoteContent(note.content),
          description: note.content,
          status: note.isArchived ? 'done' : 'todo',
          completedAt: note.isArchived ? now : null,
          dueAt: due && !isNaN(due.getTime()) ? due : null,
          allDay: false,
          noteId: note.id,
          notebookId: note.notebookId,
          sortOrder: i,
          createdAt: note.createdAt,
        };
      });
      if (data.length) await prisma.todo.createMany({ data });
      return { count: data.length };
    }),
});
