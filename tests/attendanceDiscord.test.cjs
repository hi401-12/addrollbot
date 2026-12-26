const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { createClient } = require("@libsql/client");
const { ApplicationCommandManager, ChannelType, MessageFlags, MessageFlagsBitField } = require("discord.js");
const { openDb, settings } = require("../bot/db");
const { commandDefinitions } = require("../bot/register");
const { listener } = require("../events/interactionCreate");
const { openId, formId } = require("../utils/createAttendancePanel");

const guildId = "111111111111111111";
const organizer = "222222222222222222";
const student = "333333333333333333";
const roleId = "444444444444444444";
const me = { id: "555555555555555555", bot: true };
const first = "666666666666666666";
const second = "777777777777777777";
const url = "file::memory:?cache=shared";
// Tests in this file run serially. Reset rows per case, but avoid repeatedly
// creating and disposing native SQLite adapters during a Windows test run.
const suiteDb = openDb(url);
let keeper;

test.before(async () => {
  keeper = createClient({ url });
  for (const name of ["202612190001_init", "202612260001_attendance", "202612260002_reminder_preference", "202612260003_attendance_nickname"]) {
    await keeper.executeMultiple(readFileSync("prisma/migrations/" + name + "/migration.sql", "utf8"));
  }
});
test.after(async () => {
  try {
    await suiteDb.$disconnect();
  } finally {
    keeper?.close();
  }
});

async function setup(t) {
  await keeper.executeMultiple([
    "AttendanceReminder", "AttendanceCode", "AttendancePanel", "AttendanceOrganizer", "AttendanceRecord",
    "AttendanceAttempt", "GradeRole", "Guild", "History",
  ].map((name) => "DELETE FROM " + name + ";").join("\n"));
  const db = suiteDb;
  await settings(db, guildId);
  await db.attendanceOrganizer.create({ data: { guildId, roleId } });
  const roles = new Map([[roleId, { id: roleId, name: "主催者" }]]);
  const member = { id: organizer, roles: { cache: new Set([roleId]) } };
  const posted = [];
  const channels = new Map([first, second].map((id) => [id, {
    id, guildId, type: ChannelType.GuildText,
    permissionsFor: () => ({ has: () => true }),
    messages: { fetch: async ({ message }) => posted.find((m) => m.id === message && m.channelId === id) },
    async send(data) {
      const message = {
        id: String(810000000000000000n + BigInt(posted.length)),
        author: me, channelId: id, data,
        components: data.components.map((row) => ({ components: row.toJSON().components.map((c) => ({
          customId: c.custom_id,
        })) })),
        async delete() { this.deleted = true; },
      };
      posted.push(message);
      return message;
    },
  }]));
  const guild = {
    id: guildId, ownerId: student, available: true,
    channels: { fetch: async (id) => channels.get(id) },
    roles: { fetch: async () => roles },
    members: {
      fetch: async ({ user, force }) => {
        if (!force) throw Error("must bypass cache");
        return user === organizer ? member : { id: user, roles: { cache: new Set() } };
      },
      fetchMe: async () => me,
    },
  };
  const now = new Date("2026-12-26T08:30:00Z");
  const opts = { secret: randomBytes(32).toString("hex"), now: () => now };
  let handle = listener(db, opts);
  function restart() { handle = listener(db, opts); }
  async function invoke(type, actor, extra) {
    const calls = [];
    const i = {
      guildId, guild, client: { user: me }, createdAt: now, user: { id: actor, username: "sample", globalName: "プロフィール名" },
      member: { nickname: "会場の名前", displayName: "global-name" },
      inCachedGuild: () => true,
      isChatInputCommand: () => type === "command",
      isButton: () => type === "button",
      isModalSubmit: () => type === "form",
      isStringSelectMenu: () => false,
      async deferReply(payload) { calls.push(["defer", payload]); this.deferred = true; },
      async deferUpdate() { calls.push(["update"]); this.deferred = true; },
      async editReply(payload) { calls.push(["edit", payload]); this.replied = true; },
      async reply(payload) { calls.push(["reply", payload]); this.replied = true; },
      async showModal(modal) { calls.push(["modal", modal.toJSON()]); this.replied = true; },
      ...extra,
    };
    await handle(i);
    const [kind, payload] = calls[0];
    if (kind === "modal") {
      assert.equal(calls.length, 1);
      return payload;
    }
    if (kind === "update") assert.ok(i.message.flags.has(MessageFlags.Ephemeral));
    else assert.equal(payload.flags, MessageFlags.Ephemeral);
    if (kind === "reply") assert.equal(calls.length, 1);
    else assert.deepEqual(calls.map(([k]) => k), [kind, "edit"]);
    const reply = calls.at(-1)[1];
    assert.deepEqual(reply.allowedMentions, { parse: [] });
    return reply;
  }
  const command = (sub, value = null, who = organizer) => invoke("command", who, {
    commandName: "attendance",
    options: {
      getSubcommand: () => sub,
      getChannel: (key) => key === "チャンネル" && channels.get(value),
      getString: (key) => key === "コード" ? value : null,
      getUser: (key) => key === "ユーザー" && { id: value },
      getMember: (key) => key === "ユーザー" && value === student ? { id: student } : null,
    },
  });
  const click = (message) => invoke("button", student, {
    message, customId: openId, channelId: message.channelId,
  });
  const submit = (message, code, extra = {}) => invoke("form", student, {
    message, channelId: message.channelId, customId: formId,
    fields: { getTextInputValue: (key) => ({ student: "０１２３４", code })[key] },
    ...extra,
  });
  const confirm = (prompt, index = 0, who = organizer) => invoke("button", who, {
    customId: prompt.components[0].toJSON().components[index].custom_id,
    message: { author: me, flags: new MessageFlagsBitField(MessageFlags.Ephemeral) },
  });
  return { db, guild, command, click, submit, confirm, channels, member, roles, posted, restart };
}

