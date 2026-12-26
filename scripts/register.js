require("dotenv").config({ quiet: true });
const { REST, Routes } = require("discord.js");
const { commandDefinitions } = require("../bot/register");
async function register() {
  const target = process.argv[2];
  const global = target === "--global";
  if (!global && !/^[1-9]\d{16,19}$/.test(target || "")) throw new Error("Target required");
  const api = new REST({ version: "10" }).setToken(process.env.TOKEN);
  const app = await api.get(Routes.currentApplication());
  const route = global
    ? Routes.applicationCommands(app.id)
    : Routes.applicationGuildCommands(app.id, target);
  for (const definition of commandDefinitions()) {
    await api.post(route, { body: { ...definition, ...(global ? { contexts: [0], integration_types: [0] } : {}) } });
    console.log("Registered /" + definition.name);
  }
}
register().catch((e) => {
  console.error("登録失敗。対象サーバー ID と TOKEN を確認してください。", e.code);
  process.exitCode = 1;
});
