const { check, lock } = require("./common");
const { japanTime } = require("../utils/japanTime");
const { attendanceNickname } = require("./attendance");
const { setReminder } = require("./attendanceYear");
const { authorizeOrganizer } = require("./attendanceAdmin");

async function attendanceList(db, guild, actor, day, today, start) {
  const guildId = guild.id;
  const year = { guildId, day: { gte: start, lte: today } };
  const [rows, total, students, reminder] = await db.$transaction([
    db.attendanceRecord.findMany({
      where: { guildId, day },
      orderBy: { studentNumber: "asc" },
      select: {
        id: true,
        studentNumber: true,
        serverNickname: true,
        userId: true,
        registeredAt: true,
        method: true,
      },
    }),
    db.attendanceRecord.count({ where: year }),
    db.attendanceRecord.groupBy({ by: ["studentNumber"], where: year }),
    db.attendanceReminder.findUnique({
      where: { guildId_userId: { guildId, userId: actor } },
      select: { enabled: true },
    }),
  ]);
  return {
    day,
    today,
    start,
    rows,
    total,
    unique: students.length,
    reminder: reminder?.enabled ?? true,
    reminderSaved: reminder !== null,
  };
}

async function updateRecord(db, guild, day, op, timestamp) {
  const guildId = guild.id;
  const where = op.previous && { guildId, day, ...op.previous };
  const stale = "別の操作で出席記録が変更されました。再読み込みしてください。";
  if (op.kind === "cancel") {
    const result = await db.attendanceRecord.deleteMany({ where });
    check(result.count === 1, stale, 412);
    return;
  }
  const current = where && (await db.attendanceRecord.findFirst({ where }));
  check(!where || current, stale, 412);
  check(current?.method !== "code" || op.userId, "コード登録にはDiscordユーザーIDが必要です。");
  let serverNickname = current?.serverNickname ?? null;
  if (!op.userId) serverNickname = null;
  else if (current?.userId !== op.userId) {
    const member = await guild.members.fetch({ user: op.userId, force: true }).catch((err) => {
      if (err.code === 10007 || err.code === 10013) return null;
      throw err;
    });
    check(
      member?.id === op.userId && !member.user.bot,
      "このサーバーの参加者のユーザーIDを入力してください。",
    );
    serverNickname = attendanceNickname(member);
  }
  const data = { studentNumber: op.studentNumber, userId: op.userId, serverNickname };
  try {
    if (op.kind === "add") {
      await db.attendanceRecord.create({
        data: { ...data, guildId, day, registeredAt: timestamp, method: "manual" },
      });
    } else {
      // Preserve the original registration timestamp and source.
      const result = await db.attendanceRecord.updateMany({ where, data: { ...data, day: op.newDay } });
      check(result.count === 1, stale, 412);
    }
  } catch (err) {
    check(err.code !== "P2002", "同じ日の学籍番号またはDiscordアカウントが登録済みです。", 409);
    throw err;
  }
}

async function attendanceDashboard(db, guild, { actor, day, op }) {
  await authorizeOrganizer(db, guild, actor);
  const clock = japanTime();
  const { day: today, schoolYear, timestamp } = clock;
  const start = schoolYear + "-04-01";
  day ??= today;
  const inRange = (d) => d >= start && d <= today;
  check(
    inRange(day) && (op?.kind !== "edit" || inRange(op.newDay)),
    "今年度の4月1日から本日までの日付を選んでください。",
  );
  if (op?.kind === "reminder") {
    await setReminder(db, guild.id, actor, op.enabled, clock);
  } else if (op) {
    await lock("attendance-record:" + guild.id, () => updateRecord(db, guild, day, op, timestamp));
    if (op.kind === "edit") day = op.newDay;
  }
  return attendanceList(db, guild, actor, day, today, start);
}

// Only check mutual servers with an organizer role configured. Do not turn
// non-members into bot membership probes, or grant them an admin overview.
async function organizerGuilds(db, client, actor, ids) {
  if (!ids?.length) return [];
  const mutual = ids.filter((id) => client.guilds.cache.get(id)?.available);
  if (!mutual.length) return [];
  const configured = await db.attendanceOrganizer.findMany({
    where: { guildId: { in: mutual } },
    select: { guildId: true },
    distinct: ["guildId"],
  });
  const allowed = [];
  for (const { guildId } of configured) {
    try {
      await authorizeOrganizer(db, client.guilds.cache.get(guildId), actor);
      allowed.push(guildId);
    } catch (err) {
      if (err.status !== 403 && ![10004, 10007, 50001, 50013].includes(err.code)) throw err;
    }
  }
  return allowed;
}

module.exports = { attendanceDashboard, organizerGuilds };
