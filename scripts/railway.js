const path = require("node:path");
const { statSync } = require("node:fs");

// Run before Prisma can create an empty database on ephemeral storage.
function configureRailway(bot, web, root) {
  if (!bot.RAILWAY_SERVICE_ID) return;
  const mount = bot.RAILWAY_VOLUME_MOUNT_PATH;
  const data = path.join(root, "data");
  if (!mount || path.resolve(mount) !== data || !statSync(data, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error("Railway の Volume を /app/data に接続してください。");
  }
  bot.DATABASE_URL ||= "file:./data/bot.db";
  if (!["file:./data/bot.db", "file:" + path.join(data, "bot.db")].includes(bot.DATABASE_URL)) {
    throw new Error("Railway の DATABASE_URL は file:./data/bot.db を指定してください。");
  }
  bot.BOT_PORT ||= "3001";
  if (!/^\d{1,5}$/.test(bot.BOT_PORT) || Number(bot.BOT_PORT) < 1 ||
      Number(bot.BOT_PORT) > 65535 || Number(bot.BOT_PORT) === Number(web.PORT || 3000)) {
    throw new Error("BOT_PORT に公開 PORT とは異なる有効なポートを指定してください。");
  }
  web.BOT_API_URL ||= "http://127.0.0.1:" + bot.BOT_PORT;
  if (!web.AUTH_URL && web.RAILWAY_PUBLIC_DOMAIN) {
    web.AUTH_URL = "https://" + web.RAILWAY_PUBLIC_DOMAIN;
  }
  const url = URL.parse(web.AUTH_URL || "");
  if (!url || url.protocol !== "https:" || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Railway の公開ドメインを作成するか、AUTH_URL に HTTPS の公開 URL を指定してください。");
  }
  web.AUTH_URL = url.origin;
}

module.exports = { configureRailway };
