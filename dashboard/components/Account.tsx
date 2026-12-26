"use client";
import { botName } from "@/lib/brand.mjs";
import { Bot, ArrowRight, LogOut, ShieldCheck } from "lucide-react";
import { signIn, signOut } from "next-auth/react";

export function Brand() {
  return (
    <a href="/dashboard" className="brand">
      <span>
        <Bot size={25} />
      </span>
      {botName}
    </a>
  );
}
export function Logout() {
  return (
    <button
      className="icon"
      title="ログアウト"
      aria-label="ログアウト"
      onClick={() => signOut({ redirectTo: "/" })}
    >
      <LogOut size={18} />
    </button>
  );
}
export function Login({ configured }: { configured: boolean }) {
  return (
    <main className="entry">
      <div className="welcome">
        <Brand />
        <p className="eyebrow">DISCORD SERVER MANAGEMENT</p>
        <h1>
          サーバー管理を、
          <br />
          ひとつの画面で。
        </h1>
        <p className="intro">
          学年ロールの配布やコマンドの設定、出席の確認ができます。主催者は出席管理だけでも利用できます。
        </p>
        <button
          className="primary"
          disabled={!configured}
          onClick={() => signIn("discord", { redirectTo: "/dashboard" })}
        >
          Discord でログイン <ArrowRight size={19} />
        </button>
        <p className="footnote">
          <ShieldCheck size={17} />
          {configured
            ? "サーバー管理権限か主催者ロールを持つアカウントでログインしてください。"
            : "dashboard/.env.local に Discord の ID と Secret を設定してください。"}
        </p>
      </div>
      <div className="orbit" aria-hidden>
        <div className="planet">
          <Bot size={105} strokeWidth={1.6} />
        </div>
        <i />
        <i />
        <i />
      </div>
    </main>
  );
}
