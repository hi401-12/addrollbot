const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createClient } = require("@libsql/client");
const { randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { Collection, ChannelType, MessageFlags, PermissionsBitField } = require("discord.js");
const { api } = require("../bot/api");
const { openDb, settings } = require("../bot/db");
const { lock, limiter } = require("../bot/common");
const { assign, listener } = require("../events/interactionCreate");
const { defaultDesign, change } = require("../dashboard/lib/contracts.mjs");

const actor = "100000000000000001";
const guildId = "100000000000000002";
const other = "100000000000000003";
const channelId = "100000000000000004";
const messageId = "100000000000000005";

// テスト専用のメモリ DB。Prisma が接続を切り替えてもテーブルを維持する。
const testUrl = "file::memory:?cache=shared";
// Tests in this file run serially. Reset rows per case, but avoid repeatedly
// creating and disposing native SQLite adapters during a Windows test run.
const suiteDb = openDb(testUrl);
let keeper;
test.before(async () => {
  keeper = createClient({ url: testUrl });
  const sql = readFileSync("prisma/migrations/202612190001_init/migration.sql", "utf8");
  await keeper.executeMultiple(sql);
  await keeper.executeMultiple(readFileSync("prisma/migrations/202612260001_attendance/migration.sql", "utf8"));
  await keeper.executeMultiple(readFileSync("prisma/migrations/202612260002_reminder_preference/migration.sql", "utf8"));
  await keeper.executeMultiple(readFileSync("prisma/migrations/202612260003_attendance_nickname/migration.sql", "utf8"));
});
test.after(async () => {
  try {
    await suiteDb.$disconnect();
  } finally {
    keeper?.close();
  }
});

async function database(t) {
  // このファイルのテストは順番に実行し、毎回テスト用の行だけを初期化する。
  await keeper.executeMultiple(`
    DELETE FROM "AttendanceOrganizer";
    DELETE FROM "AttendanceReminder";
    DELETE FROM "AttendanceAttempt";
    DELETE FROM "AttendancePanel";
    DELETE FROM "AttendanceRecord";
    DELETE FROM "AttendanceCode";
    DELETE FROM "Panel";
    DELETE FROM "GradeRole";
    DELETE FROM "History";
    DELETE FROM "Guild";
    DELETE FROM sqlite_sequence WHERE name = 'History';
  `);
  return suiteDb;
}
function discord() {
  const me = { id: "100000000000000006", permissions: new PermissionsBitField(268435456n) };
  const message = {
    id: messageId,
    author: me,
    components: [],
    async edit(data) {
      this.data = data;
    },
    async delete() {
      this.deleted = true;
    },
  };
  const channel = {
    id: channelId,
    guildId,
    type: ChannelType.GuildText,
    name: "テスト",
    isThread: () => false,
    permissionsFor: () => ({ has: () => true }),
    messages: { fetch: async (options) => (options.limit ? new Collection() : message) },
    async send(data) {
      message.data = data;
      message.components = data.components.map((row) => ({
        components: row.toJSON().components.map((c) => ({ customId: c.custom_id })),
      }));
      return message;
    },
  };
  const member = { id: actor, roles: { cache: new Collection() } };
  const guild = {
    id: guildId,
    name: "テスト",
    available: true,
    memberCount: 12,
    iconURL: () => null,
    roles: { cache: new Collection() },
    members: { me, fetch: async () => member, fetchMe: async () => me },
    channels: { cache: new Collection([[channelId, channel]]), fetch: async () => channel },
  };
  const data = { owner_id: other, roles: [{ id: guildId, permissions: "32" }] };
  const client = {
    isReady: () => true,
    ws: { ping: 5 },
    guilds: { cache: new Collection([[guildId, guild]]) },
    rest: { get: async () => data },
  };
  return { client, guild, data, member, channel, message };
}
async function setup(t) {
  const db = await database(t);
  const model = discord();
  const key = randomBytes(32).toString("hex");
  const server = api(model.client, db, key).listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
      server.closeAllConnections();
    });
  });
  await once(server, "listening");
  async function send(params, secret = key) {
    return fetch("http://127.0.0.1:" + server.address().port + "/internal", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
      body: JSON.stringify({ actor, ...params }),
    });
  }
  const edit = (op) => send({ guildId, kind: "update", op });
  return { db, ...model, send, edit };
}
test("Membership intersection, secret and authorization checked again after revocation", async (t) => {
  const { send, edit, data, db } = await setup(t);
  assert.equal((await send({ kind: "status" }, "wrong")).status, 401);
  const list = await (await send({ kind: "list", ids: [guildId, other] })).json();
  assert.deepEqual(
    list.guilds.map((g) => g.id),
    [guildId],
  );
  assert.equal((await send({ kind: "view", guildId: other })).status, 403);
  const op = { kind: "command", name: "ping", value: false };
  assert.equal((await edit(op)).status, 200);
  assert.equal((await settings(db, guildId)).ping, false);
  assert.equal((await settings(db, other)).ping, true);
  data.roles[0].permissions = "0";
  assert.equal((await edit({ ...op, value: true })).status, 403);
  assert.equal((await send({ kind: "view", guildId })).status, 403);
  assert.equal((await settings(db, guildId)).ping, false);
  data.roles[0].permissions = "8";
  assert.equal((await send({ kind: "view", guildId })).status, 200);
  data.roles[0].permissions = "0";
  data.owner_id = actor;
  assert.equal((await send({ kind: "view", guildId })).status, 200);
  assert.equal(await db.history.count(), 1);
});
test("Panel ownership, validation, duplicate prevention, editing, deletion and import", async (t) => {
  const { edit, db, message } = await setup(t);
  const create = { kind: "create", channelId, design: defaultDesign };
  assert.equal((await edit({ ...create, channelId: other })).status, 403);
  assert.equal((await edit({ ...create, design: { ...defaultDesign, color: "no" } })).status, 400);
  assert.equal((await edit(create)).status, 200);
  assert.equal((await edit(create)).status, 409);
  assert.equal(
    (await edit({ kind: "edit", messageId, design: { ...defaultDesign, title: "更新" } })).status,
    200,
  );
  assert.equal(message.data.embeds[0].toJSON().title, "更新");
  const author = message.author;
  message.author = { id: other };
  assert.equal((await edit({ kind: "delete", messageId })).status, 403);
  message.author = author;
  assert.equal((await edit({ kind: "delete", messageId })).status, 200);
  assert.ok(message.deleted);
  assert.equal(await db.panel.count(), 0);
  assert.equal((await edit({ ...create, kind: "import", messageId })).status, 200);
});
test("Renaming a configured organizer role cannot make it self-assignable", async (t) => {
  const { db, guild, data, edit, send } = await setup(t);
  guild.ownerId = actor;
  data.owner_id = actor;
  const role = { id: other, name: "123回生", editable: true, permissions: { bitfield: 0n } };
  guild.roles.cache.set(other, role);
  guild.roles.fetch = async () => role;
  await settings(db, guildId);
  await db.attendanceOrganizer.create({ data: { guildId, roleId: other } });
  const view = await (await send({ kind: "view", guildId })).json();
  assert.deepEqual(view.guild.candidates, []);
  assert.equal((await edit({ kind: "approve", roleId: other })).status, 403);
  assert.equal(await db.gradeRole.count(), 0);
});

