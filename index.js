require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  EmbedBuilder
} = require("discord.js");

const userSelections = new Map();

const CHANNEL_ID = "1508401181880483922";

const MESSAGE_ID = "1509525814440366150";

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

    let message;

    if (MESSAGE_ID) {
      try {
        message = await channel.messages.fetch(MESSAGE_ID);

        const embed = new EmbedBuilder()
          .setTitle("🎓 回生ロール選択")
          .setDescription(
            "自分の学年を選択してください。\n\n" +
            "例：132回生 → 1 / 3 / 2 を選択"
          )
          .setColor("#5865F2")
          .setFooter({
          text: "学校サーバー"
          });

        await message.edit({
          embeds: [embed],
          components: [row1, row2, row3]
        });

        console.log("既存メニュー更新");
      } catch {
        message = await channel.send({
          embeds: [embed],
          components: [row1, row2, row3]
        });

        console.log("新規メニュー作成");
        console.log("MESSAGE ID:", message.id);
      }
    } else {

      const embed = new EmbedBuilder()
          .setTitle("🎓 回生ロール選択")
          .setDescription(
            "自分の学年を選択してください。\n\n" +
            "例：132回生 → 1 / 3 / 2 を選択"
          )
          .setColor("#5865F2")
          .setFooter({
          text: "学校サーバー"
          });

      message = await channel.send({
        embeds: [embed],
        components: [row1, row2, row3]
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
  if (!interaction.isStringSelectMenu()) return;

  const userId = interaction.user.id;

  let selections = userSelections.get(userId) || [];
  selections.push(interaction.values[0]);

  userSelections.set(userId, selections);

  // 3つ揃うまでは無言
  if (selections.length < 3) {
    await interaction.deferUpdate();
    return;
  }

  const number = selections.join("");
  const roleName = `${number}回生`;
  
  const member = interaction.member;
  
  // =====================
  // 既存の「○○回生」ロールを外す
  // =====================
  const oldRoles = member.roles.cache.filter(role =>
    /^\d+回生$/.test(role.name)
  );

  for (const [, role] of oldRoles) {
    await member.roles.remove(role);
  }

  // =====================
  // 新しいロール取得 or 作成
  // =====================
  let role = interaction.guild.roles.cache.find(
    r => r.name === roleName
  );

  if (!role) {
    role = await interaction.guild.roles.create({
      name: roleName
    });
  }

  // =====================
  // 新ロール付与
  // =====================
  await member.roles.add(role);

  await interaction.reply({
    content: `${roleName} を付与しました（以前の回生ロールは削除）`,
    ephemeral: true
  });

  userSelections.delete(userId);
});

client.login(process.env.TOKEN);