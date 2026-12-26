const { createHmac, randomInt, timingSafeEqual } = require("node:crypto");
const { id } = require("../dashboard/lib/contracts.mjs");
const { japanTime } = require("../utils/japanTime");
const { check } = require("./common");
const { settings } = require("./db");

const MAX_FAILURES = 3;
const messages = {
  accepted: "出席を受け付けました",
  invalidStudent: "学籍番号は5桁の数字で入力してください",
  invalidCode: "出席コードは6桁の数字で入力してください",
  noCode: "本日の出席コードは登録されていません",
  duplicateUser: "本日はすでに出席登録されています",
  duplicateStudent: "この学籍番号は登録済みです。主催者に確認してください",
  locked: "主催者に直接確認してください",
};

// Convert only full-width digits, not circled digits, superscripts or internal whitespace.
function normalizeDigits(value) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/[０-９]/g, (ch) => String(ch.charCodeAt(0) - 0xff10));
}

// Discord's displayName may fall back to the username. Only capture explicit names.
function attendanceNickname(member, user = member?.user) {
  return member?.nickname || user?.globalName || "";
}

function validateIds(guildId, userId) {
  check(id.safeParse(guildId).success && id.safeParse(userId).success, "サーバーまたはユーザーが不正です。");
}

async function checkPanel(db, guildId, { channelId, messageId }) {
  const current = await db.attendancePanel.findUnique({ where: { guildId } });
  check(current && current.channelId === channelId && current.messageId === messageId,
    "このパネルは無効です。現在の出席パネルからやり直してください。");
}

// Internal service. Callers must verify the organizer for setCode/unlock and
// obtain guild and user IDs from the Discord interaction, never from form fields.
function createAttendance(db, { secret = process.env.INTERNAL_API_SECRET, now = () => new Date() } = {}) {
  check(typeof secret === "string" && /^[a-f0-9]{64}$/.test(secret), "出席用の秘密鍵を確認してください。", 503);
  const key = createHmac("sha256", Buffer.from(secret, "hex")).update("attendance-code/v1").digest();
  function digest(guildId, day, code) {
    return createHmac("sha256", key).update([guildId, day, code].join(":")).digest();
  }

  async function setCode({ guildId, actor, code }) {
    validateIds(guildId, actor);
    const { day, timestamp } = japanTime(now());
    const value = code == null ? String(randomInt(1000000)).padStart(6, "0") : normalizeDigits(code);
    check(/^[0-9]{6}$/.test(value), messages.invalidCode);
    const patch = {
      codeMac: digest(guildId, day, value).toString("hex"),
      registeredBy: actor,
      registeredAt: timestamp,
    };
    await db.$transaction(async (tx) => {
      await settings(tx, guildId);
      await tx.attendanceCode.upsert({
        where: { guildId_day: { guildId, day } },
        create: { guildId, day, ...patch },
        update: patch,
      });
      // Reset this guild's attempts atomically, including locked accounts.
      await tx.attendanceAttempt.deleteMany({ where: { guildId, day } });
    });
    // Only for the command invoker's ephemeral response. Never log this result.
    return { day, code: value };
  }

  async function unlock({ guildId, userId }) {
    validateIds(guildId, userId);
    const { day } = japanTime(now());
    const { count } = await db.attendanceAttempt.deleteMany({ where: { guildId, day, userId } });
    return count > 0;
  }

  async function submit({ guildId, userId, serverNickname, studentNumber, code, panel }) {
    validateIds(guildId, userId);
    // Capture a single instant at submission, even if DB operations cross midnight.
    const { day, timestamp } = japanTime(now());
    const student = normalizeDigits(studentNumber);
    const value = normalizeDigits(code);
    if (!/^[0-9]{5}$/.test(student)) return messages.invalidStudent;
    const scope = { guildId, day };
    const person = { ...scope, userId };
    const byUser = { guildId_day_userId: person };
    const byStudent = { guildId_day_studentNumber: { ...scope, studentNumber: student } };

    try {
      return await db.$transaction(async (tx) => {
        // A form can stay open while an organizer replaces the panel.
        if (panel) await checkPanel(tx, guildId, panel);
        const active = await tx.attendanceCode.findUnique({ where: { guildId_day: scope } });
        if (!active) return messages.noCode;
        if (await tx.attendanceRecord.findUnique({ where: byUser })) return messages.duplicateUser;
        const attempt = await tx.attendanceAttempt.findUnique({ where: byUser });
        if (attempt?.failures >= MAX_FAILURES) return messages.locked;
        if (!/^[0-9]{6}$/.test(value)) return messages.invalidCode;

        if (!timingSafeEqual(digest(guildId, day, value), Buffer.from(active.codeMac, "hex"))) {
          const result = await tx.attendanceAttempt.upsert({
            where: byUser,
            create: { ...person, failures: 1 },
            update: { failures: { increment: 1 } },
          });
          const left = MAX_FAILURES - result.failures;
          return left === 0 ? messages.locked : "コードが違います（残り" + left + "回）";
        }
        // Do not reveal whether a student number exists until the code is verified.
        if (await tx.attendanceRecord.findUnique({ where: byStudent })) return messages.duplicateStudent;
        await tx.attendanceRecord.create({
          data: { ...person, studentNumber: student, serverNickname, registeredAt: timestamp, method: "code" },
        });
        return messages.accepted;
      });
    } catch (error) {
      // The database constraints are authoritative if another writer wins.
      if (error.code !== "P2002") throw error;
      if (await db.attendanceRecord.findUnique({ where: byUser })) return messages.duplicateUser;
      if (await db.attendanceRecord.findUnique({ where: byStudent })) return messages.duplicateStudent;
      throw error;
    }
  }

  return { setCode, unlock, submit };
}
module.exports = { attendanceNickname, createAttendance, normalizeDigits, checkPanel };
