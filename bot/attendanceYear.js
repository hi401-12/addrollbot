const { Problem } = require("./common");
const { authorizeOrganizer } = require("./attendanceAdmin");
const { japanTime } = require("../utils/japanTime");

function reminderWindow({ day, timestamp }) {
  return ["03-25", "03-31"].includes(day.slice(5)) && timestamp.slice(11, 16) >= "18:00";
}

// A preference is created only by the organizer's own explicit choice. Keep
// disabled rows so a previous decision is never mistaken for a new default.
async function setReminder(db, guildId, actor, enabled, clock, initialOnly = false) {
  const key = { guildId, userId: actor };
  const skipToday = enabled && reminderWindow(clock);
  const create = { ...key, enabled, lastSentDay: skipToday ? clock.day : null };
  if (initialOnly) {
    // Old Discord buttons must never override an existing preference.
    try {
      await db.attendanceReminder.create({ data: create });
    } catch (error) {
      if (error.code !== "P2002") throw error;
      throw new Problem(409, "設定済みです。変更はダッシュボードの「出席管理」から行ってください。");
    }
    return;
  }
  await db.attendanceReminder.upsert({
    where: { guildId_userId: key },
    create,
    update: { enabled, ...(skipToday ? { lastSentDay: clock.day } : {}) },
  });
}

// Deliberately independent of Discord availability, DM outcomes and guild cache.
// All three tables use indexed YYYY-MM-DD dates in Japan, not UTC timestamps.
async function purgeExpired(db, clock) {
  const where = { day: { lt: clock.schoolYear + "-04-01" } };
  await db.$transaction([
    db.attendanceRecord.deleteMany({ where }),
    db.attendanceCode.deleteMany({ where }),
    db.attendanceAttempt.deleteMany({ where }),
  ]);
}

function reminderMessage(guild, { day, schoolYear }, dashboardOrigin) {
  const final = day.endsWith("-03-31");
  const deadline = schoolYear + 1;
  const embed = {
    author: { name: guild.name },
    color: final ? 0xe59a35 : 0x6859ed,
    title: (final ? "【最終案内】" : "") + schoolYear + "年度の出席リストを保存してください",
    description: [
      deadline + "年4月1日 0:00（日本時間）に、この年度の出席記録を削除します。",
      "3月31日中にダッシュボードの「出席管理」から「年度別 Excel」をダウンロードしてください。",
      "保存後に追加・修正した記録を含めるには、もう一度ダウンロードしてください。",
    ].join("\n\n"),
    footer: { text: "通知の停止は「出席管理」内の「年度末のDM通知」から設定できます。" },
  };
  const base = URL.parse(dashboardOrigin || "");
  if (base?.protocol === "https:" && !base.username && !base.password) {
    embed.url = base.origin + "/dashboard/" + guild.id + "?tab=attendance";
    embed.description += "\n\n[出席管理を開く](" + embed.url + ")";
  }
  return { embeds: [embed], allowedMentions: { parse: [] } };
}

async function notifyOrganizers(db, client, clock, { now, dashboardOrigin, stopped, warn }) {
  const { day } = clock;
  const due = { enabled: true, OR: [{ lastSentDay: null }, { lastSentDay: { lt: day } }] };
  const subscriptions = await db.attendanceReminder.findMany({
    where: due,
    select: { guildId: true, userId: true },
  });
  for (const { guildId, userId } of subscriptions) {
    if (stopped() || !client.isReady() || japanTime(now()).day !== day) break;
    const guild = client.guilds.cache.get(guildId);
    if (!guild?.available) continue;
    const claim = () =>
      db.attendanceReminder.updateMany({
        where: { guildId, userId, ...due },
        data: { lastSentDay: day },
      });
    try {
      const member = await authorizeOrganizer(db, guild, userId);
      if (member.user.bot) {
        await claim();
        continue;
      }
      // Conditional claim BEFORE the send. A restart, concurrent tick or ambiguous
      // Discord response cannot cause a resend. An opt-out during lookup cancels it.
      const claimed = await claim();
      if (!claimed.count || stopped() || japanTime(now()).day !== day) continue;
      await member.send(reminderMessage(guild, clock, dashboardOrigin));
    } catch (error) {
      // Don't post a fallback in a public channel or log any recipient/message.
      if ((error instanceof Problem && error.status === 403) || error.code === 10007) {
        // Skip this occurrence rather than polling a former organizer all evening.
        await claim();
      } else {
        warn("年度末のDMを送信できませんでした。");
      }
    }
  }
}

function createYearTasks(
  db,
  client,
  { now = () => new Date(), dashboardOrigin = process.env.DASHBOARD_ORIGIN, warn = console.warn } = {},
) {
  let lastCleanup;
  let cleaning = false;
  let notifying = false;
  let timer;
  let closed = false;
  async function tick() {
    if (closed) return;
    const clock = japanTime(now());
    // Reconcile on startup, at midnight and once more after midnight to catch
    // writes that started just before a rollover. A failed transaction is retried.
    const slot = clock.day + (clock.timestamp.slice(11, 16) === "00:00" ? "/midnight" : "");
    if (!cleaning && lastCleanup !== slot) {
      cleaning = true;
      try {
        await purgeExpired(db, clock);
        lastCleanup = slot;
      } catch {
        warn("期限切れの出席データを削除できませんでした。次回再試行します。");
      } finally {
        cleaning = false;
      }
    }
    if (closed || notifying || !reminderWindow(clock) || !client.isReady()) return;
    notifying = true;
    try {
      await notifyOrganizers(db, client, clock, { now, dashboardOrigin, stopped: () => closed, warn });
    } catch {
      warn("年度末の通知設定を取得できませんでした。次回再試行します。");
    } finally {
      notifying = false;
    }
  }
  function start() {
    if (timer || closed) return;
    function run() {
      timer = setTimeout(run, 60000 - (now().getTime() % 60000));
      timer.unref();
      void tick().catch(() => warn("年度末の定期処理に失敗しました。"));
    }
    run();
  }
  function stop() {
    closed = true;
    clearTimeout(timer);
  }
  return { start, stop, tick };
}
module.exports = { createYearTasks, setReminder };
