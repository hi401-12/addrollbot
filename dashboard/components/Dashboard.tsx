"use client";
import { botName, dashboardHeader } from "@/lib/brand.mjs";
import { useEffect, useState, useCallback } from "react";
import {
  Activity,
  ArrowRight,
  ChevronLeft,
  ClipboardCheck,
  Circle,
  Hash,
  History,
  LayoutGrid,
  LoaderCircle,
  PanelsTopLeft,
  RefreshCw,
  Search,
  Server,
  Slash,
  Users,
  Zap,
} from "lucide-react";
import { Brand, Logout } from "./Account";
import { Attendance, OrganizerSettings } from "./Attendance";
import Panels from "./Panels";
import type { Change, Entry, Guild, Server as ServerInfo, Status } from "@/lib/types";

const tabs = [
  { name: "概要", icon: LayoutGrid },
  { name: "学年ロール", icon: PanelsTopLeft },
  { name: "コマンド", icon: Slash },
  { name: "操作ログ", icon: History },
  { name: "出席管理", icon: ClipboardCheck },
];
const commands = {
  ping: "Bot の応答速度を表示",
  help: "利用できるコマンドを一覧表示",
  serverinfo: "サーバー名とメンバー数を表示",
};
const date = (v: string | number) =>
  new Date(v).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
