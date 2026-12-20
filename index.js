require("dotenv").config({ quiet: true });
const { Client, GatewayIntentBits, Events } = require("discord.js");
const { api } = require("./bot/api");
const { openDb } = require("./bot/db");
const { listener } = require("./events/interactionCreate");

async function main() {
  const { TOKEN, DATABASE_URL, BOT_PORT = "3001", INTERNAL_API_SECRET } = process.env;
  if (!TOKEN) throw new Error("TOKEN missing");
  const db = openDb(DATABASE_URL);
  await db.guild.count();
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
    allowedMentions: { parse: [] },
  });
  client.once(Events.ClientReady, () => console.log("Bot connected"));
  client.on(Events.Error, (e) => console.error("Discord client", e.code));
  client.on(Events.InteractionCreate, listener(db));
  const server = api(client, db, INTERNAL_API_SECRET).listen(Number(BOT_PORT), "127.0.0.1");
  server.on("error", (e) => {
    console.error("Bot API", e.code);
    process.exit(1);
  });
  async function stop() {
    server.close();
    await client.destroy();
    await db.$disconnect();
    process.exit(0);
  }
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  await client.login(TOKEN);
}
main().catch((e) => {
  console.error("Bot 起動失敗。TOKEN、内部キー、DB 初期化を確認してください。", e.name, e.code);
  process.exit(1);
});
