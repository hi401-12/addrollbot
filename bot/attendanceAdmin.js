const { check } = require("./common");

// Shared by Discord commands and the attendance dashboard. The owner and
// administrators must also have an explicitly selected organizer role.
function eligibleOrganizer(role, guildId, grades) {
  return !!role && role.id !== guildId && !role.managed &&
    !grades.has(role.id) && !/^\d{3}回生$/.test(role.name);
}

async function authorizeOrganizer(db, guild, actor) {
  check(guild?.available, "サーバーの接続を確認してください。", 403);
  const where = { guildId: guild.id };
  const configured = await db.attendanceOrganizer.findMany({ where });
  check(configured.length, "主催者ロールが未設定です。サーバー管理者に連絡してください。", 403);
  const [roles, member, gradeRoles] = await Promise.all([
    guild.roles.fetch(),
    guild.members.fetch({ user: actor, force: true }),
    db.gradeRole.findMany({ where, select: { roleId: true } }),
  ]);
  const grades = new Set(gradeRoles.map((r) => r.roleId));
  check(member.id === actor && configured.some(({ roleId }) =>
    member.roles.cache.has(roleId) && eligibleOrganizer(roles.get(roleId), guild.id, grades)),
  "この操作には主催者ロールが必要です。", 403);
  return member;
}

module.exports = { authorizeOrganizer, eligibleOrganizer };
