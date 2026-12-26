const { Routes, PermissionFlagsBits: P, ChannelType } = require("discord.js");
const { menu, isPanel } = require("../utils/createRoleMenu");
const { check, lock, canPost, safeRole } = require("./common");
const { eligibleOrganizer } = require("./attendanceAdmin");
const { record, settings } = require("./db");

async function authorize(client, guildId, actor) {
  const guild = client.guilds.cache.get(guildId);
  check(guild?.available, "Bot が参加しているサーバーを選択してください。", 403);
  const data = await client.rest.get(Routes.guild(guildId), {
    query: new URLSearchParams({ with_counts: "true" }),
  });
  const member = await guild.members.fetch({ user: actor, force: true });
  const roles = new Set([guildId, ...member.roles.cache.keys()]);
  const allowed =
    data.owner_id === actor ||
    data.roles.some(
      (r) => roles.has(r.id) && (BigInt(r.permissions) & (P.Administrator | P.ManageGuild)) !== 0n,
    );
  check(allowed, "サーバー管理権限が必要です。", 403);
  return { guild, data, actor, member };
}

async function overview(db, { guild, data, member }) {
  const config = await settings(db, guild.id);
  const where = { guildId: guild.id };
  const [panels, history, roles, organizers] = await Promise.all([
    db.panel.findMany({ where, orderBy: { channelId: "asc" } }),
    db.history.findMany({ where, orderBy: { id: "desc" }, take: 50 }),
    db.gradeRole.findMany({ where }),
    db.attendanceOrganizer.findMany({ where, select: { roleId: true } }),
  ]);
  const me = guild.members.me;
  const channels = guild.channels.cache
    .filter((c) => c.type === ChannelType.GuildText && c.permissionsFor(member)?.has(P.ViewChannel))
    .sort((a, b) => a.rawPosition - b.rawPosition)
    .map((c) => ({
      id: c.id,
      name: c.name,
      canPost: Boolean(me && canPost(c, me) && c.permissionsFor(member)?.has(P.SendMessages)),
    }));
  const byId = new Set([...roles, ...organizers].map((r) => r.roleId));
  const grades = new Set(roles.map((r) => r.roleId));
  const selected = new Set(organizers.map((r) => r.roleId));
  const organizerRoles = data.roles
    .filter((r) => eligibleOrganizer(r, guild.id, grades))
    .map((r) => ({ id: r.id, name: r.name, selected: selected.has(r.id) }));
  return {
    id: guild.id,
    name: guild.name,
    config,
    organizerRoles,
    canViewAttendance: organizerRoles.some((r) => r.selected && member.roles.cache.has(r.id)),
    channels,
    history,
    panels: panels.map((p) => ({ ...p, design: JSON.parse(p.design) })),
    memberCount: data.approximate_member_count ?? guild.memberCount,
    online: data.approximate_presence_count ?? null,
    channelCount: guild.channels.cache.filter(
      (c) => !c.isThread() && c.type !== ChannelType.GuildCategory,
    ).size,
    roleCount: roles.length,
    canManageRoles: !!me?.permissions.has(P.ManageRoles),
    candidates: guild.roles.cache
      .filter((r) => /^\d{3}回生$/.test(r.name) && !byId.has(r.id))
      .map((r) => ({ id: r.id, name: r.name, eligible: safeRole(r) && mayApprove(guild, member, r) })),
  };
}

function mayApprove(guild, member, role) {
  return (
    guild.ownerId === member.id ||
    (member.permissions.has(P.ManageRoles) && member.roles.highest.comparePositionTo(role) > 0)
  );
}

