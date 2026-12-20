import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const bot = ".env";
const web = "dashboard/.env.local";
const secret = () => randomBytes(32).toString("hex");
const read = file => parseEnv(readFileSync(file, "utf8"));
const botKey = existsSync(bot) ? read(bot).INTERNAL_API_SECRET : undefined;
const webKey = existsSync(web) ? read(web).INTERNAL_API_SECRET : undefined;
if ((existsSync(bot) && !botKey) || (existsSync(web) && !webKey) ||
    (botKey && webKey && botKey !== webKey)) {
  throw new Error("設定ファイルを上書きできません。既存の INTERNAL_API_SECRET を確認してください。");
}
const shared = botKey || webKey || secret();
if (!/^[a-f0-9]{64}$/.test(shared)) {
  throw new Error("INTERNAL_API_SECRET は64文字の小文字16進数で指定してください。");
}
function create(file, template) {
  if (existsSync(file)) return;
  const text = readFileSync(template, "utf8")
    .replace(/^INTERNAL_API_SECRET=$/m, "INTERNAL_API_SECRET=" + shared)
    .replace(/^AUTH_SECRET=$/m, "AUTH_SECRET=" + secret());
  writeFileSync(file, text, { flag: "wx", mode: 0o600 });
}
create(bot, ".env.example");
create(web, "dashboard/.env.example");
mkdirSync("data", { recursive: true });
console.log("環境設定を確認しました。既存ファイルは変更していません。");
