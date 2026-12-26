const express = require("express");
const { timingSafeEqual } = require("node:crypto");
const { z } = require("zod");
const { id, change } = require("../dashboard/lib/contracts.mjs");
const { Problem, check, limiter } = require("./common");
const {
  attendanceChange,
  attendanceDay,
  attendanceExport,
  excelType,
} = require("../dashboard/lib/attendance.mjs");
const { attendanceDashboard, organizerGuilds } = require("./attendanceDashboard");
const { exportAttendance } = require("./attendanceExport");
const { authorizeOrganizer } = require("./attendanceAdmin");
const { authorize, overview, mutate } = require("./admin");

const request = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("status"), actor: id }),
  z.strictObject({
    kind: z.literal("list"),
    actor: id,
    ids: z.array(id).max(1000),
    others: z.array(id).max(1000).optional(),
  }),
  z.strictObject({ kind: z.literal("organizerView"), actor: id, guildId: id }),
  z.strictObject({
    kind: z.literal("attendance"),
    actor: id,
    guildId: id,
    day: attendanceDay.optional(),
  }),
  z.strictObject({
    kind: z.literal("attendanceWrite"),
    actor: id,
    guildId: id,
    day: attendanceDay,
    op: attendanceChange,
  }),
  z.strictObject({
    kind: z.literal("attendanceExport"),
    actor: id,
    guildId: id,
    report: attendanceExport,
  }),
  z.strictObject({ kind: z.literal("view"), actor: id, guildId: id }),
  z.strictObject({ kind: z.literal("update"), actor: id, guildId: id, op: change }),
]);
function api(client, db, key) {
  if (!/^[a-f0-9]{64}$/.test(key || "")) throw new Error("INTERNAL_API_SECRET を確認してください。");
  const app = express();
  app.disable("x-powered-by");
  const expected = Buffer.from("Bearer " + key);
  const read = limiter(75, 60000);
  const download = limiter(6, 60000);
  const write = limiter(15, 60000);
  // Loopback only. Do not expose guild information or call Discord for probes.
  app.get("/health", (_req, res) => res.status(client.isReady() ? 204 : 503).end());
  app.post(
    "/internal",
    (req, res, next) => {
      const provided = Buffer.from(req.get("authorization") || "");
      if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
        return res.status(401).json({ error: "内部 API の認証に失敗しました。" });
      }
      next();
    },
    express.json({ limit: "40kb", inflate: false }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const parsed = request.safeParse(req.body);
      check(parsed.success, "リクエストの形式が不正です。");
      const input = parsed.data;
      check(
        (input.kind === "update" || input.kind === "attendanceWrite" ? write : read)(input.actor),
        "1分ほど待ってから再試行してください。",
        429,
      );
      const ready = client.isReady();
      const status = {
        ready,
        ping: ready && client.ws.ping >= 0 ? client.ws.ping : null,
        count: ready ? client.guilds.cache.size : null,
        since: ready ? client.readyTimestamp : null,
      };
      if (input.kind === "status") return res.json(status);
      check(ready, "Bot の接続を待っています。", 503);
      if (input.kind === "attendanceExport") {
        check(download(input.actor), "1分ほど待ってから再試行してください。", 429);
        const guild = client.guilds.cache.get(input.guildId);
        const bytes = await exportAttendance(db, guild, input);
        return res.type(excelType).send(bytes);
      }
      if (input.kind === "list") {
        const managers = new Set(input.ids);
        const organizers = await organizerGuilds(db, client, input.actor, input.others);
        const ids = new Set([...managers, ...organizers]);
        return res.json({
          status,
          guilds: client.guilds.cache
            .filter((g) => g.available && ids.has(g.id))
            .map((g) => ({
              id: g.id,
              attendanceOnly: !managers.has(g.id),
              name: g.name,
              icon: g.iconURL({ size: 128 }),
              members: g.memberCount,
            })),
        });
      }
      if (
        input.kind === "organizerView" ||
        input.kind === "attendance" ||
        input.kind === "attendanceWrite"
      ) {
        const guild = client.guilds.cache.get(input.guildId);
        if (input.kind === "organizerView") {
          await authorizeOrganizer(db, guild, input.actor);
          return res.json({ attendanceOnly: { id: guild.id, name: guild.name } });
        }
        return res.json(await attendanceDashboard(db, guild, input));
      }
      const ctx = await authorize(client, input.guildId, input.actor);
      if (input.kind === "update") await mutate(db, ctx, input.op);
      res.json({ status, guild: await overview(db, ctx) });
    },
  );
  app.use((err, _req, res, _next) => {
    if (err instanceof Problem) return res.status(err.status).json({ error: err.message });
    if (err.type === "entity.too.large" || err.type === "entity.parse.failed")
      return res.status(400).json({ error: "入力を確認してください。" });
    if ([10004, 10007, 50001, 50013].includes(err.code))
      return res.status(403).json({ error: "参加状況と権限を確認してください。" });
    console.error("Internal request failed", err.name, err.code);
    res.status(502).json({ error: "処理結果を確認できません。再読み込みしてください。" });
  });
  return app;
}
module.exports = { api };
