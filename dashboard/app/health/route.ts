export const dynamic = "force-dynamic";

export async function GET() {
  const base = process.env.BOT_API_URL;
  const headers = { "Cache-Control": "no-store" };
  if (base && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base)) {
    try {
      const res = await fetch(base + "/health", {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(2000),
      });
      if (res.status === 204) return new Response("OK", { headers });
    } catch {
      // The bot may still be starting. Railway will retry.
    }
  }
  return new Response("Not ready", { status: 503, headers });
}
