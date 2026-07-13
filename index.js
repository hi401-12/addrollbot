require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const express = require("express");

const app = express();

const userSelections = new Map();

const CHANNEL_ID = "1508401181880483922";

const MESSAGE_ID = "1509537499205206166";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});


// Bot起動
client.once("ready", async () => {
  try {
    console.log("Bot起動！");

    const channel = await client.channels.fetch(CHANNEL_ID);

    if (!channel) return;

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

    const row1 = new ActionRowBuilder().addComponents(menu1);
    const row2 = new ActionRowBuilder().addComponents(menu2);
    const row3 = new ActionRowBuilder().addComponents(menu3);

    const confirmButton = new ButtonBuilder()
      .setCustomId("confirm")
      .setLabel("✅ 決定")
      .setStyle(ButtonStyle.Success);

    const row4 = new ActionRowBuilder()
      .addComponents(confirmButton);

    const embed = new EmbedBuilder()
          .setTitle("🪪 ロール付与")
          .setDescription(
            "自分の学年を選択してください。\n\n" +
            "例：132回生 → 1 / 3 / 2 を選択"
          )
          .setColor("#5865F2")
          .setFooter({
          text: "PC Programing Club Official Server"
          });

    let message;

    if (MESSAGE_ID) {
      try {
        message = await channel.messages.fetch(MESSAGE_ID);

        await message.edit({
          embeds: [embed],
          components: [row1, row2, row3,row4]
        });

        console.log("既存メニュー更新");
      } catch {
        message = await channel.send({
          embeds: [embed],
          components: [row1, row2, row3,row4]
        });

        console.log("新規メニュー作成");
        console.log("MESSAGE ID:", message.id);
      }
    } else {

      message = await channel.send({
        embeds: [embed],
        components: [row1, row2, row3,row4]
      });

      console.log("MESSAGE ID:", message.id);
    }

  } catch (error) {
    console.error(error);
  }
});


// !ping
client.on("messageCreate", message => {
  if (message.author.bot) return;

  if (message.content === "!ping") {
    message.reply("Pong!");
  }
});


// プルダウン選択
client.on("interactionCreate", async interaction => {
  try{

  // =====================
  // Select Menu
  // =====================
  if (interaction.isStringSelectMenu()) {

    const userId = interaction.user.id;

    let selections = userSelections.get(userId) || {};

    selections[interaction.customId] =
      interaction.values[0];

    userSelections.set(userId, selections);

    await interaction.deferUpdate();

    return;
  }

  // =====================
  // 決定ボタン
  // =====================
  if (interaction.isButton()) {

    if (interaction.customId !== "confirm") return;

    await interaction.deferReply({
      ephemeral: true
    });

    const userId = interaction.user.id;

    const selections =
      userSelections.get(userId);

    if (!selections) {
      await interaction.reply({
        content: "先に数字を選択してください",
        ephemeral: true
      });

      return;
    }
    if (
      selections.digit1 === undefined ||
      selections.digit2 === undefined ||
      selections.digit3 === undefined
    ) {
      await interaction.reply({
        content: "3つすべての数字を再選択してください",
        ephemeral: true
      });

      return;
    }

    const number =
      (selections.digit1 || "0") +
      (selections.digit2 || "0") +
      (selections.digit3 || "0");

    const roleName = `${number}回生`;

    const member = interaction.member;

    // 古い回生ロール削除
    const oldRoles = member.roles.cache.filter(role =>
      /^\d+回生$/.test(role.name)
    );

    for (const [, role] of oldRoles) {
      await member.roles.remove(role);
    }

    // ロール取得 or 作成
    let role = interaction.guild.roles.cache.find(
      r => r.name === roleName
    );

    if (!role) {
      role = await interaction.guild.roles.create({
        name: roleName
      });
    }

    await member.roles.add(role);

    await interaction.editReply({
      content: `${roleName} を付与しました`,
      ephemeral: true
    });

    userSelections.delete(userId);

    const confirmButton = new ButtonBuilder()
      .setCustomId("confirm")
      .setLabel("✅ 決定")
      .setStyle(ButtonStyle.Success);

    const newMenu1 = new StringSelectMenuBuilder()
      .setCustomId("digit1")
      .setPlaceholder("3桁目を選択")
      .addOptions(
        [...Array(10).keys()].map(n => ({
          label: `${n}`,
          value: `${n}`
        }))
      );

    const newMenu2 = new StringSelectMenuBuilder()
      .setCustomId("digit2")
      .setPlaceholder("2桁目を選択")
      .addOptions(
        [...Array(10).keys()].map(n => ({
          label: `${n}`,
          value: `${n}`
        }))
      );

    const newMenu3 = new StringSelectMenuBuilder()
      .setCustomId("digit3")
      .setPlaceholder("1桁目を選択")
      .addOptions(
        [...Array(10).keys()].map(n => ({
          label: `${n}`,
          value: `${n}`
        }))
      );

    const newRow1 =
      new ActionRowBuilder().addComponents(newMenu1);

    const newRow2 =
      new ActionRowBuilder().addComponents(newMenu2);

    const newRow3 =
      new ActionRowBuilder().addComponents(newMenu3);

    const newRow4 =
      new ActionRowBuilder().addComponents(confirmButton);

    await interaction.message.edit({
      embeds: interaction.message.embeds,
      components: [newRow1, newRow2, newRow3, newRow4]
    });
  }

  } catch(error) {
    console.error(error);
  }
});

app.get("/", (req, res) => {

  const guilds = client.guilds.cache.map(guild => `
    <li>
      ${guild.name}
      (${guild.memberCount ?? "?"}人)
    </li>
  `).join("");

  res.send(`
    <html>
      <head>
        <title>PC Programing Club Dashboard</title>
      </head>

      <body>
        <h1>PC Programing Club Dashboard</h1>

        <h2>参加サーバー</h2>

        <ul>
          ${guilds}
        </ul>

      </body>
    </html>
  `);
});

app.listen(process.env.PORT || 3000, () => {
  console.log("Web server started");
});

client.login(process.env.TOKEN);

process.on("unhandledRejection", error => {
  console.error("未処理Rejection:", error);
});

process.on("uncaughtException", error => {
  console.error("未処理Exception:", error);
});