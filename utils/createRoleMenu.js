const {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

const colors = {
  green: ButtonStyle.Success,
  blue: ButtonStyle.Primary,
  gray: ButtonStyle.Secondary,
  red: ButtonStyle.Danger,
};

function menu(design) {
  const nonce = Date.now();
  const rows = ["百の位", "十の位", "一の位"].map((label, i) =>
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId("digit" + (i + 1) + "_" + nonce)
        .setPlaceholder(label + "を選択")
        .addOptions(Array.from({ length: 10 }, (_, n) => ({ label: String(n), value: String(n) }))),
    ),
  );
  rows.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("confirm").setLabel(design.button).setStyle(colors[design.style]),
    ),
  );
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle(design.title)
        .setDescription(design.description)
        .setColor(design.color),
    ],
    components: rows,
    allowedMentions: { parse: [] },
  };
}

function isPanel(message, userId) {
  const ids = message.components?.flatMap((row) => row.components.map((c) => c.customId?.split("_")[0]));
  return message.author?.id === userId && ids?.join(",") === "digit1,digit2,digit3,confirm";
}

module.exports = { menu, isPanel };
