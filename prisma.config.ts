import { resolve, dirname } from "node:path";
import { mkdirSync, openSync, closeSync } from "node:fs";
import "dotenv/config";
import { defineConfig } from "prisma/config";

const url = process.env.DATABASE_URL || "file:./data/bot.db";
if (!url.startsWith("file:") || !url.slice(5)) throw new Error("SQLite file URL required");
const location = resolve(url.slice(5));
mkdirSync(dirname(location), { recursive: true });
closeSync(openSync(location, "a", 0o600));

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: "file:" + location.split("\\").join("/") },
});
