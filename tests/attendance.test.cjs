const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { createClient } = require("@libsql/client");
const { openDb } = require("../bot/db");
const { createAttendance } = require("../bot/attendance");
const { japanTime } = require("../utils/japanTime");

const url = "file::memory:?cache=shared";
const migration = (name) => readFileSync("prisma/migrations/" + name + "/migration.sql", "utf8");
const guildId = "100000000000000001";
const otherGuild = "100000000000000002";
const actor = "100000000000000003";
const userId = "100000000000000004";
const second = "100000000000000005";
const day = "2027-03-31";
const entry = { guildId, userId, serverNickname: "Sample", studentNumber: "01234", code: "000123" };
const accepted = "出席を受け付けました";
const duplicate = "本日はすでに出席登録されています";
const taken = "この学籍番号は登録済みです。主催者に確認してください";
const locked = "主催者に直接確認してください";
const missing = "本日の出席コードは登録されていません";

// Keep a separate in-memory database alive across Prisma reconnects, including on Windows.
// Tests in this file run serially. Reset rows per case, but avoid repeatedly
// creating and disposing native SQLite adapters during a Windows test run.
const suiteDb = openDb(url);
let keeper;
test.before(async () => {
  keeper = createClient({ url });
  await keeper.executeMultiple(migration("202612190001_init"));
  await keeper.executeMultiple(migration("202612260001_attendance"));
  await keeper.executeMultiple(migration("202612260002_reminder_preference"));
  await keeper.executeMultiple(migration("202612260003_attendance_nickname"));
});
test.after(async () => {
  try {
    await suiteDb.$disconnect();
  } finally {
    keeper?.close();
  }
});

async function fixture(t) {
  await keeper.executeMultiple([
    "AttendanceReminder", "AttendanceOrganizer", "AttendancePanel", "AttendanceAttempt",
    "AttendanceRecord", "AttendanceCode", "Guild",
  ].map((table) => 'DELETE FROM "' + table + '";').join("\n"));
  const db = suiteDb;
  let instant = new Date("2027-03-31T14:59:59.999Z");
  const options = { secret: randomBytes(32).toString("hex"), now: () => instant };
  const service = createAttendance(db, options);
  return {
    db, options,
    move: (iso) => { instant = new Date(iso); },
    set: (patch) => service.setCode({ guildId, actor, code: entry.code, ...patch }),
    submit: (patch) => service.submit({ ...entry, ...patch }),
    unlock: service.unlock,
  };
}

test("Attendance migration preserves existing data, settings and foreign keys", async (t) => {
  const c = createClient({ url: "file::memory:" });
  t.after(() => c.close());
  await c.executeMultiple(migration("202612190001_init"));
  await c.executeMultiple(
    "INSERT INTO Guild (id, enabled, ping) VALUES ('g',0,0);" +
    "INSERT INTO Panel VALUES ('m','g','c','{}');" +
    "INSERT INTO GradeRole VALUES ('g','012','r');" +
    "INSERT INTO History(guildId,actor,action) VALUES ('g','a','test');",
  );
  async function snapshot() {
    const result = [];
    for (const table of ["Guild", "Panel", "GradeRole", "History"]) {
      result.push((await c.execute("SELECT * FROM " + table)).rows);
    }
    return result;
  }
  const before = await snapshot();
  await c.executeMultiple(migration("202612260001_attendance"));
  assert.deepEqual(await snapshot(), before);
  assert.equal((await c.execute("PRAGMA integrity_check")).rows[0][0], "ok");
  assert.equal((await c.execute("PRAGMA foreign_key_check")).rows.length, 0);
});

test("Full-width digits, leading zeros, JST timestamp and keyed code storage", async (t) => {
  const { db, set, submit } = await fixture(t);
  assert.equal(await submit(), missing);
  assert.deepEqual(await set({ code: "　０００１２３ " }), { day, code: "000123" });
  const row = await db.attendanceCode.findFirst();
  assert.equal(row.registeredBy, actor);
  assert.match(row.codeMac, /^[0-9a-f]{64}$/);
  assert.equal(row.registeredAt, "2027-03-31T23:59:59.999+09:00");
  assert.equal(await submit({ studentNumber: " ０１２３４　", code: " ０００１２３ " }), accepted);
  const record = await db.attendanceRecord.findFirst();
  assert.equal(record.studentNumber, "01234");
  assert.equal(record.method, "code");
  assert.equal(record.serverNickname, "Sample");
  assert.equal(record.registeredAt, row.registeredAt);
  assert.equal(await db.history.count(), 0);
});