test("Both registration paths use the same three attendance options and preserve leading zeros", () => {
  const raw = commandDefinitions().find((c) => c.name === "attendance");
  const global = ApplicationCommandManager.transformCommand(raw);
  for (const c of [raw, global]) {
    assert.deepEqual(c.options.map((s) => s.name), ["panel", "code", "unlock"]);
    const [channel, code, user] = c.options.map((s) => s.options[0]);
    assert.deepEqual(channel.channel_types, [ChannelType.GuildText]);
    assert.equal(channel.required, true);
    assert.equal(code.type, 3);
    assert.equal(code.required, false);
    assert.equal(user.type, 6);
    assert.equal(user.required, true);
  }
});

test("An owner without the organizer role cannot run any attendance subcommand", async (t) => {
  const { db, command, posted } = await setup(t);
  for (const sub of ["panel", "code", "unlock"]) {
    const result = await command(sub, sub === "panel" ? first : student, student);
    assert.match(result.content, /主催者ロール/);
  }
  assert.equal(posted.length, 0);
  assert.equal(await db.attendanceCode.count(), 0);
  await db.attendanceOrganizer.deleteMany();
  assert.match((await command("code")).content, /未設定/);
});

test("Multiple roles are supported, but everyone and self-assignable roles are denied", async (t) => {
  const { db, command, roles, member } = await setup(t);
  const extra = "900000000000000002";
  await db.attendanceOrganizer.create({ data: { guildId, roleId: extra } });
  roles.set(extra, { id: extra, name: "会計" });
  member.roles.cache = new Set([extra]);
  assert.match((await command("code", "000123")).content, /000123/);
  roles.get(extra).name = "123回生";
  assert.match((await command("code")).content, /主催者ロール/);
  roles.get(extra).name = "変更後";
  await db.gradeRole.create({ data: { guildId, grade: "123", roleId: extra } });
  assert.match((await command("code")).content, /主催者ロール/);
  roles.set(guildId, { id: guildId, name: "@everyone" });
  await db.attendanceOrganizer.create({ data: { guildId, roleId: guildId } });
  member.roles.cache = new Set([guildId]);
  assert.match((await command("code")).content, /主催者ロール/);
});

