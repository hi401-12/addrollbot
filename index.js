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
require("./events/ready")(client);


// !ping
client.on("messageCreate", message => {
  if (message.author.bot) return;

  if (message.content === "!ping") {
    message.reply("Pong!");
  }
});


require("./events/interactionCreate")(client);

require("./dashboard/routes")(client);

client.login(process.env.TOKEN);

process.on("unhandledRejection", error => {
  console.error("未処理Rejection:", error);
});

process.on("uncaughtException", error => {
  console.error("未処理Exception:", error);
});