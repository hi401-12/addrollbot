// Single host with a persistent SQLite volume. Run from the project root.
const { spawn, spawnSync } = require("node:child_process");
const { configureRailway } = require("./railway");
const path = require("node:path");
const { existsSync } = require("node:fs");
const { parse } = require("dotenv");
const { readFileSync } = require("node:fs");
const read = (file) => (existsSync(file) ? parse(readFileSync(file)) : {});
const root = path.resolve(__dirname, "..");
process.chdir(root);
const botEnv = { ...read(".env"), ...process.env };
const webEnv = { ...read("dashboard/.env.local"), ...process.env };
try {
  configureRailway(botEnv, webEnv, root);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
for (const key of ["DATABASE_URL", "TOKEN", "BOT_PORT"]) delete webEnv[key];
for (const key of ["AUTH_URL", "AUTH_DISCORD_SECRET", "AUTH_DISCORD_ID", "AUTH_SECRET"])
  delete botEnv[key];
if (
  !botEnv.TOKEN ||
  !botEnv.DATABASE_URL ||
  !webEnv.AUTH_SECRET ||
  !webEnv.AUTH_URL ||
  !webEnv.AUTH_DISCORD_SECRET ||
  !webEnv.AUTH_DISCORD_ID ||
  !botEnv.INTERNAL_API_SECRET ||
  botEnv.INTERNAL_API_SECRET !== webEnv.INTERNAL_API_SECRET ||
  webEnv.BOT_API_URL !== "http://127.0.0.1:" + (botEnv.BOT_PORT || "3001")
) {
  console.error("Bot と Web の環境変数を確認してください。");
  process.exit(1);
}
// Only the public origin is needed for dashboard links in opted-in reminders.
botEnv.DASHBOARD_ORIGIN = URL.parse(webEnv.AUTH_URL)?.origin || "";
const result = spawnSync(
  process.execPath,
  [require.resolve("prisma/build/index.js"), "migrate", "deploy"],
  { env: botEnv, stdio: "inherit" },
);
if (result.status !== 0) process.exit(1);
const children = [
  spawn(process.execPath, ["index.js"], { env: botEnv, stdio: "inherit" }),
  spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", process.env.PORT || "3000"],
    { cwd: path.join(root, "dashboard"), env: webEnv, stdio: "inherit" },
  ),
];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
}
for (const child of children) {
  child.on("error", () => stop(1));
  child.once("exit", (code) => stop(code ?? 1));
}
process.once("SIGTERM", () => stop(0));
process.once("SIGINT", () => stop(0));