test("Manual and generated codes are private, usable via the persistent button and absent from logs", async (t) => {
  const { db, command, click, submit, posted, restart } = await setup(t);
  await command("panel", first);
  const panel = posted[0];
  assert.equal(panel.components[0].components[0].customId, openId);
  assert.match(JSON.stringify(panel.data), /出席する/);
  assert.equal((await submit(panel, "123456")).content, "本日の出席コードは登録されていません");
  assert.match((await command("code", "　０００１２３ ")).content, /## 000123/);
  assert.match((await command("code", "abc")).content, /6桁/);
  const generated = (await command("code")).content.match(/## ([0-9]{6})\n/)[1];
  restart();
  const form = await click(panel);
  assert.equal(form.custom_id, formId);
  assert.deepEqual(form.components.map((c) => c.component.custom_id), ["student", "code"]);
  assert.equal((await submit(panel, generated)).content, "出席を受け付けました");
  const row = await db.attendanceRecord.findFirst();
  assert.equal(row.userId, student);
  assert.equal(row.studentNumber, "01234");
  assert.equal(row.serverNickname, "会場の名前");
  assert.equal((await keeper.execute("SELECT discordName FROM AttendanceRecord")).rows[0][0], null);
  assert.equal(posted.length, 1);
  const publicText = JSON.stringify(panel.data, (_, v) => typeof v === "number" ? undefined : v);
  assert.doesNotMatch(publicText, /[0-9]{5}/);
  assert.equal(await db.history.count(), 0);
});

test("Three failed submissions block check-in until the organizer unlocks the member", async (t) => {
  const { command, submit, posted } = await setup(t);
  await command("panel", first);
  await command("code", "123456");
  for (const expected of [/残り2回/, /残り1回/, /主催者/]) {
    assert.match((await submit(posted[0], "000000")).content, expected);
  }
  assert.match((await command("unlock", student, student)).content, /主催者ロール/);
  assert.match((await submit(posted[0], "123456")).content, /主催者/);
  assert.match((await command("unlock", student)).content, /解除しました/);
  assert.match((await submit(posted[0], "123456")).content, /受け付けました/);
});

test("Panel move requires matching actor, fresh roles and an explicit confirmation", async (t) => {
  const { command, confirm, member, posted, db } = await setup(t);
  await command("panel", first);
  const request = await command("panel", second);
  assert.equal(posted.length, 1);
  assert.match(request.content, /移設/);
  assert.match((await confirm(request, 0, student)).content, /無効/);
  assert.match((await confirm(request, 1)).content, /取り消し/);
  assert.match((await confirm(request)).content, /無効/);
  const newRequest = await command("panel", second);
  member.roles.cache.clear();
  assert.match((await confirm(newRequest)).content, /主催者ロール/);
  assert.equal(posted.length, 1);
  assert.equal((await db.attendancePanel.findFirst()).channelId, first);
  assert.ok(!posted[0].deleted);
});

test("Confirmed move retires old buttons, open forms and stale confirmations, keeping records", async (t) => {
  const { command, confirm, click, submit, db, posted } = await setup(t);
  await command("panel", first);
  const old = posted[0];
  await command("code", "000123");
  assert.equal((await click(old)).custom_id, formId);
  await db.attendanceRecord.create({ data: {
    guildId, day: "2026-12-26", studentNumber: "44444", method: "manual",
    registeredAt: "2026-12-26T16:00:00.000+09:00",
  } });
  const request = await command("panel", second);
  const stale = await command("panel", second);
  assert.match((await confirm(request)).content, /設置しました/);
  assert.match((await confirm(stale)).content, /変更されました/);
  assert.equal(old.deleted, true);
  assert.equal(posted.length, 2);
  assert.equal((await db.attendancePanel.findFirst()).messageId, posted[1].id);
  assert.equal(await db.attendancePanel.count(), 1);
  assert.match((await click(old)).content, /無効/);
  assert.match((await submit(old, "000123")).content, /無効/);
  assert.match((await submit(posted[1], "000123", { channelId: first })).content, /無効/);
  assert.equal((await submit(posted[1], "000123")).content, "出席を受け付けました");
  assert.equal(await db.attendanceRecord.count(), 2);
});

test("Missing send permissions or failed posting never removes the working panel", async (t) => {
  const { command, confirm, channels, posted, click } = await setup(t);
  await command("panel", first);
  const request = await command("panel", second);
  const dest = channels.get(second);
  dest.permissionsFor = () => ({ has: () => false });
  assert.match((await confirm(request)).content, /権限/);
  dest.permissionsFor = () => ({ has: () => true });
  dest.send = async () => { throw Error("unavailable"); };
  const retry = await command("panel", second);
  t.mock.method(console, "error", () => {});
  assert.match((await confirm(retry)).content, /完了できません/);
  assert.equal(posted.length, 1);
  assert.ok(!posted[0].deleted);
  assert.equal((await click(posted[0])).custom_id, formId);
});

test("If Discord cannot delete the previous panel it is disabled and the organizer is warned", async (t) => {
  const { command, confirm, posted, click } = await setup(t);
  await command("panel", first);
  posted[0].delete = async () => { throw Error("permissions"); };
  const request = await command("panel", first);
  assert.match(request.content, /設置し直し/);
  assert.match((await confirm(request)).content, /手動で削除/);
  assert.match((await click(posted[0])).content, /無効/);
  assert.equal((await click(posted[1])).custom_id, formId);
});

test("Confirmation expires in five minutes and never survives a process restart", async (t) => {
  const { command, confirm, posted, restart } = await setup(t);
  await command("panel", first);
  const req = await command("panel", second);
  const now = Date.now();
  const clock = t.mock.method(Date, "now", () => now + 300001);
  assert.match((await confirm(req)).content, /期限/);
  clock.mock.restore();
  const another = await command("panel", second);
  restart();
  assert.match((await confirm(another)).content, /無効/);
  assert.equal(posted.length, 1);
});

test("The submission timestamp decides the day even when the form was opened before midnight", async (t) => {
  const { command, click, submit, posted, db } = await setup(t);
  await command("panel", first);
  await command("code", "123456");
  await click(posted[0]);
  const afterMidnight = new Date("2026-12-26T15:00:00Z");
  const result = await submit(posted[0], "123456", { createdAt: afterMidnight });
  assert.match(result.content, /登録されていません/);
  assert.equal(await db.attendanceRecord.count(), 0);
});

test("Private organizer controls can grant DM permission without visiting the dashboard", async (t) => {
  const { db, command, confirm, restart, posted } = await setup(t);
  const prompt = await command("panel", first);
  assert.match(prompt.content, /DM通知/);
  assert.doesNotMatch(JSON.stringify(posted[0].data), /DM通知|attendance:reminder/);
  const code = await command("code", "000123");
  assert.match(code.content, /## 000123/);
  assert.equal(await db.attendanceReminder.count(), 0);
  assert.match((await confirm(prompt, 0, student)).content, /無効/);
  assert.equal(await db.attendanceReminder.count(), 0);
  restart();
  assert.match((await confirm(code)).content, /オンにしました/);
  const pref = await db.attendanceReminder.findFirst();
  assert.equal(pref.userId, organizer);
  assert.equal(pref.enabled, true);
  assert.match((await confirm(prompt, 1)).content, /設定済み/);
  assert.equal((await db.attendanceReminder.findFirst()).enabled, true);
  assert.doesNotMatch((await command("code")).content, /DM通知/);
});

test("Reminder buttons recheck roles and an older prompt cannot reactivate an opt-out", async (t) => {
  const { db, command, confirm, member, restart } = await setup(t);
  const prompt = await command("code");
  member.roles.cache.clear();
  assert.match((await confirm(prompt)).content, /主催者ロール/);
  assert.equal(await db.attendanceReminder.count(), 0);
  member.roles.cache.add(roleId);
  assert.match((await confirm(prompt, 1)).content, /オフにしました/);
  restart();
  assert.match((await confirm(prompt, 0)).content, /設定済み/);
  assert.equal((await db.attendanceReminder.findFirst()).enabled, false);
  assert.doesNotMatch((await command("code")).content, /DM通知/);
});

test("An organizer can confirm in Discord, export check-ins, receive a reminder and opt out before rollover", async (t) => {
  const { attendanceDashboard } = require("../bot/attendanceDashboard");
  const { exportAttendance } = require("../bot/attendanceExport");
  const { createYearTasks } = require("../bot/attendanceYear");
  const { unzipSync, strFromU8 } = require("fflate");
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T08:30:00Z") });
  const { db, guild, command, confirm, posted, submit, member, restart } = await setup(t);
  const client = { isReady: () => true, guilds: { cache: new Map([[guildId, guild]]) } };
  const inbox = [];
  member.user = { bot: false };
  member.send = async (payload) => inbox.push(payload);
  const overview = (op) => attendanceDashboard(db, guild, { actor: organizer, op });
  const initial = await overview();
  assert.equal(initial.reminder, true);
  assert.equal(initial.reminderSaved, false);
  await command("panel", first);
  const prompt = await command("code", "792468");
  await confirm(prompt);
  restart();
  assert.equal((await submit(posted[0], "792468")).content, "出席を受け付けました");
  assert.match((await submit(posted[0], "792468")).content, /すでに/);
  const view = await overview();
  assert.equal(view.reminderSaved, true);
  assert.equal(view.reminder, true);
  assert.equal(view.total, 1);
  assert.equal(view.rows[0].studentNumber, "01234");
  const bytes = await exportAttendance(db, guild, {
    actor: organizer, report: { scope: "annual", year: "2026" },
  });
  const cells = strFromU8(unzipSync(bytes)["xl/sharedStrings.xml"]);
  assert.match(cells, /01234/);
  assert.doesNotMatch(cells, /792468/);
  const job = createYearTasks(db, client, { dashboardOrigin: "https://example.org" });
  t.mock.timers.setTime(Date.parse("2027-03-25T09:00:00Z"));
  await job.tick();
  assert.equal(inbox.length, 1);
  assert.doesNotMatch(JSON.stringify(inbox), /01234|792468|sample/);
  await overview({ kind: "reminder", enabled: false });
  t.mock.timers.setTime(Date.parse("2027-03-31T09:00:00Z"));
  await job.tick();
  assert.equal(inbox.length, 1);
  assert.equal((await overview()).total, 1);
  t.mock.timers.setTime(Date.parse("2027-03-31T15:00:00Z"));
  await job.tick();
  assert.equal(await db.attendanceRecord.count(), 0);
  assert.equal(await db.attendanceCode.count(), 0);
  assert.equal(await db.attendancePanel.count(), 1);
  assert.equal((await overview()).reminder, false);
  assert.equal((await overview()).reminderSaved, true);
});

test("Check-in falls back to the Discord profile name when the guild nickname is absent", async (t) => {
  const { db, command, posted, submit } = await setup(t);
  await command("panel", first);
  await command("code", "012345");
  const result = await submit(posted[0], "012345", { member: { nickname: null, displayName: "global" } });
  assert.match(result.content, /受け付けました/);
  const row = await db.attendanceRecord.findFirst();
  assert.equal(row.userId, student);
  assert.equal(row.serverNickname, "プロフィール名");
  assert.doesNotMatch(JSON.stringify(row), /sample/);
});

test("When both nicknames are absent, keep the ID without copying the username", async (t) => {
  const { db, command, posted, submit } = await setup(t);
  await command("panel", first);
  await command("code", "012345");
  const result = await submit(posted[0], "012345", {
    member: { nickname: null, displayName: "sample" },
    user: { id: student, globalName: null, username: "sample" },
  });
  assert.match(result.content, /受け付けました/);
  const row = await db.attendanceRecord.findFirst();
  assert.equal(row.userId, student);
  assert.equal(row.serverNickname, "");
  assert.doesNotMatch(JSON.stringify(row), /sample/);
});
