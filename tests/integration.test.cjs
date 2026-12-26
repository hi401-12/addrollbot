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
let keeper;
test.before(async () => {
  keeper = createClient({ url: testUrl });
  const sql = readFileSync("prisma/migrations/202612190001_init/migration.sql", "utf8");
  await keeper.executeMultiple(sql);
  await keeper.executeMultiple(readFileSync("prisma/migrations/202612260001_attendance/migration.sql", "utf8"));
});
test.after(() => keeper?.close());

async function database(t) {
  // このファイルのテストは順番に実行し、毎回テスト用の行だけを初期化する。
  await keeper.executeMultiple(`
    DELETE FROM "AttendanceOrganizer";
    DELETE FROM "AttendanceRecord";
    DELETE FROM "AttendanceCode";
    DELETE FROM "Panel";
    DELETE FROM "GradeRole";
    DELETE FROM "History";
    DELETE FROM "Guild";
    DELETE FROM sqlite_sequence WHERE name = 'History';
  `);
  const db = openDb(testUrl);
  t.after(() => db.$disconnect());
  return db;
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
    if (user === other) return { id: user, user: { username: "participant", bot: false } };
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
  assert.equal(second.rows[1].discordName, "participant");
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
    discordName: "example",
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
  assert.doesNotMatch(strings, /private-code|10000000000000000[1-9]/);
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
    discordName: "=1+2",
    method: "code",
  };
  await db.attendanceRecord.createMany({
    data: [record, { ...record, day: "2026-04-02", discordName: "another-day" }],
  });
  const { strings, book, sheet } = await readBook(await download(daily));
  assert.match(book, /日別出席リスト/);
  assert.doesNotMatch(book, /年度集計/);
  assert.match(strings, /00123/);
  assert.match(strings, /=1\+2/);
  assert.doesNotMatch(strings, /another-day/);
  assert.doesNotMatch(sheet, /<f[ >]/);
  assert.match(sheet, /<c r="B4"[^>]*t="s"/);
  assert.match(sheet, /<c r="C4"[^>]*t="s"/);
  const serial = Number(sheet.match(/<c r="D4"[^>]*><v>([^<]+)</)[1]);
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
      { ...row, day: "2027-03-31", discordName: "latest", userId: other },
      { ...row, day: "2026-03-31", discordName: "previous-year" },
      { ...row, day: "2027-04-01", discordName: "next-year" },
      { ...row, guildId: other, discordName: "other-server" },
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
  assert.match(sheet, /<c r="C4"[^>]*><v>2<\/v>/);
  assert.match(sheet, /<c r="D4"[^>]*><v>1<\/v>/);
  assert.match(sheet, /<c r="E4"[^>]*><v>0\.5<\/v>/);
  assert.match(sheet, /<c r="F4".*<c r="H4"/);
  assert.doesNotMatch(sheet, /r="G4"|r="A5"/);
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
  assert.match(sheet, /<c r="E4"[^>]*t="s"/);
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