async function mutate(db, { guild, actor, member, data }, op) {
  const guildId = guild.id;
  return lock(guildId, async () => {
    await settings(db, guildId);
    const log = (action) => record(db, guildId, actor, action);
    if (op.kind === "organizers") {
      const grades = await db.gradeRole.findMany({ where: { guildId }, select: { roleId: true } });
      const excluded = new Set(grades.map((r) => r.roleId));
      const valid = new Set(data.roles.filter((r) => eligibleOrganizer(r, guildId, excluded)).map((r) => r.id));
      check(op.roleIds.every((id) => valid.has(id)), "主催者に指定できないロールが含まれています。");
      await db.$transaction(async (tx) => {
        await tx.attendanceOrganizer.deleteMany({ where: { guildId } });
        if (op.roleIds.length) {
          await tx.attendanceOrganizer.createMany({
            data: op.roleIds.map((roleId) => ({ guildId, roleId })),
          });
        }
        await record(tx, guildId, actor, "出席管理の主催者ロールを更新");
      });
      return;
    }
    if (op.kind === "command" || op.kind === "enabled") {
      const key = op.kind === "enabled" ? "enabled" : op.name;
      await db.$transaction(async (tx) => {
        await tx.guild.update({ where: { id: guildId }, data: { [key]: op.value } });
        await record(
          tx,
          guildId,
          actor,
          (key === "enabled" ? "学年ロール" : "/" + key) + (op.value ? " を有効化" : " を無効化"),
        );
      });
      return;
    }
    const me = await guild.members.fetchMe({ force: true });
    if (op.kind === "approve") {
      const role = await guild.roles.fetch(op.roleId, { force: true });
      check(
        safeRole(role) && mayApprove(guild, member, role),
        "権限のない、Bot より下の学年ロールだけを登録できます。",
      );
      const organizer = await db.attendanceOrganizer.findUnique({
        where: { guildId_roleId: { guildId, roleId: role.id } },
      });
      check(!organizer, "主催者ロールを学年ロールに登録することはできません。", 403);
      const grade = role.name.slice(0, 3);
      const existing = await db.gradeRole.findUnique({ where: { guildId_grade: { guildId, grade } } });
      check(!existing || !guild.roles.cache.has(existing.roleId), "この回生は登録済みです。", 409);
      await db.gradeRole.upsert({
        where: { guildId_grade: { guildId, grade } },
        update: { roleId: role.id },
        create: { guildId, grade, roleId: role.id },
      });
      return log(role.name + " を自己選択用に登録");
    }
    const creating = op.kind === "create" || op.kind === "import";
    const stored = creating
      ? null
      : await db.panel.findFirst({ where: { guildId, messageId: op.messageId } });
    check(creating || stored, "このサーバーのパネルが見つかりません。", 404);
    const channelId = stored?.channelId || op.channelId;
    check(
      !creating || guild.channels.cache.has(channelId),
      "このサーバーのチャンネルを指定してください。",
      403,
    );
    const channel = await guild.channels.fetch(channelId, { force: true }).catch((e) => {
      if (e.code === 10003) return null;
      throw e;
    });
    if (!channel && op.kind === "delete") {
      await db.panel.delete({ where: { messageId: op.messageId } });
      return log("削除済みチャンネルのパネル登録を解除");
    }
    check(
      channel?.guildId === guildId &&
        canPost(channel, me) &&
        channel.permissionsFor(member)?.has([P.ViewChannel, P.SendMessages]),
      "対象チャンネルまたは投稿・履歴権限を確認してください。",
      403,
    );
    if (creating) {
      check(me.permissions.has(P.ManageRoles), "Bot にロール管理権限が必要です。", 403);
      const duplicate = await db.panel.findUnique({
        where: { guildId_channelId: { guildId, channelId } },
      });
      check(!duplicate, "このチャンネルにはすでにパネルがあります。", 409);
    }
    if (op.kind === "create") {
      const recent = await channel.messages.fetch({ limit: 50 });
      check(
        !recent.some((m) => isPanel(m, me.id)),
        "既存パネルがあります。メッセージ ID で引き継いでください。",
        409,
      );
      const message = await channel.send(menu(op.design));
      try {
        await db.panel.create({
          data: { guildId, channelId, messageId: message.id, design: JSON.stringify(op.design) },
        });
      } catch (e) {
        await message.delete().catch(() => {});
        throw e;
      }
      return log("#" + channel.name + " にパネルを設置");
    }
    const message = await channel.messages.fetch({ message: op.messageId, force: true }).catch((e) => {
      if (e.code === 10008) return null;
      throw e;
    });
    if (message) check(isPanel(message, me.id), "この Bot の学年パネルを指定してください。", 403);
    if (op.kind === "delete") {
      if (message) await message.delete();
      await db.panel.delete({ where: { messageId: stored.messageId } });
      return log("#" + channel.name + " のパネルを削除");
    }
    check(message, "メッセージが見つかりません。", 404);
    const design = JSON.stringify(op.design);
    await message.edit(menu(op.design));
    if (op.kind === "import") {
      await db.panel.create({ data: { guildId, channelId, messageId: message.id, design } });
    } else {
      await db.panel.update({ where: { messageId: message.id }, data: { design } });
    }
    await log("#" + channel.name + (op.kind === "import" ? " のパネルを引き継ぎ" : " のパネルを編集"));
  });
}
module.exports = { authorize, overview, mutate };