test("Malformed input or missing code never consumes attempts or replaces a valid code", async (t) => {
  const { db, set, submit } = await fixture(t);
  assert.equal(await submit(), missing);
  await set();
  for (const code of ["", "12345", "12 345", "1234567", 123456]) {
    await assert.rejects(set({ code }), /6桁/);
    assert.match(await submit({ code }), /6桁/);
  }
  for (const studentNumber of ["1234", "123456", "12 34", "①2345", "1234A", 12345]) {
    assert.match(await submit({ studentNumber, code: "999999" }), /5桁/);
  }
  assert.equal(await db.attendanceAttempt.count(), 0);
  assert.equal(await submit(), accepted);
});

test("Three wrong codes lock only that user until an explicit unlock", async (t) => {
  const { db, set, submit, unlock } = await fixture(t);
  await set();
  const wrong = () => submit({ code: "888888" });
  assert.match(await wrong(), /残り2回/);
  assert.match(await wrong(), /残り1回/);
  assert.equal(await wrong(), locked);
  assert.equal(await submit(), locked);
  assert.equal((await db.attendanceAttempt.findFirst()).failures, 3);
  assert.equal(await unlock({ guildId, userId: second }), false);
  assert.equal(await submit({ userId: second, studentNumber: "22222" }), accepted);
  assert.equal(await unlock({ guildId, userId }), true);
  assert.equal(await submit(), accepted);
});

test("Code replacement clears all local attempts and preserves attendance and other guilds", async (t) => {
  const { db, set, submit } = await fixture(t);
  await set();
  await set({ guildId: otherGuild });
  assert.equal(await submit(), accepted);
  for (let i = 0; i < 3; i++) await submit({ userId: second, code: "123456" });
  await submit({ userId: actor, code: "123456" });
  await submit({ guildId: otherGuild, code: "123456" });
  await set({ code: "654321" });
  assert.equal(await db.attendanceAttempt.count({ where: { guildId } }), 0);
  assert.equal(await db.attendanceAttempt.count({ where: { guildId: otherGuild } }), 1);
  assert.equal(await submit({ code: "654321" }), duplicate);
  assert.match(await submit({ userId: second }), /残り2回/);
  assert.equal(await submit({ userId: second, code: "654321", studentNumber: "12345" }), accepted);
  assert.equal(await submit({ guildId: otherGuild }), accepted);
});

test("Japan midnight changes the school year, code, lockout and duplicate scope without a timer", async (t) => {
  const { db, set, submit, move } = await fixture(t);
  await set();
  assert.equal(await submit(), accepted);
  for (let i = 0; i < 3; i++) await submit({ userId: second, code: "999999" });
  assert.equal(japanTime(new Date("2027-03-31T14:59:59.999Z")).schoolYear, 2026);
  move("2027-03-31T15:00:00Z");
  assert.deepEqual(japanTime(new Date("2027-03-31T15:00:00Z")), {
    day: "2027-04-01", timestamp: "2027-04-01T00:00:00.000+09:00", schoolYear: 2027,
  });
  assert.equal(await submit(), missing);
  await set({ code: "456789" });
  assert.match(await submit({ userId: second }), /残り2回/);
  assert.equal(await submit({ code: "456789", userId: second }), accepted);
  assert.equal(await submit({ code: "456789", studentNumber: "56789" }), accepted);
  assert.equal(await db.attendanceRecord.count({ where: { day: "2027-04-01" } }), 2);
});

test("Concurrent submissions accept one person and protect student information", async (t) => {
  const { db, set, submit } = await fixture(t);
  await set();
  const results = await Promise.all([submit(), submit()]);
  assert.deepEqual(results.sort(), [accepted, duplicate].sort());
  assert.equal(await submit({ studentNumber: "22222" }), duplicate);
  assert.match(await submit({ userId: second, code: "999999" }), /残り2回/);
  assert.equal(await submit({ userId: second }), taken);
  const again = await Promise.all([second, actor].map((uid) => submit({ userId: uid, studentNumber: "22222" })));
  assert.deepEqual(again.sort(), [accepted, taken].sort());
  assert.equal(await db.attendanceRecord.count(), 2);
});

test("Concurrent wrong submissions stop at three attempts", async (t) => {
  const { db, set, submit } = await fixture(t);
  await set();
  const responses = await Promise.all(Array.from({ length: 5 }, () => submit({ code: "111111" })));
  assert.equal(responses.filter((s) => s === locked).length, 3);
  assert.equal((await db.attendanceAttempt.findFirst()).failures, 3);
  assert.equal(await submit(), locked);
});

