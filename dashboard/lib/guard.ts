import { dashboardHeader } from "./brand.mjs";
import { id } from "./contracts.mjs";

export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const counters = new Map<string, { until: number; n: number }>();
export function limits(key: string, max: number) {
  const now = Date.now();
  if (counters.size >= 5000) {
    for (const [k, v] of counters) if (v.until <= now) counters.delete(k);
    if (counters.size >= 5000 && !counters.has(key))
      throw new Failure(429, "アクセスが集中しています。");
  }
  const entry = counters.get(key);
  if (!entry || now >= entry.until) counters.set(key, { n: 1, until: now + 60000 });
  else if (++entry.n > max) throw new Failure(429, "1分ほど待ってから操作してください。");
}
export function checkWrite(req: Request, origin: string) {
  if (
    req.headers.get("origin") !== origin ||
    req.headers.get(dashboardHeader) !== "dashboard" ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  ) {
    throw new Failure(403, "送信元を確認できません。正規のURLから開き直してください。");
  }
}
export async function body(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new Failure(400, "入力がありません。");
  let bytes = 0;
  let value = "";
  const decoder = new TextDecoder();
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.length;
    if (bytes > 8192) {
      await reader.cancel();
      throw new Failure(413, "データが大きすぎます。");
    }
    value += decoder.decode(part.value, { stream: true });
  }
  try {
    return JSON.parse(value + decoder.decode());
  } catch {
    throw new Failure(400, "入力形式を確認してください。");
  }
}
type PartialGuild = { id: string; owner: boolean; permissions: string };
export async function allowedGuilds(access: string, target?: string) {
  const ids = new Set<string>();
  const others = new Set<string>();
  let after = "0";
  for (let i = 0; i < 5; i++) {
    const url = "https://discord.com/api/v10/users/@me/guilds?limit=200&after=" + after;
    const res = await fetch(url, {
      headers: { Authorization: "Bearer " + access },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (res.status === 401) throw new Failure(401, "もう一度ログインしてください。");
    if (res.status === 429)
      throw new Failure(429, "Discord のアクセス制限中です。しばらく待ってください。");
    if (!res.ok) throw new Failure(503, "Discord の権限を確認できません。");
    const data: PartialGuild[] = await res.json();
    for (const g of data) {
      if (!id.safeParse(g.id).success) throw new Failure(502, "サーバー情報を取得できません。");
      if (g.owner === true || (BigInt(g.permissions) & 40n) !== 0n) ids.add(g.id);
      else others.add(g.id);
    }
    if (data.length < 200 || (target && (ids.has(target) || others.has(target)))) break;
    const cursor = data.reduce((a, g) => (BigInt(g.id) > BigInt(a) ? g.id : a), after);
    if (cursor === after) break;
    after = cursor;
  }
  if (target && !ids.has(target) && !others.has(target))
    throw new Failure(403, "このサーバーに参加していません。");
  return { ids: [...ids], others: [...others] };
}
