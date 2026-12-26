const { SlashCommandBuilder, ChannelType } = require("discord.js");

const attendanceCommand = new SlashCommandBuilder()
  .setName("attendance")
  .setDescription("主催者用の出席管理")
  .addSubcommand((sub) => sub
    .setName("panel")
    .setDescription("出席パネルを設置または移設します")
    .addChannelOption((option) => option
      .setName("チャンネル")
      .setDescription("出席パネルを設置するテキストチャンネル")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(true)))
  .addSubcommand((sub) => sub
    .setName("code")
    .setDescription("本日のコードを登録し、全員の失敗回数をリセットします")
    .addStringOption((option) => option
      .setName("コード")
      .setDescription("6桁の数字（省略すると自動生成）")
      .setMaxLength(32)))
  .addSubcommand((sub) => sub
    .setName("unlock")
    .setDescription("選択した人の本日の失敗回数と受付停止を解除します")
    .addUserOption((option) => option
      .setName("ユーザー")
      .setDescription("受付停止を解除するメンバー")
      .setRequired(true)));

module.exports = { attendanceCommand };
