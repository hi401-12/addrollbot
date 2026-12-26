import { getToken } from "next-auth/jwt";
import {
  attendanceChange,
  attendanceDay,
  attendanceExport,
  excelType,
  exportFilename,
} from "@/lib/attendance.mjs";
import { change, id } from "@/lib/contracts.mjs";
import { allowedGuilds, body, checkWrite, Failure, limits } from "@/lib/guard";

const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });

export async function endpoint(req: Request, area: "attendance" | "manage" | "export") {
  try {
    const { AUTH_URL, AUTH_SECRET, BOT_API_URL, INTERNAL_API_SECRET } = process.env;
    if (
      !AUTH_URL ||
      !AUTH_SECRET ||
      !INTERNAL_API_SECRET ||
      !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(BOT_API_URL || "")
    ) {
      throw new Failure(503, "Web の環境設定を確認してください。");
    }
    const origin = new URL(AUTH_URL).origin;
    const write = req.method === "POST";
    if (write) checkWrite(req, origin);
    const token = await getToken({
      req,
      secret: AUTH_SECRET,
      secureCookie: origin.startsWith("https:"),
    });
    const actor = token?.discordId;
    if (
      !token ||
      typeof actor !== "string" ||
      !id.safeParse(actor).success ||
      typeof token.access !== "string" ||
      typeof token.until !== "number" ||
      token.until <= Date.now() / 1000
    ) {
      throw new Failure(401, "もう一度ログインしてください。");
    }
    limits(actor, 60);
    if (write) limits("write:" + actor, 12);
    const query = new URL(req.url).searchParams;
    const guildId = query.get("guild") ?? undefined;
    if (
      (guildId !== undefined && !id.safeParse(guildId).success) ||
      ((write || area !== "manage") && !guildId)
    ) {
      throw new Failure(400, "サーバー ID が正しくありません。");
    }
    const payload: Record<string, unknown> = { actor, kind: "status" };
    if (area === "export") {
      if (!write) throw new Failure(405, "POST を使用してください。");
      limits("export:" + actor, 6);
      const report = attendanceExport.safeParse(await body(req));
      if (!report.success) throw new Failure(400, "出力対象の日付または年度を確認してください。");
      await allowedGuilds(token.access, guildId);
      Object.assign(payload, { kind: "attendanceExport", guildId, report: report.data });
    } else if (area === "attendance") {
      const day = query.get("day") ?? undefined;
      if ((write || day !== undefined) && !attendanceDay.safeParse(day).success)
        throw new Failure(400, "出席日を確認してください。");
      if (write) {
        const parsed = attendanceChange.safeParse(await body(req));
        if (!parsed.success) throw new Failure(400, "学籍番号、ユーザーID、出席日を確認してください。");
        payload.op = parsed.data;
      }
      // OAuth confirms membership. The bot then checks the actual organizer role.
      await allowedGuilds(token.access, guildId);
      Object.assign(payload, { kind: write ? "attendanceWrite" : "attendance", guildId, day });
    } else if (guildId) {
      const { ids } = await allowedGuilds(token.access, guildId);
      const manager = ids.includes(guildId);
      if (write) {
        if (!manager) throw new Failure(403, "サーバー管理権限が必要です。");
        const parsed = change.safeParse(await body(req));
        if (!parsed.success) throw new Failure(400, "入力した文字数、色、ID を確認してください。");
        payload.op = parsed.data;
      }
      Object.assign(payload, { kind: write ? "update" : manager ? "view" : "organizerView", guildId });
    } else if (query.get("status") !== "1") {
      Object.assign(payload, { kind: "list", ...(await allowedGuilds(token.access)) });
    }
    let res;
    try {
      res = await fetch(BOT_API_URL + "/internal", {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + INTERNAL_API_SECRET },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(area === "export" ? 60000 : 15000),
      });
    } catch {
      throw new Failure(503, "Bot と通信できません。起動状態を確認し、更新してください。");
    }
    if (res.status === 401) throw new Failure(502, "Bot と Web の内部キーを確認してください。");
    if (area === "export" && res.ok) {
      if (res.headers.get("content-type") !== excelType || !res.body)
        throw new Failure(502, "Excel ファイルを生成できませんでした。");
      return new Response(res.body, {
        headers: {
          "Content-Type": excelType,
          "Content-Disposition": 'attachment; filename="' + exportFilename(payload.report) + '"',
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          Vary: "Cookie",
        },
      });
    }
    return json(await res.json(), res.status);
  } catch (e) {
    return e instanceof Failure
      ? json({ error: e.message }, e.status)
      : json({ error: "通信に失敗しました。しばらく待ってから更新してください。" }, 503);
  }
}