function StatusBar({ status }: { status?: Status }) {
  return (
    <div className="status" aria-label="Bot ステータス">
      <span className={status?.ready ? "online" : ""}>
        <i />
        {!status ? "状態不明" : status.ready ? "オンライン" : "未接続"}
      </span>
      <span>
        <Activity size={15} />
        {status?.ping ?? "—"} ms
      </span>
      <span>
        <Server size={15} />
        {status?.count ?? "—"} サーバー
      </span>
      {status?.since && <span>{date(status.since)} 接続</span>}
    </div>
  );
}
function HistoryList({ entries }: { entries: Entry[] }) {
  return (
    <div>
      {entries.length === 0 ? (
        <p className="hint py-6">まだ操作履歴はありません。</p>
      ) : (
        entries.map((e) => (
          <div className="record" key={e.id}>
            <span className="glyph">
              <History size={17} />
            </span>
            <div>
              {e.action}
              <small className="block">ID　{e.actor}</small>
            </div>
            <time>{date(e.createdAt)}</time>
          </div>
        ))
      )}
    </div>
  );
}
export default function Dashboard({
  guildId,
  user,
  showAttendance,
}: {
  guildId?: string;
  user: string;
  showAttendance?: boolean;
}) {
  const [tab, setTab] = useState(showAttendance ? 4 : 0);
  const [guild, setGuild] = useState<Guild>();
  const [attendanceOnly, setAttendanceOnly] = useState<{ id: string; name: string }>();
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<ServerInfo[]>();
  const [status, setStatus] = useState<Status>();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const load = useCallback(
    async (op?: Change, signal?: AbortSignal) => {
      setBusy(true);
      setError("");
      setDone(false);
      try {
        const url = guildId ? "/api/manage?guild=" + guildId : "/api/manage";
        const r = await fetch(url, {
          signal,
          cache: "no-store",
          ...(op
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json", [dashboardHeader]: "dashboard" },
                body: JSON.stringify(op),
              }
            : {}),
        });
        const data = await r.json();
        if (!r.ok) {
          if (r.status === 401 || r.status === 403) {
            setGuild(undefined);
            setAttendanceOnly(undefined);
            setList(undefined);
          }
          if (r.status >= 500) {
            setStatus(undefined);
            const health = await fetch("/api/manage?status=1", { cache: "no-store", signal }).catch(
              () => null,
            );
            if (health?.ok) setStatus(await health.json());
          }
          throw new Error(data.error);
        }
        setStatus(data.status);
        setGuild(data.guild);
        setAttendanceOnly(data.attendanceOnly);
        if (data.attendanceOnly) setTab(4);
        setRevision((n) => n + 1);
        setList(data.guilds);
        if (op) setDone(true);
        return true;
      } catch (e) {
        if (!signal?.aborted) {
          setError(e instanceof Error ? e.message : "接続に失敗しました。");
          if (op) window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return false;
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [guildId],
  );
  useEffect(() => {
    const ctrl = new AbortController();
    void load(undefined, ctrl.signal);
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/manage?status=1", { signal: ctrl.signal, cache: "no-store" });
        if (r.status === 401) {
          setGuild(undefined);
          setAttendanceOnly(undefined);
          setList(undefined);
          setError("再ログインしてください。");
        }
        setStatus(r.ok ? await r.json() : undefined);
      } catch {
        setStatus(undefined);
      }
    }, 30000);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
  }, [load]);
  useEffect(() => {
    if (!done) return;
    const timeout = setTimeout(() => setDone(false), 3000);
    return () => clearTimeout(timeout);
  }, [done]);
  const filtered = list?.filter((s) => s.name.toLowerCase().includes(search.trim().toLowerCase()));
  const update = (
    <button className="icon" aria-label="更新" title="更新" disabled={busy} onClick={() => load()}>
      <RefreshCw size={17} className={busy ? "animate-spin" : ""} />
    </button>
  );
  const stats = guild
    ? [
        { name: "メンバー", icon: Users, n: guild.memberCount },
        { name: "オンライン（概算）", icon: Circle, n: guild.online },
        { name: "チャンネル", icon: Hash, n: guild.channelCount },
        { name: "設置済みパネル", icon: PanelsTopLeft, n: guild.panels.length },
      ]
    : [];
  return (
    <>
      <header>
        <Brand />
        <div className="flex items-center gap-3">
          <span className="username">{user}</span>
          <Logout />
        </div>
      </header>
      <div className={guildId ? "shell" : "picker"}>
        {guildId && (
          <aside>
            <a className="back" href="/dashboard">
              <ChevronLeft size={16} />
              サーバー選択
            </a>
            <p className="eyebrow">SERVER</p>
            <strong>{guild?.name || attendanceOnly?.name || "サーバー管理"}</strong>
            <nav>
              {tabs.map(
                ({ name, icon: Icon }, index) =>
                  (guild || (attendanceOnly && index === 4)) && (
                    <button
                      key={name}
                      aria-current={index === tab ? "page" : undefined}
                      onClick={() => {
                        setTab(index);
                        setDone(false);
                      }}
                    >
                      <Icon size={18} />
                      {name}
                    </button>
                  ),
              )}
            </nav>
          </aside>
        )}
        <main className="content">
          <div className="row mb-5">
            {attendanceOnly ? <span className="hint">主催者専用</span> : <StatusBar status={status} />}
            {update}
          </div>
          {error && (
            <div role="alert" className="warning">
              {error}
            </div>
          )}
          {done && tab !== 4 && (
            <div role="status" className="toast">
              設定を保存しました
            </div>
          )}
          {busy && !guild && !attendanceOnly && !list && (
            <p className="hint flex gap-2">
              <LoaderCircle className="animate-spin" size={20} />
              サーバー情報を取得中
            </p>
          )}
          {!guildId && filtered && (
            <>
              <h1>サーバーを選択</h1>
              <p className="hint">
                {botName} が参加し、あなたが管理権限または主催者ロールを持つサーバーです。
              </p>
              <div className="search">
                <Search size={18} />
                <input
                  aria-label="サーバー名で検索"
                  placeholder="サーバー名で検索"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="servers">
                {filtered.map((s) => (
                  <a key={s.id} className="card server" href={"/dashboard/" + s.id}>
                    {s.icon ? (
                      <img alt="" width={52} height={52} src={s.icon} />
                    ) : (
                      <span className="avatar">{Array.from(s.name)[0]}</span>
                    )}
                    <div>
                      <h3>{s.name}</h3>
                      <small>
                        {s.attendanceOnly
                          ? "出席管理のみ"
                          : "メンバー " + s.members.toLocaleString("ja-JP") + "人"}
                      </small>
                    </div>
                    <ArrowRight size={20} />
                  </a>
                ))}
              </div>
              {!filtered.length && (
                <div className="card hint">
                  {search
                    ? "一致するサーバーがありません。"
                    : "管理できるサーバーがありません。Bot の参加状況と権限をご確認ください。"}
                </div>
              )}
            </>
          )}
          {guild && (
            <>
              <div className="heading">
                <p className="eyebrow">{guild.name}</p>
                <h1>{tabs[tab].name}</h1>
              </div>
              {tab !== 4 && !guild.canManageRoles && (
                <div className="warning">Bot に「ロールの管理」権限を付与してください。</div>
              )}
              {tab === 0 && (
                <>
                  <div className="stats">
                    {stats.map(({ name, n, icon: Icon }) => (
                      <div className="card metric" key={name}>
                        <span className="glyph">
                          <Icon size={19} />
                        </span>
                        <p>{name}</p>
                        <strong>{n?.toLocaleString("ja-JP") ?? "—"}</strong>
                      </div>
                    ))}
                  </div>
                  <section className="banner">
                    <div>
                      <p className="eyebrow">ROLE PANEL</p>
                      <h2>学年ロールの管理</h2>
                      <p>
                        登録ロール {guild.roleCount} 件　·　受付{guild.config.enabled ? "中" : "停止中"}
                      </p>
                    </div>
                    <button className="primary" onClick={() => setTab(1)}>
                      パネル設定 <ArrowRight size={17} />
                    </button>
                  </section>
                  <section className="card">
                    <div className="row">
                      <h3>最近の操作</h3>
                      <button className="link" onClick={() => setTab(3)}>
                        すべて見る <ArrowRight size={14} />
                      </button>
                    </div>
                    <HistoryList entries={guild.history.slice(0, 4)} />
                  </section>
                </>
              )}
              {tab === 1 && <Panels guild={guild} busy={busy} save={load} />}
              {tab === 2 && (
                <section className="card">
                  <h3>スラッシュコマンド</h3>
                  <p className="hint">
                    オフにしたコマンドは実行時に無効と案内します。Discord の候補には残ります。
                  </p>
                  {(Object.keys(commands) as (keyof typeof commands)[]).map((name) => (
                    <div key={name} className="row line">
                      <div>
                        <b className="cmd">/{name}</b>
                        <p className="hint">{commands[name]}</p>
                      </div>
                      <button
                        className="switch"
                        role="switch"
                        aria-label={"/" + name}
                        aria-checked={guild.config[name]}
                        disabled={busy}
                        onClick={() => load({ kind: "command", name, value: !guild.config[name] })}
                      />
                    </div>
                  ))}
                </section>
              )}
              {tab === 3 && (
                <section className="card">
                  <div className="row">
                    <h3>操作・コマンド履歴</h3>
                    <Zap size={18} />
                  </div>
                  <p className="hint">直近50件まで表示・日本時間</p>
                  <HistoryList entries={guild.history} />
                </section>
              )}
            </>
          )}
          {tab === 4 && guildId && (guild || attendanceOnly) && (
            <>
              {attendanceOnly && (
                <div className="heading">
                  <p className="eyebrow">{attendanceOnly.name}</p>
                  <h1>出席管理</h1>
                </div>
              )}
              {guild && (
                <OrganizerSettings
                  done={done}
                  key={guild.organizerRoles
                    .filter((r) => r.selected)
                    .map((r) => r.id)
                    .join(",")}
                  guild={guild}
                  busy={busy}
                  save={load}
                />
              )}
              {(attendanceOnly || guild?.canViewAttendance) && (
                <Attendance key={guildId} guildId={guildId} revision={revision} />
              )}
            </>
          )}
        </main>
      </div>
    </>
  );
}