test("Only registered, safe grade roles are assigned or removed", async (t) => {
  const db = await database(t);
  const { member, guild } = discord();
  await settings(db, guildId);
  const target = { id: other, name: "012回生", permissions: { bitfield: 0n }, editable: true };
  const old = { ...target, id: messageId, name: "111回生" };
  const roles = new Collection([
    [other, target],
    [messageId, old],
  ]);
  guild.roles.fetch = async () => roles;
  member.roles.cache.set(messageId, old);
  const calls = [];
  member.roles.add = async (id) => calls.push("+" + id);
  member.roles.remove = async (id) => calls.push("-" + id);
  await assert.rejects(assign(db, guild, actor, "012"), /登録/);
  await db.gradeRole.createMany({
    data: [
      { guildId, grade: "012", roleId: other },
      { guildId, grade: "111", roleId: messageId },
    ],
  });
  target.permissions = { bitfield: 8n };
  await assert.rejects(assign(db, guild, actor, "012"), /権限/);
  target.permissions = { bitfield: 0n };
  await assign(db, guild, actor, "012");
  assert.deepEqual(calls, ["+" + other, "-" + messageId]);
});
async function runCommand(db, commandName) {
  const { guild, client } = discord();
  guild.client = client;
  const calls = [];
  await listener(db)({
    guild,
    guildId,
    user: { id: actor },
    inCachedGuild: () => true,
    isChatInputCommand: () => true,
    commandName,
    isButton: () => false,
    isStringSelectMenu: () => false,
    async deferReply(options) {
      this.deferred = true;
      calls.push({ type: "defer", flags: options?.flags ?? 0 });
    },
    editReply: async (reply) => calls.push({ type: "edit", ...reply }),
  });
  assert.deepEqual(calls[0], { type: "defer", flags: 0 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].type, "edit");
  assert.deepEqual(calls[1].allowedMentions, { parse: [] });
  return calls[1].content;
}
test("Public slash commands reply in the channel without mentions", async (t) => {
  const db = await database(t);
  assert.equal(await runCommand(db, "ping"), "Pong! 5 ms");
  assert.equal(await runCommand(db, "serverinfo"), "テスト ｜ 12 人");
  assert.match(await runCommand(db, "help"), /\/ping.*\/help.*\/serverinfo/s);
  assert.equal(await db.history.count(), 3);
});
test("Disabled slash commands do not run and leave a log", async (t) => {
  const db = await database(t);
  await db.guild.create({ data: { id: guildId, ping: false } });
  assert.match(await runCommand(db, "ping"), /無効/);
  assert.equal(await db.history.count(), 1);
});
test("Invalid commands and extra keys rejected, rate and concurrent write limits enforced", async () => {
  assert.equal(change.safeParse({ kind: "command", name: "unknown", value: true }).success, false);
  assert.equal(change.safeParse({ kind: "enabled", value: true, actor }).success, false);
  const limit = limiter(1, 10000);
  assert.ok(limit(actor) && !limit(actor) && limit(other));
  await lock(guildId, async () =>
    assert.rejects(
      lock(guildId, async () => {}),
      /処理中/,
    ),
  );
});

