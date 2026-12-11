-- AlterTable
ALTER TABLE "notes" ADD COLUMN     "notebookId" INTEGER;

-- CreateTable
CREATE TABLE "notebook" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "icon" VARCHAR NOT NULL DEFAULT '',
    "color" VARCHAR NOT NULL DEFAULT '',
    "parentId" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "accountId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notebook_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notebook_accountId_idx" ON "notebook"("accountId");

-- CreateIndex
CREATE INDEX "notebook_parentId_idx" ON "notebook"("parentId");

-- CreateIndex
CREATE INDEX "notes_notebookId_idx" ON "notes"("notebookId");

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_notebookId_fkey" FOREIGN KEY ("notebookId") REFERENCES "notebook"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notebook" ADD CONSTRAINT "notebook_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notebook" ADD CONSTRAINT "notebook_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "notebook"("id") ON DELETE SET NULL ON UPDATE CASCADE;
