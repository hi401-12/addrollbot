const { PermissionFlagsBits: P } = require("discord.js");
const { randomBytes } = require("node:crypto");
const { lock, check, canPost } = require("./common");
const { authorizeOrganizer } = require("./attendanceAdmin");
const { attendancePanel, confirmPanel, openId } = require("../utils/createAttendancePanel");

async function removeOld(guild, panel, botId) {
  try {
    const channel = await guild.channels.fetch(panel.channelId, { force: true });
    if (!channel) return true;
    if (channel.guildId !== guild.id) return false;
    const message = await channel.messages.fetch({ message: panel.messageId, force: true });
    if (message.author.id !== botId ||
        !message.components.some((row) => row.components?.some((c) => c.customId === openId))) return false;
    await message.delete();
    return true;
  } catch (error) {
    // Deleted channel or deleted message: there is nothing left to remove.
    return [10003, 10008].includes(error.code);
  }
}

function panelManager(db) {
  // Temporary confirmations only. The persistent public button uses the DB.
  const requests = new Map();

  async function place(guild, actor, channelId, expected) {
    const guildId = guild.id;
    return lock("attendance-panel:" + guildId, async () => {
      const member = await authorizeOrganizer(db, guild, actor);
      const [channel, me, old] = await Promise.all([
        guild.channels.fetch(channelId, { force: true }),
        guild.members.fetchMe({ force: true }),
        db.attendancePanel.findUnique({ where: { guildId } }),
      ]);
      check(channel?.guildId === guildId && canPost(channel, me) &&
        channel.permissionsFor(member)?.has([P.ViewChannel, P.SendMessages]),
        "投稿先を確認してください。Botには閲覧・送信・埋め込み・履歴の権限が必要です。", 403);
      if (expected) {
        check(old?.messageId === expected, "パネルが変更されました。もう一度コマンドを実行してください。");
      } else if (old) {
        const now = Date.now();
        for (const [token, req] of requests) if (req.expires <= now) requests.delete(token);
        check(requests.size < 1000, "確認待ちの操作が多いため、しばらく待ってください。");
        const nonce = randomBytes(16).toString("hex");
        requests.set(nonce, { guildId, actor, channelId, expected: old.messageId, expires: now + 300000 });
        return confirmPanel(old.channelId, channelId, nonce);
      }

      // Publish and save first. A failed send must leave the previous panel active.
      const sent = await channel.send(attendancePanel());
      const data = { channelId, messageId: sent.id };
      try {
        if (old) {
          await db.attendancePanel.update({ where: { guildId, messageId: old.messageId }, data });
        } else {
          await db.attendancePanel.create({ data: { guildId, ...data } });
        }
      } catch (error) {
        await sent.delete().catch(() => {});
        throw error;
      }
      const result = "<#" + channelId + "> に出席パネルを設置しました。";
      if (old && !(await removeOld(guild, old, me.id))) {
        return { content: result + "\n旧パネルは無効になりましたが、削除できませんでした。手動で削除してください。" };
      }
      return { content: result };
    });
  }

  async function confirm(i) {
    const [, action, nonce] = i.customId.split(":");
    const request = requests.get(nonce);
    check(request && request.actor === i.user.id && request.guildId === i.guildId,
      "確認が無効です。もう一度コマンドを実行してください。");
    requests.delete(nonce);
    check(request.expires > Date.now(), "確認期限が切れました。もう一度コマンドを実行してください。");
    if (action === "cancel") return { content: "パネルの変更を取り消しました。" };
    return place(i.guild, request.actor, request.channelId, request.expected);
  }

  return { place, confirm };
}

module.exports = { panelManager };