test("Selections remain separate by user and message. A completed choice creates a zero-permission role.", async (t) => {
  const { db, edit, guild, member, message } = await setup(t);
  assert.equal((await edit({ kind: "create", channelId, design: defaultDesign })).status, 200);
  const handle = listener(db);
  const replies = [];
  const panelFlags = [];
  const granted = [];
  const roles = new Collection();
  guild.roles.fetch = async () => roles;
  guild.roles.create = async ({ name, permissions }) => {
    assert.deepEqual(permissions, []);
    const created = { name, id: other, editable: true, permissions: { bitfield: 0n } };
    roles.set(other, created);
    return created;
  };
  member.roles.add = async (id) => granted.push(id);
  const run = (digit, value, user = actor, msg = message) =>
    handle({
      user: { id: user },
      guild,
      guildId,
      channelId,
      message: msg,
      values: [value],
      inCachedGuild: () => true,
      isButton: () => !digit,
      isChatInputCommand: () => false,
      isStringSelectMenu: () => !!digit,
      customId: digit ? "digit" + digit + "_100" : "confirm",
      async deferReply(options) {
        panelFlags.push(options?.flags);
        this.deferred = true;
      },
      async deferUpdate() {
        this.deferred = true;
      },
      async editReply({ content }) {
        replies.push(content);
      },
      async followUp({ content, flags }) {
        panelFlags.push(flags);
        replies.push(content);
      },
    });
  await run(1, "0");
  await run(2, "1", other);
  await run(3, "2", actor, { id: other });
  await run();
  assert.equal(granted.length, 0);
  await run(2, "1");
  await run(3, "2");
  await run();
  assert.deepEqual(granted, [other]);
  assert.equal(roles.get(other).name, "012回生");
  assert.match(replies.at(-1), /付与/);
  await run();
  assert.match(replies.at(-1), /3桁/);
  await edit({ kind: "enabled", value: false });
  await run(1, "1");
  assert.match(replies.at(-1), /無効/);
  assert.equal(panelFlags.length, replies.length);
  assert.ok(panelFlags.every((flags) => flags === MessageFlags.Ephemeral));
});

const { japanTime } = require("../utils/japanTime");
const organizerId = "100000000000000009";
async function attendanceSetup(t) {
  const ctx = await setup(t);
  const { guild, data, member, send, edit } = ctx;
  const role = { id: organizerId, name: "主催者", permissions: "0" };
  const extra = { id: other, name: "顧問", permissions: "0" };
  data.roles.push(role, extra);
  guild.roles.cache.set(role.id, role).set(extra.id, extra);
  guild.roles.fetch = async () => guild.roles.cache;
  guild.members.fetch = async ({ user, force }) => {
    assert.equal(force, true);
    if (user === actor) return member;
    if (user === other) return { id: user, nickname: "会場係", user: { username: "participant", globalName: "プロフィール名", bot: false } };
    if (user === channelId) return { id: user, user: { bot: true } };
    throw Object.assign(new Error("Unknown Member"), { code: 10007 });
  };
  const configure = (roleIds) => edit({ kind: "organizers", roleIds });
  const read = (day) => send({ kind: "attendance", guildId, day });
  const write = (op, day = japanTime().day) => send({ kind: "attendanceWrite", guildId, day, op });
  const add = (studentNumber, userId = null) => write({ kind: "add", studentNumber, userId });
  const enable = async () => {
    member.roles.cache.set(role.id, role);
    const res = await configure([role.id, extra.id]);
    assert.equal(res.status, 200);
    return (await res.json()).guild;
  };
  return { ...ctx, role, configure, enable, read, write, add };
}

test("Managers configure multiple roles but even the owner needs one to see attendance", async (t) => {
  const { data, configure, read, add, enable, member, send, db } = await attendanceSetup(t);
  data.owner_id = actor;
  data.roles.push(
    { id: channelId, name: "123回生", permissions: "0" },
    { id: messageId, name: "管理対象", managed: true, permissions: "0" },
  );
  assert.equal((await read()).status, 403);
  const overview = await enable();
  assert.equal(overview.canViewAttendance, true);
  assert.deepEqual(
    overview.organizerRoles.map((r) => r.id),
    [organizerId, other],
  );
  for (const bad of [[guildId], [channelId], [messageId], [actor], [other, other]]) {
    assert.equal((await configure(bad)).status, 400);
  }
  assert.equal(await db.attendanceOrganizer.count(), 2);
  member.roles.cache.clear();
  const view = await (await send({ kind: "view", guildId })).json();
  assert.equal(view.guild.canViewAttendance, false);
  assert.equal((await read()).status, 403);
  assert.equal((await add("00123")).status, 403);
  assert.equal((await configure([])).status, 200);
  assert.equal(await db.attendanceOrganizer.count(), 0);
});

