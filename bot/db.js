const { PrismaClient } = require("@prisma/client");
const { PrismaLibSql } = require("@prisma/adapter-libsql");

function openDb(url) {
  if (!url?.startsWith("file:")) throw new Error("DATABASE_URL に SQLite のパスを指定してください。");
  return new PrismaClient({ adapter: new PrismaLibSql({ url }) });
}

async function record(db, guildId, actor, action) {
  await db.history.create({ data: { guildId, actor, action } });
  const oldest = await db.history.findFirst({
    where: { guildId },
    orderBy: { id: "desc" },
    skip: 299,
    select: { id: true },
  });
  if (oldest) await db.history.deleteMany({ where: { guildId, id: { lt: oldest.id } } });
}

function settings(db, id) {
  return db.guild.upsert({ where: { id }, create: { id }, update: {} });
}
module.exports = { openDb, record, settings };