test("Generated code, attempts, panel and attendance persist across Prisma reconnects", async (t) => {
  const { db, set, submit, options } = await fixture(t);
  const { code } = await set({ code: undefined });
  assert.match(code, /^[0-9]{6}$/);
  await db.attendancePanel.create({ data: { guildId, channelId: "c", messageId: "m" } });
  await submit({ code: code === "123456" ? "111111" : "123456" });
  await db.$disconnect();
  const reopened = openDb(url);
  try {
    const service = createAttendance(reopened, options);
    assert.equal((await reopened.attendancePanel.findFirst()).messageId, "m");
    assert.equal((await reopened.attendanceAttempt.findFirst()).failures, 1);
    assert.equal(await service.submit({ ...entry, code }), accepted);
  } finally {
    await reopened.$disconnect();
  }
  assert.equal(await submit({ code }), duplicate);
});

test("Database enforces both unique keys and permits multiple manual records without accounts", async (t) => {
  const { db, set, submit } = await fixture(t);
  await set();
  const insert = (studentNumber, uid = null) => db.attendanceRecord.create({
    data: { guildId, day, userId: uid, studentNumber, registeredAt: day + "T10:00:00.000+09:00", method: "manual" },
  });
  await insert("01234");
  await insert("12345");
  await insert("22222", second);
  await assert.rejects(insert("22222"), { code: "P2002" });
  await assert.rejects(insert("33333", second), { code: "P2002" });
  assert.equal(await submit(), taken);
  assert.equal(await submit({ userId: second }), duplicate);
  assert.equal(await db.attendanceRecord.count(), 3);
});

test("One panel and multiple organizer roles per guild, with per-user reminder preferences", async (t) => {
  const { db, set } = await fixture(t);
  await set();
  const panel = (channelId, messageId) => db.attendancePanel.create({ data: { guildId, channelId, messageId } });
  await panel("c1", "m1");
  await assert.rejects(panel("c2", "m2"), { code: "P2002" });
  for (const roleId of ["role1", "role2"]) await db.attendanceOrganizer.create({ data: { guildId, roleId } });
  assert.equal(await db.attendanceOrganizer.count({ where: { guildId } }), 2);
  assert.equal(await db.attendanceReminder.count(), 0);
  await db.attendanceReminder.create({ data: { guildId, userId } });
  assert.equal(await db.attendanceReminder.count({ where: { guildId, userId: second } }), 0);
});

test("Attendance requires a valid key and valid actor IDs before writing", async (t) => {
  const { db, submit, set } = await fixture(t);
  assert.throws(() => createAttendance(db, { secret: "" }), /秘密鍵/);
  await assert.rejects(set({ actor: "" }), /不正/);
  await assert.rejects(submit({ userId: null }), /不正/);
  assert.equal(await db.attendanceCode.count(), 0);
});

test("The preference migration keeps previous opt-ins and their delivery day without subscribing others", async (t) => {
  const c = createClient({ url: "file::memory:" });
  t.after(() => c.close());
  await c.executeMultiple(migration("202612190001_init"));
  await c.executeMultiple(migration("202612260001_attendance"));
  await c.executeMultiple(
    "INSERT INTO Guild(id) VALUES ('g'),('h');" +
    "INSERT INTO AttendanceReminder(guildId,userId,lastSentDay) VALUES ('g','a','2027-03-25');",
  );
  await c.executeMultiple(migration("202612260002_reminder_preference"));
  const { rows } = await c.execute("SELECT * FROM AttendanceReminder");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].enabled, 1);
  assert.equal(rows[0].lastSentDay, "2027-03-25");
  assert.equal((await c.execute("PRAGMA foreign_key_check")).rows.length, 0);
});

test("Nickname migration keeps account IDs and never reuses a historical username as a nickname", async (t) => {
  const c = createClient({ url: "file::memory:" });
  t.after(() => c.close());
  for (const name of ["202612190001_init", "202612260001_attendance", "202612260002_reminder_preference"]) {
    await c.executeMultiple(migration(name));
  }
  await c.executeMultiple(
    "INSERT INTO Guild(id) VALUES ('g');" +
    "INSERT INTO AttendanceRecord(guildId,day,userId,discordName,studentNumber,registeredAt,method) " +
    "VALUES ('g','2026-12-26','1234567890123456789','old_username','00001','2026-12-26T14:00:00+09:00','code');",
  );
  await c.executeMultiple(migration("202612260003_attendance_nickname"));
  const { rows } = await c.execute("SELECT * FROM AttendanceRecord");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].userId, "1234567890123456789");
  assert.equal(rows[0].serverNickname, null);
  assert.equal(rows[0].studentNumber, "00001");
  assert.equal((await c.execute("PRAGMA integrity_check")).rows[0][0], "ok");
});
