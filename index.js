require("dotenv").config({ quiet: true });
const { Client, GatewayIntentBits, Events } = require("discord.js");
const { api } = require("./bot/api");
const { openDb } = require("./bot/db");
const { listener } = require("./events/interactionCreate");
const { createYearTasks } = require("./bot/attendanceYear");
const { ensureGlobalCommands } = require("./bot/register");

async function main() {
  const { TOKEN, DATABASE_URL, BOT_PORT = "3001", INTERNAL_API_SECRET } = process.env;
  if (!TOKEN) throw new Error("TOKEN missing");
  const db = openDb(DATABASE_URL);
  await db.guild.count();
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
    allowedMentions: { parse: [] },
  });
  const yearTasks = createYearTasks(db, client);
  yearTasks.start();
  client.once(Events.ClientReady, async (ready) => {
    console.log("Bot connected");
    // Login may finish within the last minute of a reminder day.
    void yearTasks.tick().catch(() => console.warn("年度末の起動時チェックに失敗しました。"));
    // Local development keeps using the explicit, server-scoped registration script.
    if (!process.env.RAILWAY_SERVICE_ID) return;
    try {
      const created = await ensureGlobalCommands(ready.application.commands);
      console.log("Slash commands ready. Added:", created.join(", ") || "none");
    } catch (error) {
      console.error("Slash command registration failed", error.code || error.status || error.name);
    }
  });
  client.on(Events.Error, (e) => console.error("Discord client", e.code));
  client.on(Events.InteractionCreate, listener(db));
  const server = api(client, db, INTERNAL_API_SECRET).listen(Number(BOT_PORT), "127.0.0.1");
  server.on("error", (e) => {
    console.error("Bot API", e.code);
    process.exit(1);
  });
  async function stop() {
    yearTasks.stop();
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