test("Organizer-only view is isolated and revoking a role blocks both reads and writes", async (t) => {
  const { data, enable, member, send, read, add, configure, db } = await attendanceSetup(t);
  await enable();
  data.roles[0].permissions = "0";
  const list = async () =>
    (await (await send({ kind: "list", ids: [], others: [guildId, other] })).json()).guilds;
  assert.equal((await list())[0].attendanceOnly, true);
  const view = await send({ kind: "organizerView", guildId });
  assert.deepEqual(await view.json(), { attendanceOnly: { id: guildId, name: "テスト" } });
  assert.equal((await send({ kind: "view", guildId })).status, 403);
  assert.equal((await configure([])).status, 403);
  assert.equal((await send({ kind: "attendance", guildId: other })).status, 403);
  assert.equal((await read()).status, 200);
  assert.equal((await add("12345")).status, 200);
  member.roles.cache.clear();
  assert.deepEqual(await list(), []);
  assert.equal((await read()).status, 403);
  assert.equal((await add("23456")).status, 403);
  assert.equal(await db.attendanceRecord.count(), 1);
});

const snapshot = ({ id, studentNumber, userId }) => ({ id, studentNumber, userId });
test("Roster validates manual input, preserves leading zeros and prevents duplicate and stale writes", async (t) => {
  const { enable, read, add, write, db } = await attendanceSetup(t);
  await enable();
  const { day, timestamp } = japanTime();
  assert.equal((await add("1234")).status, 400);
  assert.equal((await add("12345", messageId)).status, 400);
  assert.equal((await add("12345", channelId)).status, 400);
  const result = await add(" ００１２３ ");
  assert.match(result.headers.get("cache-control"), /no-store/);
  const first = await result.json();
  assert.equal(first.day, day);
  assert.equal(first.rows[0].studentNumber, "00123");
  assert.equal(first.rows[0].method, "manual");
  assert.equal(first.rows[0].userId, null);
  assert.equal(first.rows[0].registeredAt.slice(-6), timestamp.slice(-6));
  assert.equal((await add("00123")).status, 409);
  const second = await (await add("12345", other)).json();
  assert.equal(second.rows[1].serverNickname, "会場係");
  assert.equal(second.rows[1].userId, other);
  assert.doesNotMatch(JSON.stringify(second), /participant|discordName/);
  assert.equal((await add("34567", other)).status, 409);
  const previous = snapshot(first.rows[0]);
  const op = { kind: "edit", previous, newDay: day, studentNumber: "12345", userId: null };
  assert.equal((await write(op)).status, 409);
  const updated = await (await write({ ...op, studentNumber: "00456" })).json();
  assert.equal(updated.rows[0].registeredAt, first.rows[0].registeredAt);
  assert.equal(updated.total, 2);
  assert.equal(updated.unique, 2);
  assert.equal((await write({ kind: "cancel", previous })).status, 412);
  assert.equal((await write({ kind: "cancel", previous: snapshot(updated.rows[0]) })).status, 200);
  assert.equal((await (await read()).json()).rows.length, 1);
  assert.doesNotMatch(JSON.stringify(await db.history.findMany()), /00123|00456|participant/);
});

test("Manual linking stores the profile name and ID when no guild nickname is set", async (t) => {
  const { guild, enable, add, db, write } = await attendanceSetup(t);
  await enable();
  const fetch = guild.members.fetch;
  guild.members.fetch = async (options) => {
    const member = await fetch(options);
    return options.user === other ? { ...member, nickname: null } : member;
  };
  const roster = await (await add("01001", other)).json();
  assert.equal(roster.rows[0].serverNickname, "プロフィール名");
  assert.equal(roster.rows[0].userId, other);
  const op = { kind: "edit", previous: snapshot(roster.rows[0]), newDay: roster.day, studentNumber: "01001" };
  const unlinked = await (await write({ ...op, userId: null })).json();
  assert.equal(unlinked.rows[0].serverNickname, null);
  const linked = await write({ ...op, previous: snapshot(unlinked.rows[0]), userId: other });
  assert.equal(linked.status, 200);
  const record = await db.attendanceRecord.findFirst();
  assert.equal(record.userId, other);
  assert.equal(record.serverNickname, "プロフィール名");
});

