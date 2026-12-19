import { Bot, CircleCheck, CircleDashed } from "lucide-react";

export const dynamic = "force-dynamic";

export default function SetupPage() {
  const env = process.env;
  const checks = [
    { name: "Next.js の起動", ok: true },
    { name: "Web 用の内部キー", ok: Boolean(env.AUTH_SECRET && env.INTERNAL_API_SECRET) },
    { name: "Discord ログイン用の設定値", ok: Boolean(env.AUTH_DISCORD_ID && env.AUTH_DISCORD_SECRET) },
  ];
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl items-center px-5 py-10">
      <section className="w-full rounded-3xl border border-white/10 bg-[#1b1d2a] p-6 shadow-2xl sm:p-10">
        <div className="flex items-center gap-3 font-bold">
          <span className="rounded-xl bg-[#5865f2] p-2"><Bot aria-hidden /></span>
          AddRollBot
        </div>
        <h1 className="mt-8 text-2xl font-bold">開発環境の確認</h1>
        <ul className="my-5 divide-y divide-white/10">
          {checks.map(({ name, ok }) => (
            <li key={name} className="flex items-center justify-between gap-3 py-4 text-sm">
              {name}
              <span className={ok ? "flex shrink-0 gap-1 text-emerald-300" : "flex shrink-0 gap-1 text-amber-200"}>
                {ok ? <CircleCheck size={18} aria-hidden /> : <CircleDashed size={18} aria-hidden />}
                {ok ? "OK" : "未設定"}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm leading-6 text-slate-300">
          この画面では設定値の有無だけを確認します。Discord への接続や Bot の起動は行いません。
        </p>
      </section>
    </main>
  );
}
