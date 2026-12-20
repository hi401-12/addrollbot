const { ApplicationCommandType, ApplicationIntegrationType, InteractionContextType } = require("discord.js");
const { commands } = require("./commands");

async function ensureGlobalCommands(manager) {
  // A bulk replacement would also remove commands managed outside this bot.
  const existing = await manager.fetch();
  const created = [];
  for (const [name, description] of Object.entries(commands)) {
    if (existing.some((c) => c.type === ApplicationCommandType.ChatInput && c.name === name)) continue;
    await manager.create({
      type: ApplicationCommandType.ChatInput,
      name,
      description,
      integrationTypes: [ApplicationIntegrationType.GuildInstall],
      contexts: [InteractionContextType.Guild],
    });
    created.push(name);
  }
  return created;
}

module.exports = { ensureGlobalCommands };