test("Attendance uses JST fiscal bounds, counts distinct students and scopes corrections by server and date", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-04-01T15:01:00Z") });
  const { enable, read, write, db } = await attendanceSetup(t);
  await enable();
  const { day, timestamp } = japanTime();
  const start = "2026-04-01";
  const record = {
    guildId,
    day,
    studentNumber: "01234",
    userId: other,
    serverNickname: "example",
    method: "code",
    registeredAt: timestamp,
  };
  await settings(db, other);
  await db.attendanceRecord.createMany({
    data: [record, { ...record, day: "2026-03-31" }, { ...record, guildId: other }],
  });
  const today = await (await read()).json();
  assert.equal(today.start, start);
  assert.equal(today.day, "2026-04-02");
  assert.equal(today.total, 1);
  assert.equal(today.rows.length, 1);
  for (const invalid of ["2026-03-31", "2026-04-03", "2026-02-30"])
    assert.equal((await read(invalid)).status, 400);
  const previous = snapshot(today.rows[0]);
  const edit = { kind: "edit", previous, newDay: start, studentNumber: "01235", userId: other };
  assert.equal((await write(edit, start)).status, 412);
  assert.equal((await write({ ...edit, userId: null })).status, 400);
  assert.equal((await write({ ...edit, newDay: "2026-03-31" })).status, 400);
  const moved = await (await write(edit)).json();
  assert.equal(moved.day, start);
  assert.equal(moved.rows[0].method, "code");
  assert.equal(moved.rows[0].serverNickname, "example");
  assert.equal(moved.rows[0].registeredAt, timestamp);
  const summary = await (await write({ kind: "add", studentNumber: "01235", userId: null })).json();
  assert.equal(summary.total, 2);
  assert.equal(summary.unique, 1);
  const foreign = await db.attendanceRecord.findFirst({ where: { guildId: other } });
  assert.equal((await write({ kind: "cancel", previous: snapshot(foreign) })).status, 412);
  assert.equal(await db.attendanceRecord.count({ where: { guildId: other } }), 1);
});

const { unzipSync, strFromU8 } = require("fflate");
const { excelType } = require("../dashboard/lib/attendance.mjs");

async function exportSetup(t) {
  // UTC March 31, still in the same school year in Japan until 15:00 UTC.
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-03-31T14:59:59Z") });
  const ctx = await attendanceSetup(t);
  const annual = { scope: "annual", year: "2026" };
  const daily = { scope: "daily", day: "2026-04-01" };
  const download = (report) => ctx.send({ kind: "attendanceExport", guildId, report });
  return { ...ctx, annual, daily, download };
}

async function readBook(response) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), excelType);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const xml = (path) => strFromU8(files["xl/" + path + ".xml"]);
  const strings = xml("sharedStrings");
  assert.doesNotMatch(strings, /private-code|10000000000000000[124-9]/);
  return { strings, book: xml("workbook"), sheet: xml("worksheets/sheet1"), xml };
}

test("Daily workbook keeps student numbers and formula-like names as text, without leaking other dates", async (t) => {
  const { enable, db, daily, download } = await exportSetup(t);
  await enable();
  const record = {
    guildId,
    day: daily.day,
    registeredAt: "2026-04-01T23:59:50.000+09:00",
    studentNumber: "00123",
    userId: other,
    serverNickname: "=1+2",
    method: "code",
  };
  await db.attendanceRecord.createMany({
    data: [record, { ...record, day: "2026-04-02", serverNickname: "another-day", userId: messageId }],
  });
  const { strings, book, sheet } = await readBook(await download(daily));
  assert.match(book, /日別出席リスト/);
  assert.doesNotMatch(book, /年度集計/);
  assert.match(strings, /00123/);
  assert.ok(strings.includes(other));
  assert.match(strings, /DiscordアカウントID.*ニックネーム/);
  assert.match(strings, /=1\+2/);
  assert.doesNotMatch(strings, /another-day/);
  assert.doesNotMatch(sheet, /<f[ >]/);
  assert.match(sheet, /<c r="B4"[^>]*t="s"/);
  assert.match(sheet, /<c r="C4"[^>]*t="s"/);
  assert.match(sheet, /<c r="D4"[^>]*t="s"/);
  const serial = Number(sheet.match(/<c r="E4"[^>]*><v>([^<]+)</)[1]);
  assert.equal(Math.round((serial - 25569) * 86400), Date.parse("2026-04-01T23:59:50Z") / 1000);
});

test("Annual workbook isolates guild and fiscal year, including zero-attendance days in the rate", async (t) => {
  const { db, enable, annual, download } = await exportSetup(t);
  await enable();
  await settings(db, other);
  const stamp = "2027-03-31T15:10:24.000+09:00";
  const row = {
    guildId,
    day: "2026-04-01",
    studentNumber: "00321",
    method: "manual",
    registeredAt: stamp,
  };
  await db.attendanceRecord.createMany({
    data: [
      row,
      { ...row, day: "2027-03-31", serverNickname: "latest", userId: other },
      { ...row, day: "2026-03-31", serverNickname: "previous-year" },
      { ...row, day: "2027-04-01", serverNickname: "next-year" },
      { ...row, guildId: other, serverNickname: "other-server", userId: messageId },
    ],
  });
  const code = {
    guildId,
    day: "2026-04-01",
    registeredAt: stamp,
    registeredBy: actor,
    codeMac: "private-code",
  };
  await db.attendanceCode.createMany({
    data: [
      code,
      { ...code, day: "2027-01-02" },
      { ...code, day: "2026-03-31" },
      { ...code, guildId: other, day: "2026-11-30" },
    ],
  });
  const { strings, book, sheet, xml } = await readBook(await download(annual));
  assert.match(book, /年度集計.*出席明細/);
  assert.match(strings, /実人数 1 人/);
  assert.match(strings, /04\/01.*01\/02.*03\/31※/);
  assert.match(strings, /latest/);
  assert.doesNotMatch(strings, /previous-year|next-year|other-server|11\/30/);
  assert.ok(strings.includes(other));
  assert.match(sheet, /<c r="B4"[^>]*t="s"/);
  assert.match(sheet, /<c r="C4"[^>]*t="s"/);
  assert.match(sheet, /<c r="D4"[^>]*><v>2<\/v>/);
  assert.match(sheet, /<c r="E4"[^>]*><v>1<\/v>/);
  assert.match(sheet, /<c r="F4"[^>]*><v>0\.5<\/v>/);
  assert.match(sheet, /<c r="G4".*<c r="I4"/);
  assert.doesNotMatch(sheet, /r="H4"|r="A5"/);
  assert.match(xml("worksheets/sheet2"), /r="A5"/);
  assert.match(xml("styles"), /0\.0%/);
});

