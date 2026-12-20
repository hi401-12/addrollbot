const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createClient } = require("@libsql/client");
const { mkdtempSync, rmSync, readFileSync, copyFileSync, mkdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { execFileSync } = require("node:child_process");
const { parseEnv } = require("node:util");

test("Legacy dashboard is closed and health checks remain available", async t => {
  const oldPort = process.env.PORT;
  const oldBotPort = process.env.BOT_PORT;
  delete process.env.PORT;
  process.env.BOT_PORT = "0";
  t.after(() => {
    if (oldPort !== undefined) process.env.PORT = oldPort;
    if (oldBotPort === undefined) delete process.env.BOT_PORT;
    else process.env.BOT_PORT = oldBotPort;
  });
  const server = require("../dashboard/routes.js")();
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  for (const path of ["/", "/health"]) {
    assert.equal(await (await fetch(base + path)).text(), "OK");
  }
  assert.equal((await fetch(base + "/guild/1")).status, 404);
  assert.equal((await fetch(base + "/install", { method: "POST" })).status, 404);
});

test("Setup generates matching keys once, without Discord credentials", () => {
  const dir = mkdtempSync(join(tmpdir(), "extra-role-bot-test-"));
  try {
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "dashboard"));
    for (const name of [".env.example", "dashboard/.env.example", "scripts/setup-env.mjs"]) {
      copyFileSync(resolve(name), join(dir, name));
    }
    const setup = () => execFileSync(process.execPath, ["scripts/setup-env.mjs"], { cwd: dir });
    const read = name => readFileSync(join(dir, name), "utf8");
    setup();
    const bot = parseEnv(read(".env"));
    const web = parseEnv(read("dashboard/.env.local"));
    assert.equal(bot.TOKEN, "");
    assert.equal(web.AUTH_DISCORD_SECRET, "");
    assert.ok(/^[a-f0-9]{64}$/.test(web.AUTH_SECRET));
    assert.ok(web.INTERNAL_API_SECRET && bot.INTERNAL_API_SECRET === web.INTERNAL_API_SECRET);
    assert.ok(web.AUTH_SECRET !== bot.INTERNAL_API_SECRET);
    setup();
    assert.ok(web.AUTH_SECRET === parseEnv(read("dashboard/.env.local")).AUTH_SECRET);
    assert.ok(bot.INTERNAL_API_SECRET === parseEnv(read(".env")).INTERNAL_API_SECRET);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SQLite responds without touching production data", async () => {
  const db = createClient({ url: "file::memory:" });
  try {
    assert.equal((await db.execute("SELECT 1 AS ok")).rows[0].ok, 1);
  } finally {
    db.close();
  }
});
