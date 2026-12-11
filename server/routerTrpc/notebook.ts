import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { notebookSchema } from '@shared/lib/prismaZodType';
import { validateParent } from '../lib/notebookTree';

const notebookWithCountSchema = notebookSchema.merge(z.object({ noteCount: z.number().int() }));

const nameSchema = z.string().trim().min(1).max(255);

async function loadUserNotebooks(accountId: number) {
  return prisma.notebook.findMany({
    where: { accountId },
    select: { id: true, parentId: true },
  });
}

export const notebookRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/notebooks/list', summary: 'List notebooks (flat, with parentId)', protect: true, tags: ['Notebook'] } })
    .input(z.void())
    .output(z.array(notebookWithCountSchema))
    .query(async function ({ ctx }) {
      const notebooks = await prisma.notebook.findMany({
        where: { accountId: Number(ctx.id) },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        include: { _count: { select: { notes: { where: { isRecycle: false } } } } },
      });
      return notebooks.map(({ _count, ...nb }) => ({ ...nb, noteCount: _count.notes }));
    }),

  create: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/create', summary: 'Create notebook', protect: true, tags: ['Notebook'] } })
    .input(
      z.object({
        name: nameSchema,
        parentId: z.number().int().nullable().default(null),
        icon: z.string().max(255).default(''),
        color: z.string().max(64).default(''),
      }),
    )
    .output(notebookSchema)
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const error = validateParent(await loadUserNotebooks(accountId), null, input.parentId);
      if (error) throw new Error(error);

      const last = await prisma.notebook.findFirst({
        where: { accountId, parentId: input.parentId },
        orderBy: { sortOrder: 'desc' },
        select: { sortOrder: true },
      });
      return prisma.notebook.create({
        data: { ...input, accountId, sortOrder: (last?.sortOrder ?? -1) + 1 },
      });
    }),

  update: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/update', summary: 'Rename, re-icon, re-parent or reorder a notebook', protect: true, tags: ['Notebook'] } })
    .input(
      z.object({
        id: z.number().int(),
        name: nameSchema.optional(),
        icon: z.string().max(255).optional(),
        color: z.string().max(64).optional(),
        parentId: z.number().int().nullable().optional(),
        sortOrder: z.number().int().optional(),
      }),
    )
    .output(notebookSchema)
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const { id, ...data } = input;
      const all = await loadUserNotebooks(accountId);
      if (!all.some((nb) => nb.id === id)) throw new Error('Notebook not found');

      if (data.parentId !== undefined) {
        const error = validateParent(all, id, data.parentId);
        if (error) throw new Error(error);
      }
      return prisma.notebook.update({ where: { id, accountId }, data });
    }),

  delete: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/delete', summary: 'Delete an empty notebook', protect: true, tags: ['Notebook'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.boolean())
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const notebook = await prisma.notebook.findFirst({
        where: { id: input.id, accountId },
        include: { _count: { select: { children: true, notes: { where: { isRecycle: false } } } } },
      });
      if (!notebook) throw new Error('Notebook not found');
      if (notebook._count.children > 0) throw new Error('Delete or move its sub-notebooks first');
      if (notebook._count.notes > 0) throw new Error('Move or delete its notes first');

      // Notes already in the recycle bin keep existing; the FK sets their notebookId to null.
      await prisma.notebook.delete({ where: { id: input.id, accountId } });
      return true;
    }),

  moveNotes: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/move-notes', summary: 'Move notes into a notebook (null = no notebook)', protect: true, tags: ['Notebook'] } })
    .input(
      z.object({
        noteIds: z.array(z.number().int()).min(1).max(1000),
        notebookId: z.number().int().nullable(),
      }),
    )
    .output(z.object({ count: z.number().int() }))
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      if (input.notebookId != null) {
        const target = await prisma.notebook.findFirst({ where: { id: input.notebookId, accountId }, select: { id: true } });
        if (!target) throw new Error('Notebook not found');
      }
      // Raw SQL on purpose: Prisma's @updatedAt would bump updatedAt, and filing a note is not an edit.
      const count = await prisma.$executeRaw`
        UPDATE "notes" SET "notebookId" = ${input.notebookId}
        WHERE "id" = ANY(${input.noteIds}::int[]) AND "accountId" = ${accountId}`;
      return { count };
    }),
});
