const { botName } = require("../dashboard/lib/brand.mjs");
const { MessageFlags, PermissionFlagsBits: P } = require("discord.js");
const { menu } = require("../utils/createRoleMenu");
const { settings, record } = require("../bot/db");
const { attendanceListener, isAttendance } = require("./attendance");
const { commands, answer } = require("../bot/commands");
const { Problem, check, safeRole, lock, limiter } = require("../bot/common");

// Keep panel interactions and any new administrative commands private by default.
const publicCommands = new Set(["ping", "help", "serverinfo"]);

async function assign(db, guild, actor, grade) {
  check(/^\d{3}$/.test(grade), "数字を選び直してください。");
  const guildId = guild.id;
  const member = await guild.members.fetch({ user: actor, force: true });
  const me = await guild.members.fetchMe({ force: true });
  check(me.permissions.has(P.ManageRoles), "Bot にロール管理権限がありません。");
  const roles = await guild.roles.fetch();
  const registered = await db.gradeRole.findMany({ where: { guildId } });
  const current = registered.find((r) => r.grade === grade);
  const name = grade + "回生";
  let target = current && roles.get(current.roleId);
  const old = registered.filter((r) => r.grade !== grade && member.roles.cache.has(r.roleId));
  check(
    old.every((r) => {
      const role = roles.get(r.roleId);
      return safeRole(role) && role.name === r.grade + "回生";
    }),
    "以前のロールを変更できません。管理者に連絡してください。",
  );
  if (!target) {
    check(!roles.some((r) => r.name === name), "この回生の既存ロールは管理者の登録が必要です。");
    target = await guild.roles.create({ name, permissions: [], reason: `${botName} 学年選択` });
    await db.gradeRole.upsert({
      where: { guildId_grade: { guildId, grade } },
      create: { guildId, grade, roleId: target.id },
      update: { roleId: target.id },
    });
  }
  check(safeRole(target) && target.name === name, "ロールの権限と位置を管理者に確認してください。");
  const added = !member.roles.cache.has(target.id);
  if (added) await member.roles.add(target.id);
  try {
    for (const row of old) await member.roles.remove(row.roleId);
  } catch (err) {
    if (added) await member.roles.remove(target.id).catch(() => {});
    throw err;
  }
  await record(db, guildId, actor, name + " を選択");
  return name + " を付与しました。";
}

function listener(db, attendanceOptions) {
  const attendance = attendanceListener(db, attendanceOptions);
  const selections = new Map();
  const allowed = limiter(30, 60000);
  const confirms = limiter(5, 60000);
  return async (interaction) => {
    const i = interaction;
    if (!i.inCachedGuild() || i.user.bot) return;
    if (isAttendance(i)) return attendance(i);
    const actor = i.user.id;
    const guildId = i.guildId;
    const command = i.isChatInputCommand() && Object.hasOwn(commands, i.commandName);
    const visibility = command && publicCommands.has(i.commandName) ? {} : { flags: MessageFlags.Ephemeral };
    const reply = (content) => i.editReply({ content, allowedMentions: { parse: [] } });
    try {
      const digit = i.isStringSelectMenu() && /^digit[123](?:_\d+)?$/.test(i.customId);
      const confirm = i.isButton() && i.customId === "confirm";
      if (!command && !digit && !confirm) return;
      if (!allowed(actor) || (confirm && !confirms(actor))) {
        return await i.reply({
          content: "少し待ってから操作してください。",
          ...visibility,
        });
      }
      if (digit) await i.deferUpdate();
      else await i.deferReply(visibility);
      if (command) {
        const config = await settings(db, guildId);
        const ok = config[i.commandName];
        await record(db, guildId, actor, "/" + i.commandName + (ok ? " を実行" : " は無効"));
        return await reply(ok ? answer(i.commandName, i.guild, config) : "このコマンドは無効です。");
      }
      const key = [guildId, i.message.id, actor].join(":");
      const panel = () =>
        db.panel.findFirst({
          where: {
            guildId,
            messageId: i.message.id,
            channelId: i.channelId,
            guild: { enabled: true },
          },
        });
      if (!(await panel())) {
        selections.delete(key);
        const content = "パネルが無効または未登録です。管理者に連絡してください。";
        if (digit) return await i.followUp({ content, flags: MessageFlags.Ephemeral });
        return await reply(content);
      }
      const now = Date.now();
      for (const [k, value] of selections) if (value.until <= now) selections.delete(k);
      if (digit) {
        if (!/^[0-9]$/.test(i.values[0])) return;
        let selection = selections.get(key);
        if (!selection) selection = { digits: ["", "", ""], until: now + 300000 };
        selection.digits[Number(i.customId[5]) - 1] = i.values[0];
        if (selections.size >= 10000) selections.delete(selections.keys().next().value);
        selections.set(key, selection);
        return;
      }
      const grade = selections.get(key)?.digits.join("");
      check(grade?.length === 3, "5分以内に3桁すべてを選択してください。");
      const result = await lock(guildId, async () => {
        const active = await panel();
        check(active, "このパネルは無効です。");
        const text = await assign(db, i.guild, actor, grade);
        await i.message.edit(menu(JSON.parse(active.design))).catch(() => {});
        return text;
      });
      selections.delete(key);
      await reply(result);
    } catch (err) {
      const content =
        err instanceof Problem ? err.message : "操作に失敗しました。Bot の権限を確認してください。";
      if (!(err instanceof Problem)) console.error("Discord operation", err.name, err.code || err.status);
      if (i.deferred && !i.replied && (command || i.isButton())) await reply(content).catch(() => {});
      else if (i.deferred || i.replied)
        await i.followUp({ content, ...visibility }).catch(() => {});
      else await i.reply({ content, ...visibility }).catch(() => {});
    }
  };
}
module.exports = { listener, assign };
