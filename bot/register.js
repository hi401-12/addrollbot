const { ApplicationCommandType, ApplicationIntegrationType, InteractionContextType } = require("discord.js");
const { commands } = require("./commands");
const { attendanceCommand } = require("./attendanceCommands");

// Keep the public /help and per-guild switches separate from role-gated commands.
function commandDefinitions() {
  return [
    ...Object.entries(commands).map(([name, description]) => ({
      type: ApplicationCommandType.ChatInput, name, description,
    })),
    attendanceCommand.toJSON(),
  ];
}

async function ensureGlobalCommands(manager) {
  // A bulk replacement would also remove commands managed outside this bot.
  const existing = await manager.fetch();
  const created = [];
  for (const definition of commandDefinitions()) {
    const { name } = definition;
    if (existing.some((c) => c.type === ApplicationCommandType.ChatInput && c.name === name)) continue;
    await manager.create({
      ...definition,
      integrationTypes: [ApplicationIntegrationType.GuildInstall],
      contexts: [InteractionContextType.Guild],
    });
    created.push(name);
  }
  return created;
}

module.exports = { commandDefinitions, ensureGlobalCommands };
