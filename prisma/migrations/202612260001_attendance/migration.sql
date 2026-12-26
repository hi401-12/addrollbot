-- CreateTable
CREATE TABLE "AttendanceOrganizer" (
    "guildId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    PRIMARY KEY ("guildId", "roleId"),
    CONSTRAINT "AttendanceOrganizer_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AttendancePanel" (
    "guildId" TEXT NOT NULL PRIMARY KEY,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    CONSTRAINT "AttendancePanel_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AttendanceCode" (
    "guildId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "codeMac" TEXT NOT NULL,
    "registeredBy" TEXT NOT NULL,
    "registeredAt" TEXT NOT NULL,

    PRIMARY KEY ("guildId", "day"),
    CONSTRAINT "AttendanceCode_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AttendanceRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "guildId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "userId" TEXT,
    "discordName" TEXT,
    "studentNumber" TEXT NOT NULL CHECK ("studentNumber" GLOB '[0-9][0-9][0-9][0-9][0-9]'),
    "registeredAt" TEXT NOT NULL,
    "method" TEXT NOT NULL CHECK ("method" IN ('code', 'manual') AND ("method" = 'manual' OR "userId" IS NOT NULL)),
    CONSTRAINT "AttendanceRecord_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AttendanceAttempt" (
    "guildId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "failures" INTEGER NOT NULL CHECK ("failures" BETWEEN 1 AND 3),

    PRIMARY KEY ("guildId", "day", "userId"),
    CONSTRAINT "AttendanceAttempt_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AttendanceReminder" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastSentDay" TEXT,

    PRIMARY KEY ("guildId", "userId"),
    CONSTRAINT "AttendanceReminder_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "AttendancePanel_messageId_key" ON "AttendancePanel"("messageId");

-- CreateIndex
CREATE INDEX "AttendanceCode_day_idx" ON "AttendanceCode"("day");

-- CreateIndex
CREATE INDEX "AttendanceRecord_day_idx" ON "AttendanceRecord"("day");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRecord_guildId_day_userId_key" ON "AttendanceRecord"("guildId", "day", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRecord_guildId_day_studentNumber_key" ON "AttendanceRecord"("guildId", "day", "studentNumber");

-- CreateIndex
CREATE INDEX "AttendanceAttempt_day_idx" ON "AttendanceAttempt"("day");
