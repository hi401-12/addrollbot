const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createClient } = require("@libsql/client");
const { mkdtempSync, rmSync, readFileSync, copyFileSync, mkdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { execFileSync } = require("node:child_process");
const { parseEnv } = require("node:util");
const { ensureGlobalCommands } = require("../bot/register");

test("Register missing global slash commands for servers only, once across restarts", async () => {
  const existing = [];
  const manager = {
    fetch: async () => existing,
    create: async (command) => existing.push(command),
  };
  assert.deepEqual(await ensureGlobalCommands(manager), ["ping", "help", "serverinfo", "attendance"]);
  assert.deepEqual(await ensureGlobalCommands(manager), []);
  assert.equal(existing.length, 4);
  for (const command of existing) {
    assert.equal(command.type, 1);
    assert.deepEqual(command.integrationTypes, [0]);
    assert.deepEqual(command.contexts, [0]);
  }
});

test("Keep existing commands and distinguish slash commands from user commands", async () => {
  const created = [];
  const manager = {
    fetch: async () => [
      { type: 1, name: "ping" },
      { type: 1, name: "panel" },
      { type: 2, name: "help" },
    ],
    create: async (command) => created.push(command.name),
  };
  await ensureGlobalCommands(manager);
  assert.deepEqual(created, ["help", "serverinfo", "attendance"]);
  manager.fetch = async () => { throw new Error("offline"); };
  await assert.rejects(ensureGlobalCommands(manager), /offline/);
  assert.deepEqual(created, ["help", "serverinfo", "attendance"]);
});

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

test("Railway requires the data volume and keeps SQLite inside it", t => {
  const { configureRailway } = require("../scripts/railway");
  const root = mkdtempSync(join(tmpdir(), "extra-role-bot-railway-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const local = { DATABASE_URL: "file:local.db" };
  configureRailway(local, {}, root);
  assert.deepEqual(local, { DATABASE_URL: "file:local.db" });

  const bot = { RAILWAY_SERVICE_ID: "test" };
  const web = { RAILWAY_PUBLIC_DOMAIN: "test.example.org", PORT: "8080" };
  assert.throws(() => configureRailway(bot, web, root), /Volume/);
  bot.RAILWAY_VOLUME_MOUNT_PATH = join(root, "data");
  assert.throws(() => configureRailway(bot, web, root), /Volume/);
  mkdirSync(bot.RAILWAY_VOLUME_MOUNT_PATH);
  assert.throws(() => configureRailway({ ...bot, DATABASE_URL: "file:./tmp.db" }, web, root), /DATABASE_URL/);
  assert.throws(() => configureRailway(bot, { ...web, PORT: "3001" }, root), /BOT_PORT/);
  assert.throws(() => configureRailway(bot, { ...web, AUTH_URL: "http://localhost:3000" }, root), /HTTPS/);
  configureRailway(bot, web, root);
  assert.equal(bot.DATABASE_URL, "file:./data/bot.db");
  assert.equal(web.AUTH_URL, "https://test.example.org");
  assert.equal(web.BOT_API_URL, "http://127.0.0.1:3001");
});

test("Bot health reflects Discord readiness without returning server information", async t => {
  const { api } = require("../bot/api");
  let ready = false;
  const server = api({ isReady: () => ready }, null, "a".repeat(64)).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/health";
  for (const state of [false, true, false]) {
    ready = state;
    const response = await fetch(url);
    assert.equal(response.status, state ? 204 : 503);
    assert.equal(await response.text(), "");
  }
});