test("Empty workbooks and manual-only years have no divide-by-zero or invented rate", async (t) => {
  const { enable, download, annual, daily, add } = await exportSetup(t);
  await enable();
  const empty = await readBook(await download(daily));
  assert.match(empty.strings, /出席 0 人/);
  assert.doesNotMatch(empty.sheet, /r="A4"/);
  assert.equal((await add("00001")).status, 200);
  const { strings, sheet } = await readBook(await download(annual));
  assert.match(strings, /03\/31※/);
  assert.match(strings, /—/);
  assert.match(sheet, /<c r="F4"[^>]*t="s"/);
  assert.doesNotMatch(sheet, /NaN|Infinity|#DIV/);
});

test("Export validates date and scope, rejects non-organizers and checks the role again before delivery", async (t) => {
  const { enable, download, guild, member, annual, daily } = await exportSetup(t);
  assert.equal((await download(daily)).status, 403);
  await enable();
  assert.equal((await download({ ...annual, actor })).status, 400);
  assert.equal((await download({ ...annual, year: "2025" })).status, 400);
  assert.equal((await download({ ...daily, day: "2026-03-31" })).status, 400);
  assert.equal((await download({ ...daily, day: "2027-04-01" })).status, 400);
  const fetchMember = guild.members.fetch;
  let checks = 0;
  guild.members.fetch = async (options) => {
    if (++checks === 2) member.roles.cache.clear();
    return fetchMember(options);
  };
  assert.equal((await download(annual)).status, 403);
  assert.equal(checks, 2);
  assert.equal((await download(daily)).status, 403);
  assert.equal((await download(annual)).status, 429);
});

const { createYearTasks } = require("../bot/attendanceYear");
async function yearSetup(t) {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-03-25T08:59:59Z") });
  const ctx = await attendanceSetup(t);
  const { db, client, member, write } = ctx;
  const sent = [],
    warnings = [];
  member.user = { bot: false };
  member.send = async (payload) => {
    sent.push(payload);
  };
  const move = (instant) => t.mock.timers.setTime(Date.parse(instant));
  const subscribe = (enabled) => write({ kind: "reminder", enabled });
  const tasks = () =>
    createYearTasks(db, client, {
      dashboardOrigin: "https://example.org",
      warn: (message) => warnings.push(message),
    });
  return { ...ctx, sent, warnings, move, subscribe, tasks };
}

test("Reminders default on but require a choice by this server's authenticated organizer", async (t) => {
  const { enable, member, subscribe, write, read, db } = await yearSetup(t);
  assert.equal((await subscribe(true)).status, 403);
  await enable();
  const defaults = await (await read()).json();
  assert.equal(defaults.reminder, true);
  assert.equal(defaults.reminderSaved, false);
  assert.equal(await db.attendanceReminder.count(), 0);
  assert.equal((await write({ kind: "reminder", enabled: true, userId: other })).status, 400);
  assert.equal((await subscribe("true")).status, 400);
  assert.equal((await (await subscribe(true)).json()).reminder, true);
  const accepted = await (await read()).json();
  assert.equal(accepted.reminder, true);
  assert.equal(accepted.reminderSaved, true);
  assert.deepEqual(await db.attendanceReminder.findMany(), [
    { guildId, userId: actor, lastSentDay: null, enabled: true },
  ]);
  await settings(db, other);
  await db.attendanceReminder.create({ data: { guildId: other, userId: actor } });
  assert.equal((await (await subscribe(false)).json()).reminder, false);
  const declined = await (await read()).json();
  assert.equal(declined.reminderSaved, true);
  assert.equal(declined.reminder, false);
  assert.deepEqual(await db.attendanceReminder.findMany({ orderBy: { guildId: "asc" } }), [
    { guildId, userId: actor, lastSentDay: null, enabled: false },
    { guildId: other, userId: actor, lastSentDay: null, enabled: true },
  ]);
  member.roles.cache.clear();
  assert.equal((await subscribe(true)).status, 403);
});

test("March 25 and 31 reminders use 18:00 JST and are deduplicated through restart, overlap and re-enabling", async (t) => {
  const { enable, subscribe, tasks, move, sent, db, warnings, add } = await yearSetup(t);
  await enable();
  await add("01234");
  await subscribe(true);
  const job = tasks();
  await job.tick();
  assert.equal(sent.length, 0);
  move("2027-03-25T09:00:00Z");
  await Promise.all([job.tick(), job.tick(), tasks().tick()]);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].allowedMentions, { parse: [] });
  assert.equal(sent[0].embeds[0].url, "https://example.org/dashboard/" + guildId + "?tab=attendance");
  assert.match(sent[0].embeds[0].title, /2026年度/);
  assert.match(sent[0].embeds[0].description, /2027年4月1日/);
  assert.doesNotMatch(JSON.stringify(sent), /01234|\.xlsx|100000000000000001/);
  assert.equal((await db.attendanceReminder.findFirst()).lastSentDay, "2027-03-25");
  await tasks().tick();
  await subscribe(false);
  await subscribe(true);
  await tasks().tick();
  move("2027-03-31T08:59:59Z");
  await job.tick();
  assert.equal(sent.length, 1);
  move("2027-03-31T09:00:00Z");
  await job.tick();
  await tasks().tick();
  assert.equal(sent.length, 2);
  assert.match(sent[1].embeds[0].title, /最終案内/);
  assert.deepEqual(warnings, []);
});

