require("dotenv").config({ quiet: true });
const { REST, Routes } = require("discord.js");
const { commands } = require("../bot/commands");
async function register() {
  const target = process.argv[2];
  const global = target === "--global";
  if (!global && !/^[1-9]\d{16,19}$/.test(target || "")) throw new Error("Target required");
  const api = new REST({ version: "10" }).setToken(process.env.TOKEN);
  const app = await api.get(Routes.currentApplication());
  const route = global
    ? Routes.applicationCommands(app.id)
    : Routes.applicationGuildCommands(app.id, target);
  for (const [name, description] of Object.entries(commands)) {
    await api.post(route, { body: { name, description, ...(global ? { contexts: [0] } : {}) } });
    console.log("Registered /" + name);
  }
}
register().catch((e) => {
  console.error("登録失敗。対象サーバー ID と TOKEN を確認してください。", e.code);
  process.exitCode = 1;
});
