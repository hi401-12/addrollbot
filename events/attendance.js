const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require("discord.js");
const { Problem, check, limiter } = require("../bot/common");
const { createAttendance, checkPanel } = require("../bot/attendance");
const { authorizeOrganizer } = require("../bot/attendanceAdmin");
const { setReminder } = require("../bot/attendanceYear");
const { japanTime } = require("../utils/japanTime");
const { panelManager } = require("../bot/attendancePanel");
const { attendanceForm, openId, formId } = require("../utils/createAttendancePanel");

const privateReply = { flags: MessageFlags.Ephemeral };
const noMentions = { parse: [] };
const confirmation = /^attendance:(move|cancel):[a-f0-9]{32}$/;

const reminderChoice = /^attendance:reminder:(on|off):([0-9]{17,20})$/;

// Offer a private shortcut without overwriting a panel move confirmation or
// turning a successful command into a failure if the preference lookup fails.
async function withReminderChoice(db, i, result) {
  if (result.components?.length) return result;
  const guildId = i.guildId;
  const userId = i.user.id;
  const preference = await db.attendanceReminder.findUnique({
    where: { guildId_userId: { guildId, userId } }, select: { enabled: true },
  }).catch(() => {
    console.warn("年度末の通知設定を確認できませんでした。");
    return undefined;
  });
  if (preference !== null) return result;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("attendance:reminder:on:" + userId)
      .setStyle(ButtonStyle.Primary).setLabel("DMを許可して保存"),
    new ButtonBuilder().setCustomId("attendance:reminder:off:" + userId)
      .setStyle(ButtonStyle.Secondary).setLabel("オフで保存"),
  );
  return {
    content: result.content + "\n\n**年度末のDM通知（未確定）**\n" +
      "毎年3月25日と31日の18時（日本時間）に、このサーバーの出席リストの保存をDMでお知らせします。許可するまで送信されません。",
    components: [row],
  };
}

function isAttendance(i) {
  return (i.isChatInputCommand() && i.commandName === "attendance") ||
    (i.isButton() && (i.customId === openId || confirmation.test(i.customId) || reminderChoice.test(i.customId))) ||
    (i.customId === formId && i.isModalSubmit());
}

function panelSource(i) {
  check(i.message?.author.id === i.client.user.id && i.message.id && i.channelId,
    "現在の出席パネルからやり直してください。");
  return { channelId: i.channelId, messageId: i.message.id };
}

function attendanceListener(db, options) {
  const panels = panelManager(db);
  const allowed = limiter(30, 60000);
  const commandAllowed = limiter(12, 60000);

  async function command(i) {
    const { guild, guildId } = i;
    const actor = i.user.id;
    const sub = i.options.getSubcommand();
    if (sub === "panel") {
      return panels.place(guild, actor, i.options.getChannel("チャンネル", true).id);
    }
    await authorizeOrganizer(db, guild, actor);
    const service = createAttendance(db, options);
    if (sub === "code") {
      const code = i.options.getString("コード");
      const result = await service.setCode({ guildId, actor, code });
      return {
        content: [
          "**本日の出席コードを登録しました**",
          "## " + result.code,
          result.day + "（日本時間）・" + (code == null ? "自動生成" : "手動指定"),
          "翌日 0:00 に無効になります。会場で参加者に提示してください。",
          "本日の失敗回数と受付停止をリセットしました。出席記録は保持されます。",
        ].join("\n"),
      };
    }
    check(sub === "unlock", "不明な出席コマンドです。");
    const target = i.options.getUser("ユーザー", true);
    check(!target.bot && i.options.getMember("ユーザー")?.id === target.id,
      "このサーバーの参加者を指定してください。");
    const changed = await service.unlock({ guildId, userId: target.id });
    return { content: changed ? "指定した人の失敗回数と受付停止を解除しました。" :
      "指定した人に本日の失敗記録はありません。" };
  }

  return async (i) => {
    const edit = (data) => i.editReply({ components: [], ...data, allowedMentions: noMentions });
    try {
      const key = i.guildId + ":" + i.user.id;
      check(allowed(key) && (!i.isChatInputCommand() || commandAllowed(key)),
        "少し待ってから再試行してください。", 429);
      if (i.isButton() && i.customId === openId) {
        // A modal must be the initial response; never defer this button.
        await checkPanel(db, i.guildId, panelSource(i));
        await i.showModal(attendanceForm());
        return;
      }
      const choice = i.isButton() && reminderChoice.exec(i.customId);
      if (choice) {
        // Use a separate private response so the organizer can still read the code.
        await i.deferReply(privateReply);
        check(i.message?.flags.has(MessageFlags.Ephemeral) && i.message.author.id === i.client.user.id &&
          choice[2] === i.user.id, "この設定ボタンは無効です。");
        await authorizeOrganizer(db, i.guild, i.user.id);
        const enabled = choice[1] === "on";
        await setReminder(db, i.guildId, i.user.id, enabled, japanTime(options?.now?.() ?? new Date()), true);
        await edit({ content: "年度末のDM通知を" + (enabled ? "オン" : "オフ") +
          "にしました。変更はダッシュボードの「出席管理」から行えます。" });
        return;
      }
      if (i.isButton()) {
        // Only replace the private confirmation, never the public panel.
        check(i.message?.flags.has(MessageFlags.Ephemeral) && i.message.author.id === i.client.user.id,
          "この確認は無効です。");
        await i.deferUpdate();
        await edit(await panels.confirm(i));
        return;
      }
      await i.deferReply(privateReply);
      if (i.isChatInputCommand()) {
        await edit(await withReminderChoice(db, i, await command(i)));
        return;
      }
      const received = i.createdAt;
      const service = createAttendance(db, { ...options, now: () => received });
      const content = await service.submit({
        guildId: i.guildId,
        userId: i.user.id,
        // displayName falls back to the global name or username. Only use the guild nickname.
        serverNickname: i.member?.nickname ?? "",
        panel: panelSource(i),
        studentNumber: i.fields.getTextInputValue("student"),
        code: i.fields.getTextInputValue("code"),
      });
      await edit({ content });
    } catch (error) {
      // Never log the interaction, request body, user input or private reply.
      const content = error instanceof Problem ? error.message :
        "出席の操作を完了できませんでした。権限と登録状況を確認してください。";
      if (!(error instanceof Problem)) console.error("Attendance operation failed", error.name);
      if (i.deferred && !i.replied) await edit({ content }).catch(() => {});
      else if (!i.replied) await i.reply({ ...privateReply, content, allowedMentions: noMentions }).catch(() => {});
    }
  };
}

module.exports = { isAttendance, attendanceListener };
