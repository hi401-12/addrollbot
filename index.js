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
console.log("[起動確認] index.js 読み込み開始");

require("./events/ready")(client);

console.log("[起動確認] ready.js 登録完了");


// !ping
client.on("messageCreate", message => {
  if (message.author.bot) return;

  if (message.content === "!ping") {
    message.reply("Pong!");
  }
});


require("./events/interactionCreate")(client);

require("./dashboard/routes")(client);

console.log("[起動確認] TOKEN設定:", Boolean(process.env.TOKEN));

//*起動時デバッグ
client.on("error", e => console.error("[client error]", e));
client.on("warn", w => console.warn("[client warn]", w));
client.on("shardError", e => console.error("[shardError]", e));
client.on("shardReady", id => console.log("[shardReady]", id));
client.on("shardDisconnect", (ev, id) => console.log("[shardDisconnect]", id, ev.code));
client.on("debug", d => console.log("[debug]", d));
//*

client.login(process.env.TOKEN)
  .then(() => {
    console.log("[起動確認] Discordへのログイン処理を開始しました");
  })
  .catch((error) => {
    console.error("[起動確認] Discordログイン失敗:", error);
  });

process.on("unhandledRejection", error => {
  console.error("未処理Rejection:", error);
});

process.on("uncaughtException", error => {
  console.error("未処理Exception:", error);
});