const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, LabelBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle,
} = require("discord.js");
const { botName } = require("../dashboard/lib/brand.mjs");

const openId = "attendance:open";
const formId = "attendance:submit";
function button(id, label, style) {
  return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
}

function attendancePanel() {
  const embed = new EmbedBuilder()
    .setColor(0x16a085)
    .setTitle("📋 出席登録")
    .setDescription([
      "会場にいる方は、下の **出席する** を押してください。",
      "入力画面で **学籍番号（5桁）** と **会場の出席コード（6桁）** を送信します。",
      "",
      "主催者は学籍番号、DiscordアカウントID、サーバーニックネームを確認できます。",
      "結果は本人だけに表示されます。チャンネルには入力しないでください。",
      "コードを3回間違えた場合は主催者にお声がけください。",
    ].join("\n"))
    .setFooter({ text: botName + " ｜ 1日1回・日本時間 0:00 更新" });
  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(button(openId, "出席する", ButtonStyle.Success))],
    allowedMentions: { parse: [] },
  };
}

function attendanceForm() {
  function field(id, label, placeholder) {
    return new LabelBuilder().setLabel(label).setTextInputComponent(
      new TextInputBuilder().setCustomId(id).setStyle(TextInputStyle.Short)
        .setPlaceholder(placeholder).setRequired(true).setMaxLength(32),
    );
  }
  return new ModalBuilder().setCustomId(formId).setTitle("出席登録").addLabelComponents(
    field("student", "学籍番号（5桁）", "先頭の0も含めて入力"),
    field("code", "出席コード（6桁）", "会場に掲示された本日のコード"),
  );
}

function confirmPanel(from, to, nonce) {
  const same = from === to;
  return {
    content: (same ? "<#" + to + "> にパネルを設置し直しますか？" :
      "<#" + from + "> から <#" + to + "> に出席パネルを移設しますか？") +
      "\n既存のパネルは削除されます。出席記録は残ります。確認の有効期限は5分です。",
    components: [new ActionRowBuilder().addComponents(
      button("attendance:move:" + nonce, same ? "設置し直す" : "移設する", ButtonStyle.Primary),
      button("attendance:cancel:" + nonce, "キャンセル", ButtonStyle.Secondary),
    )],
  };
}

module.exports = { attendancePanel, attendanceForm, confirmPanel, openId, formId };