test("Same-day recovery respects role revocation, opt-outs and missed days", async (t) => {
  const { enable, subscribe, member, move, tasks, sent, client, guild, db } = await yearSetup(t);
  await enable();
  await subscribe(true);
  client.isReady = () => false;
  move("2027-03-25T09:00:00Z");
  await tasks().tick();
  assert.equal(sent.length, 0);
  move("2027-03-25T13:00:00Z");
  client.isReady = () => true;
  await tasks().tick();
  assert.equal(sent.length, 1);
  move("2027-03-31T09:00:00Z");
  member.roles.cache.clear();
  await tasks().tick();
  assert.equal(sent.length, 1);
  await enable();
  move("2028-03-26T12:00:00Z");
  await tasks().tick();
  assert.equal(sent.length, 1);
  move("2028-03-31T09:00:00Z");
  const fetch = guild.members.fetch;
  guild.members.fetch = async (options) => {
    await db.attendanceReminder.updateMany({ where: { guildId, userId: actor }, data: {enabled:false} });
    return fetch(options);
  };
  await tasks().tick();
  assert.equal(sent.length, 1);
});

test("A blocked DM is isolated and does not expose personal details or cause duplicate sends", async (t) => {
  const { enable, subscribe, move, member, db, guild, tasks, sent, warnings } = await yearSetup(t);
  await enable();
  await subscribe(true);
  await db.attendanceReminder.create({ data: { guildId, userId: other } });
  let blocked = 0;
  const deliver = member.send;
  member.send = async () => {
    blocked++;
    throw Object.assign(new Error("private"), { status: 403, code: 50007 });
  };
  guild.members.fetch = async ({ user }) =>
    user === actor ? member : { ...member, id: other, send: deliver };
  move("2027-03-25T09:00:00Z");
  await tasks().tick();
  await tasks().tick();
  assert.equal(blocked, 1);
  assert.equal(sent.length, 1);
  assert.equal(warnings.length, 1);
  assert.doesNotMatch(warnings[0], /private|100000/);
});

test("April 1 JST removes expired attendance in all guilds while keeping current data and settings", async (t) => {
  const { enable, subscribe, move, db, client, tasks, sent } = await yearSetup(t);
  await enable();
  await subscribe(true);
  await settings(db, other);
  await db.attendancePanel.create({ data: { guildId, channelId, messageId } });
  await db.gradeRole.create({ data: { guildId, grade: "012", roleId: other } });
  const stamp = "2027-04-01T00:00:00.000+09:00";
  for (const id of [guildId, other]) {
    for (const day of ["2027-03-31", "2027-04-01"]) {
      const key = { guildId: id, day };
      await db.attendanceRecord.create({
        data: { ...key, studentNumber: "00101", registeredAt: stamp, method: "manual" },
      });
      await db.attendanceCode.create({
        data: { ...key, codeMac: "sample", registeredAt: stamp, registeredBy: actor },
      });
      await db.attendanceAttempt.create({ data: { ...key, userId: actor, failures: 3 } });
    }
  }
  const config = () =>
    Promise.all([
      db.guild.findMany(),
      db.attendanceOrganizer.findMany(),
      db.attendancePanel.findMany(),
      db.attendanceReminder.findMany(),
      db.gradeRole.findMany(),
      db.history.findMany(),
    ]);
  const before = await config();
  const tables = [db.attendanceCode, db.attendanceRecord, db.attendanceAttempt];
  const job = tasks();
  client.isReady = () => false;
  move("2027-03-31T14:59:59.999Z");
  await job.tick();
  for (const table of tables) assert.equal(await table.count(), 4);
  move("2027-03-31T15:00:00.000Z");
  await job.tick();
  for (const table of tables) {
    assert.equal(await table.count(), 2);
    assert.equal(await table.count({ where: { day: "2027-04-01" } }), 2);
  }
  await tasks().tick();
  assert.deepEqual(await config(), before);
  assert.equal(sent.length, 0);
});

