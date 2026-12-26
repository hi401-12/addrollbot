const { Worker } = require("node:worker_threads");
const { check, lock } = require("./common");
const { authorizeOrganizer } = require("./attendanceAdmin");
const { japanTime } = require("../utils/japanTime");

// Keep workbook formatting/compression off the Discord event loop. Each job owns
// only its filtered snapshot and returns bytes; there is no public or temporary file.
function workbook(snapshot) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(require.resolve("./attendanceWorkbook"), { workerData: snapshot });
    worker.once("message", (bytes) => resolve(Buffer.from(bytes)));
    worker.once("error", reject);
    worker.once("exit", () => reject(new Error("Workbook worker exited before returning a file")));
  });
}

async function exportAttendance(db, guild, { actor, report }) {
  await authorizeOrganizer(db, guild, actor);
  const { day: today, schoolYear } = japanTime();
  const start = schoolYear + "-04-01";
  const annual = report.scope === "annual";
  check(
    annual ? report.year === String(schoolYear) : report.day >= start && report.day <= today,
    "今年度の4月1日から本日までが対象です。画面を更新してください。",
  );
  const where = { guildId: guild.id, day: annual ? { gte: start, lte: today } : report.day };

  return lock("attendance-export", async () => {
    // One read snapshot for both sheets. Include participant IDs only, never issuer IDs or code secrets.
    const [records, dates] = await db.$transaction([
      db.attendanceRecord.findMany({
        where,
        select: { day: true, studentNumber: true, userId: true, serverNickname: true, registeredAt: true, method: true },
        orderBy: [{ day: "asc" }, { studentNumber: "asc" }],
      }),
      db.attendanceCode.findMany({ where, select: { day: true }, orderBy: { day: "asc" } }),
    ]);
    const bytes = await workbook({ report, today, records, dates });
    // A role can be revoked while a large annual workbook is being generated.
    await authorizeOrganizer(db, guild, actor);
    check(japanTime().schoolYear === schoolYear, "年度が変わりました。画面を更新してください。", 409);
    return bytes;
  });
}

module.exports = { exportAttendance };
