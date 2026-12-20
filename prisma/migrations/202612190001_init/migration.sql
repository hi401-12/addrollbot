-- CreateTable
CREATE TABLE "Guild" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "ping" BOOLEAN NOT NULL DEFAULT true,
    "help" BOOLEAN NOT NULL DEFAULT true,
    "serverinfo" BOOLEAN NOT NULL DEFAULT true
);

-- CreateTable
CREATE TABLE "Panel" (
    "messageId" TEXT NOT NULL PRIMARY KEY,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "design" TEXT NOT NULL,
    CONSTRAINT "Panel_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GradeRole" (
    "guildId" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    PRIMARY KEY ("guildId", "grade"),
    CONSTRAINT "GradeRole_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "History" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "guildId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Panel_guildId_channelId_key" ON "Panel"("guildId", "channelId");

-- CreateIndex
CREATE UNIQUE INDEX "GradeRole_roleId_key" ON "GradeRole"("roleId");

-- CreateIndex
CREATE INDEX "History_guildId_id_idx" ON "History"("guildId", "id");