test("A late restart purges older years and retries an interrupted cleanup atomically", async (t) => {
  const { enable, add, move, db, tasks, warnings, sent } = await yearSetup(t);
  await enable();
  await add("00102");
  await db.attendanceCode.create({
    data: {
      guildId,
      day: "2027-03-25",
      codeMac: "test",
      registeredBy: actor,
      registeredAt: "2027-03-25T17:59:59.000+09:00",
    },
  });
  move("2029-04-02T08:00:00Z");
  const job = tasks();
  await keeper.execute(
    "CREATE TRIGGER refuse_cleanup BEFORE DELETE ON AttendanceCode BEGIN SELECT RAISE(ABORT, 'test'); END",
  );
  try {
    await job.tick();
    assert.equal(warnings.length, 1);
    assert.equal(await db.attendanceRecord.count(), 1);
    assert.equal(await db.attendanceCode.count(), 1);
  } finally {
    await keeper.execute("DROP TRIGGER refuse_cleanup");
  }
  await job.tick();
  assert.equal(await db.attendanceRecord.count(), 0);
  assert.equal(await db.attendanceCode.count(), 0);
  assert.equal(sent.length, 0);
});

test("The scheduler aligns to the next minute, runs once and stops cleanly", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: new Date("2027-03-25T08:59:59.900Z") });
  const calls = [];
  const table = { deleteMany: () => Promise.resolve() };
  const db = {
    attendanceRecord: table,
    attendanceCode: table,
    attendanceAttempt: table,
    $transaction: (tasks) => Promise.all(tasks),
    attendanceReminder: {
      findMany: async () => {
        calls.push(japanTime().timestamp);
        return [];
      },
    },
  };
  const job = createYearTasks(db, { isReady: () => true });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  job.start();
  job.start();
  await settle();
  t.mock.timers.tick(99);
  await settle();
  assert.deepEqual(calls, []);
  t.mock.timers.tick(1);
  await settle();
  assert.deepEqual(calls, ["2027-03-25T18:00:00.000+09:00"]);
  job.stop();
  t.mock.timers.tick(60000);
  await settle();
  assert.equal(calls.length, 1);
});

test("An unsaved default never sends a DM and an explicit off persists through the next year", async (t) => {
  const { enable, subscribe, move, sent, tasks, db, read } = await yearSetup(t);
  await enable();
  assert.equal((await (await read()).json()).reminder, true);
  move("2027-03-25T09:00:00Z");
  await tasks().tick();
  assert.equal(sent.length, 0);
  assert.equal(await db.attendanceReminder.count(), 0);
  assert.equal((await subscribe(false)).status, 200);
  move("2027-03-31T09:00:00Z");
  await tasks().tick();
  move("2028-03-25T09:00:00Z");
  await tasks().tick();
  assert.equal(sent.length, 0);
  assert.equal((await (await read()).json()).reminder, false);
  assert.equal((await subscribe(true)).status, 200);
  await tasks().tick();
  assert.equal(sent.length, 0);
  move("2028-03-31T09:00:00Z");
  await tasks().tick();
  assert.equal(sent.length, 1);
});

test("Annual summary keeps the latest linked ID and nickname together, even when the nickname was removed", async (t) => {
  const { enable, db, annual, download, read } = await exportSetup(t);
  await enable();
  const row = {
    guildId, studentNumber: "00009", method: "manual", registeredAt: "2026-10-01T12:00:00.000+09:00",
  };
  const newestId = "1234567890123456789";
  await db.attendanceRecord.createMany({ data: [
    { ...row, day: "2026-04-01", userId: other, serverNickname: "前の名前" },
    { ...row, day: "2026-05-01", userId: newestId, serverNickname: "" },
    { ...row, day: "2026-06-01" },
    { ...row, day: "2026-07-01", studentNumber: "00010", userId: other },
  ] });
  await keeper.execute("UPDATE AttendanceRecord SET discordName = 'old_username' WHERE studentNumber = '00010'");
  const legacy = await (await read("2026-07-01")).json();
  assert.equal(legacy.rows[0].serverNickname, null);
  assert.doesNotMatch(JSON.stringify(legacy), /old_username|discordName/);
  const { strings, sheet } = await readBook(await download(annual));
  const values = Array.from(strings.matchAll(/<si><t[^>]*>(.*?)<\/t><\/si>/g), (m) => m[1]);
  const cell = (ref) => values[Number(sheet.match(new RegExp('<c r="' + ref + '"[^>]*><v>([0-9]+)</v>'))[1])];
  assert.equal(cell("B4"), newestId);
  assert.equal(cell("C4"), "未設定");
  assert.equal(cell("C5"), "未取得");
  assert.doesNotMatch(strings, /old_username/);
});
