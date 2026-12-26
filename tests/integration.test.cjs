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
