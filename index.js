require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  StringSelectMenuBuilder
} = require("discord.js");

const userSelections = new Map();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});


// Bot起動
client.once("ready", () => {
  console.log("Bot起動！");
});


// !ping
client.on("messageCreate", message => {
  if (message.author.bot) return;

  if (message.content === "!ping") {
    message.reply("Pong!");
  }

  // !menu
  if (message.content === "!menu") {
    const menu1 = new StringSelectMenuBuilder()
      .setCustomId("digit1")
      .setPlaceholder("3桁目を選択")
      .addOptions(
        { label: "0", value: "0" },
        { label: "1", value: "1" },
        { label: "2", value: "2" },
        { label: "3", value: "3" },
        { label: "4", value: "4" },
        { label: "5", value: "5" },
        { label: "6", value: "6" },
        { label: "7", value: "7" },
        { label: "8", value: "8" },
        { label: "9", value: "9" }
      );

    const menu2 = new StringSelectMenuBuilder()
      .setCustomId("digit2")
      .setPlaceholder("2桁目を選択")
      .addOptions(
        { label: "0", value: "0" },
        { label: "1", value: "1" },
        { label: "2", value: "2" },
        { label: "3", value: "3" },
        { label: "4", value: "4" },
        { label: "5", value: "5" },
        { label: "6", value: "6" },
        { label: "7", value: "7" },
        { label: "8", value: "8" },
        { label: "9", value: "9" }
      );

    const menu3 = new StringSelectMenuBuilder()
      .setCustomId("digit3")
      .setPlaceholder("1桁目を選択")
      .addOptions(
        { label: "0", value: "0" },
        { label: "1", value: "1" },
        { label: "2", value: "2" },
        { label: "3", value: "3" },
        { label: "4", value: "4" },
        { label: "5", value: "5" },
        { label: "6", value: "6" },
        { label: "7", value: "7" },
        { label: "8", value: "8" },
        { label: "9", value: "9" }
      );

    const row1 = new ActionRowBuilder().addComponents(menu1);
    const row2 = new ActionRowBuilder().addComponents(menu2);
    const row3 = new ActionRowBuilder().addComponents(menu3);

    message.reply({
      content: "番号を選んでください",
      components: [row1, row2, row3]
    });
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