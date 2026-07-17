const {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

async function createRoleMenu(channel) {

  const menu1 = new StringSelectMenuBuilder()
    .setCustomId("digit1")
    .setPlaceholder("3桁目を選択")
    .addOptions(
      [...Array(10).keys()].map(n => ({
        label: `${n}`,
        value: `${n}`
      }))
    );

  const menu2 = new StringSelectMenuBuilder()
    .setCustomId("digit2")
    .setPlaceholder("2桁目を選択")
    .addOptions(
      [...Array(10).keys()].map(n => ({
        label: `${n}`,
        value: `${n}`
      }))
    );

  const menu3 = new StringSelectMenuBuilder()
    .setCustomId("digit3")
    .setPlaceholder("1桁目を選択")
    .addOptions(
      [...Array(10).keys()].map(n => ({
        label: `${n}`,
        value: `${n}`
      }))
    );

  const confirmButton = new ButtonBuilder()
    .setCustomId("confirm")
    .setLabel("✅ 決定")
    .setStyle(ButtonStyle.Success);

  const row1 = new ActionRowBuilder().addComponents(menu1);
  const row2 = new ActionRowBuilder().addComponents(menu2);
  const row3 = new ActionRowBuilder().addComponents(menu3);
  const row4 = new ActionRowBuilder().addComponents(confirmButton);

  const embed = new EmbedBuilder()
    .setTitle("🪪 ロール付与")
    .setDescription(
      "自分の学年を選択してください。\n\n例：132回生 → 1 / 3 / 2"
    )
    .setColor("#5865F2");

  const message = await channel.send({
    embeds: [embed],
    components: [row1, row2, row3, row4]
  });

  return message;
}

module.exports = createRoleMenu;