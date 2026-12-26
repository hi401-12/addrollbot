"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { dashboardHeader } from "@/lib/brand.mjs";
import { id } from "@/lib/contracts.mjs";
import { nicknameLabel, normalizeStudent, excelType, exportFilename } from "@/lib/attendance.mjs";
import type {
  AttendanceChange,
  AttendanceExport,
  AttendanceRow,
  Guild,
  Roster,
  Save,
} from "@/lib/types";
import "./attendance.css";

export function OrganizerSettings({
  guild,
  busy,
  save,
  done,
}: {
  guild: Guild;
  busy: boolean;
  save: Save;
  done: boolean;
}) {
  const roles = guild.organizerRoles;
  const saved = roles.filter((r) => r.selected);
  const [selected, setSelected] = useState(saved.map((r) => r.id));
  const [search, setSearch] = useState("");
  const matches = roles.filter(
    (r) => r.name.toLowerCase().includes(search.trim().toLowerCase()) || r.id === search.trim(),
  );
  const changed = roles.some((r) => r.selected !== selected.includes(r.id));
  return (
    <section className="card organizer">
      <details open={!guild.canViewAttendance}>
        <summary className="row">
          <span className="flex gap-2 items-center">
            <ShieldCheck size={19} />
            主催者ロール
          </span>
          <span className="flex gap-2 items-center">
            <small role="status">{done ? "保存しました" : saved.length + " 件設定済み"}</small>
            <ChevronDown size={17} />
          </span>
        </summary>
        <p className="hint mt-4">
          いずれかのロールを持つ全員が出席の閲覧・編集と主催者コマンドの実行を行えます。学年ロールや Bot
          のロールは対象外です。
        </p>
        <div className="search">
          <Search size={17} />
          <input
            aria-label="ロールを検索"
            placeholder="ロール名またはIDで検索"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="role-checks">
          {matches.map((r) => (
            <label key={r.id} className="flex items-center gap-3">
              <input
                type="checkbox"
                disabled={busy}
                checked={selected.includes(r.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? [...selected, r.id] : selected.filter((x) => x !== r.id),
                  )
                }
              />
              <span>
                {r.name}
                <small className="block">{r.id}</small>
              </span>
            </label>
          ))}
          {!matches.length && (
            <p className="hint">
              {roles.length
                ? "一致するロールがありません。"
                : "Discord で主催者用のロールを作成し、画面を更新してください。"}
            </p>
          )}
        </div>
        <div className="row mt-4">
          <small>{selected.length} 件選択中</small>
          <button
            className="primary"
            disabled={busy || !changed}
            onClick={() => {
              if (
                selected.length ||
                window.confirm(
                  "主催者ロールをすべて解除しますか？ 全員が出席管理を利用できなくなります。",
                )
              )
                void save({ kind: "organizers", roleIds: selected });
            }}
          >
            ロールを保存
          </button>
        </div>
      </details>
      {!guild.canViewAttendance && (
        <p className="hint pt-3">
          管理者も、出席記録を開くには主催者ロールが必要です。Discord
          で自分に付与したら画面を更新してください。
        </p>
      )}
    </section>
  );
}

type Action = { kind: "add" } | { kind: "edit" | "cancel"; row: AttendanceRow };
const titles = { add: "出席を追加", edit: "出席を修正", cancel: "出席を取り消す" };
const success = {
  add: "出席を追加しました",
  edit: "出席を修正しました",
  cancel: "出席を取り消しました",
};

function RecordDialog({
  action,
  data,
  busy,
  error,
  close,
  submit,
}: {
  action: Action;
  data: Roster;
  busy: boolean;
  error: string;
  close: () => void;
  submit: (op: AttendanceChange) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const row = action.kind === "add" ? undefined : action.row;
  const [number, setNumber] = useState(row?.studentNumber ?? "");
  const [user, setUser] = useState(row?.userId ?? "");
  const [day, setDay] = useState(data.day);
  const [problem, setProblem] = useState("");
  const cancel = action.kind === "cancel";
  const required = row?.method === "code";
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  function confirmAction() {
    const studentNumber = normalizeStudent(number);
    const userId = user.trim() || null;
    if (!cancel) {
      if (!/^[0-9]{5}$/.test(studentNumber))
        return setProblem("学籍番号は5桁の数字で入力してください。");
      if ((userId || required) && !id.safeParse(userId).success)
        return setProblem("DiscordユーザーIDを数字で入力してください。");
    }
    setProblem("");
    if (!row) return submit({ kind: "add", studentNumber, userId });
    const previous = { id: row.id, studentNumber: row.studentNumber, userId: row.userId };
    submit(
      cancel
        ? { kind: "cancel", previous }
        : { kind: "edit", previous, studentNumber, userId, newDay: day },
    );
  }
  return (
    <dialog
      ref={dialog}
      className="card attendance-dialog"
      aria-labelledby="record-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) confirmAction();
        }}
      >
        <div>
          <p className="eyebrow">{data.day}　日本時間</p>
          <h2 id="record-title">{titles[action.kind]}</h2>
        </div>
        {cancel ? (
          <p>
            学籍番号 <strong>{row?.studentNumber}</strong>{" "}
            の出席記録を削除します。この操作は元に戻せません。
          </p>
        ) : (
          <>
            {row && (
              <label>
                出席日
                <input
                  type="date"
                  value={day}
                  min={data.start}
                  max={data.today}
                  required
                  onChange={(e) => setDay(e.target.value)}
                />
              </label>
            )}
            <label>
              学籍番号（5桁）
              <input
                required
                inputMode="numeric"
                autoComplete="off"
                maxLength={32}
                value={number}
                placeholder="例　00123"
                onChange={(e) => setNumber(e.target.value)}
              />
            </label>
            <label>
              DiscordアカウントID（{required ? "必須" : "任意"}）
              <input
                inputMode="numeric"
                autoComplete="off"
                required={required}
                value={user}
                maxLength={20}
                onChange={(e) => setUser(e.target.value)}
              />
            </label>
            <p className="hint">
              {required
                ? "コードで登録された出席にはアカウントの連携が必要です。"
                : "IDを省略すると学籍番号だけで記録します。"}
              {row && "元の登録日時と登録方法は変わりません。"}
            </p>
          </>
        )}
        {(problem || error) && (
          <p className="warning" role="alert">
            {problem || error}
          </p>
        )}
        <div className="row">
          <button type="button" className="secondary" onClick={close} disabled={busy}>
            戻る
          </button>
          <button type="submit" className={cancel ? "primary remove" : "primary"} disabled={busy}>
            {busy ? "処理中…" : titles[action.kind]}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function shiftDay(day: string, offset: number) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
export function Attendance({ guildId, revision }: { guildId: string; revision: number }) {
  const [data, setData] = useState<Roster>();
  const [initialReminder, setInitialReminder] = useState(true);
  const [action, setAction] = useState<Action>();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState<AttendanceExport["scope"]>();
  const [notice, setNotice] = useState("");
  const request = useRef<AbortController | null>(null);
  const selectedDay = useRef<string | undefined>(undefined);
  const load = useCallback(
    async (day?: string, op?: AttendanceChange) => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      const { signal } = controller;
      setExporting(undefined);
      setBusy(true);
      setError("");
      setNotice("");
      if (!op) setAction(undefined);
      try {
        const r = await fetch("/api/attendance?guild=" + guildId + (day ? "&day=" + day : ""), {
          cache: "no-store",
          signal,
          ...(op
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json", [dashboardHeader]: "dashboard" },
                body: JSON.stringify(op),
              }
            : {}),
        });
        if (signal.aborted) return;
        if (r.status === 401 || r.status === 403 || r.status === 412 || (!op && r.status === 400)) {
          if (r.status === 400) selectedDay.current = undefined;
          setAction(undefined);
          setData(undefined);
          setSearch("");
        }
        const result = await r.json();
        if (signal.aborted) return;
        if (!r.ok) {
          setError(result.error || "出席記録を確認できませんでした。");
          return;
        }
        selectedDay.current = result.day;
        setData(result);
        setAction(undefined);
        if (op?.kind === "reminder") {
          setNotice(
            op.enabled ? "年度末のDM通知をオンにしました。" : "年度末のDM通知をオフにしました。",
          );
        } else {
          setSearch("");
          if (op) setNotice(success[op.kind]);
        }
      } catch {
        if (!signal.aborted) setError("通信に失敗しました。再度操作する前に画面を更新してください。");
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    },
    [guildId],
  );
  useEffect(() => {
    void load(selectedDay.current);
    return () => request.current?.abort();
  }, [load, revision]);
  async function download(report: AttendanceExport) {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setBusy(true);
    setExporting(report.scope);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/attendance/export?guild=" + guildId, {
        method: "POST",
        cache: "no-store",
        signal,
        headers: { "Content-Type": "application/json", [dashboardHeader]: "dashboard" },
        body: JSON.stringify(report),
      });
      if (signal.aborted) return;
      if (!response.ok) {
        if ([400, 401, 403].includes(response.status)) {
          setData(undefined);
          setSearch("");
          selectedDay.current = undefined;
        }
        const result = await response.json();
        if (!signal.aborted) setError(result.error || "Excel ファイルを作成できませんでした。");
        return;
      }
      if (response.headers.get("content-type") !== excelType) throw new Error("Unexpected content type");
      const blob = await response.blob();
      if (signal.aborted) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = exportFilename(report);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      setNotice(link.download + " のダウンロードを開始しました。");
    } catch {
      if (!signal.aborted) setError("ダウンロードに失敗しました。画面を更新して再試行してください。");
    } finally {
      if (!signal.aborted) {
        setBusy(false);
        setExporting(undefined);
      }
    }
  }
  function exportButton(report: AttendanceExport, label: string) {
    const pending = exporting === report.scope;
    return (
      <button className="excel-download" disabled={busy} onClick={() => download(report)}>
        {pending ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
        {pending ? "作成中…" : label}
      </button>
    );
  }
  const open = (value?: Action) => {
    setAction(value);
    setError("");
    setNotice("");
  };
  const term = normalizeStudent(search).toLowerCase();
  const rows =
    data?.rows.filter(
      (r) =>
        r.studentNumber.includes(term) ||
        r.userId?.includes(term) ||
        normalizeStudent(r.serverNickname ?? "").toLowerCase().includes(term),
    ) ?? [];
  const manual = data?.rows.filter((r) => r.method === "manual").length ?? 0;
  return (
    <div className="attendance">
      {error && !action && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="saved">
          <ClipboardCheck size={17} />
          {notice}
        </p>
      )}
      {!data && busy && (
        <p role="status" className="hint">
          出席記録を取得中…
        </p>
      )}
      {data && (
        <>
          <div className="row attendance-tools">
            <div className="date-controls">
              <button
                className="icon"
                aria-label="前日"
                disabled={busy || data.day <= data.start}
                onClick={() => load(shiftDay(data.day, -1))}
              >
                <ChevronLeft size={17} />
              </button>
              <input
                type="date"
                aria-label="出席日"
                value={data.day}
                min={data.start}
                max={data.today}
                disabled={busy}
                onChange={(e) => {
                  if (e.target.value && e.target.validity.valid) void load(e.target.value);
                }}
              />
              <button
                className="icon"
                aria-label="翌日"
                disabled={busy || data.day >= data.today}
                onClick={() => load(shiftDay(data.day, 1))}
              >
                <ChevronRight size={17} />
              </button>
              <button className="secondary" disabled={busy} onClick={() => load()}>
                今日
              </button>
            </div>
            <button className="primary" disabled={busy} onClick={() => open({ kind: "add" })}>
              <Plus size={17} />
              出席を追加
            </button>
          </div>
          <div className="attendance-stats">
            <section className="card">
              <div className="row">
                <h3>
                  <ClipboardCheck size={18} />
                  選択日の出席
                </h3>
                <strong>
                  {data.rows.length}
                  <small> 人</small>
                </strong>
              </div>
              <p className="hint">
                コード {data.rows.length - manual} 人　·　手動 {manual} 人
              </p>
              {exportButton({ scope: "daily", day: data.day }, "日別 Excel")}
            </section>
            <section className="card">
              <div className="row">
                <h3>
                  <Users size={18} />
                  {data.start.slice(0, 4)}年度
                </h3>
                <strong>
                  {data.total}
                  <small> 件</small>
                </strong>
              </div>
              <p className="hint" title="実人数は学籍番号で集計">
                延べ出席数　·　<span className="whitespace-nowrap">実人数 {data.unique} 人</span>
              </p>
              {exportButton({ scope: "annual", year: data.start.slice(0, 4) }, "年度別 Excel")}
            </section>
          </div>
          <p className="hint export-hint">
            Excel
            には検索条件にかかわらず、対象期間の全員が含まれます。出席率はコード発行日のみで計算します。
          </p>
          <section className="card reminder-settings">
            <div className="row">
              <h3 id="reminder-label">
                <Bell size={17} />
                年度末のDM通知
              </h3>
              <button
                type="button"
                role="switch"
                className="switch"
                aria-labelledby="reminder-label"
                aria-describedby="reminder-info"
                aria-checked={data.reminderSaved ? data.reminder : initialReminder}
                disabled={busy}
                onClick={() => {
                  if (!data.reminderSaved) setInitialReminder((v) => !v);
                  else void load(data.day, { kind: "reminder", enabled: !data.reminder });
                }}
              />
            </div>
            <p className="hint" id="reminder-info">
              毎年3月25日と31日の18時（日本時間）に、このサーバーの出席リストの保存をDMでお知らせします。
              {data.reminderSaved
                ? data.reminder
                  ? "通知はオンです。"
                  : "通知はオフです。"
                : "保存するまでDMは送信されません。"}
            </p>
            {!data.reminderSaved && (
              <div className="row flex-wrap my-3">
                <small>未確定　·　{initialReminder ? "オン" : "オフ"}を選択中</small>
                <button
                  className={initialReminder ? "primary" : "secondary"}
                  disabled={busy}
                  onClick={() => load(data.day, { kind: "reminder", enabled: initialReminder })}
                >
                  {initialReminder ? "DMを許可して保存" : "オフで保存"}
                </button>
              </div>
            )}
            <p className="hint">
              <strong>{Number(data.start.slice(0, 4)) + 1}年4月1日 0時</strong>{" "}
              に今年度の出席記録を削除します。必要な場合は前日までに年度別 Excel を保存してください。
            </p>
          </section>
          <section className="card roster" aria-busy={busy}>
            <div className="row roster-top">
              <div>
                <h3>出席リスト</h3>
                <small>
                  {data.day.replaceAll("-", "/")}（日本時間）{term && "　" + rows.length + " 人が一致"}
                </small>
              </div>
              <div className="search">
                <Search size={17} />
                <input
                  aria-label="学籍番号・ID・ニックネームで検索"
                  value={search}
                  placeholder="学籍番号・ID・ニックネームで検索"
                  onChange={(e) => setSearch(e.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>
            {rows.length ? (
              <table>
                <thead>
                  <tr>
                    <th>学籍番号</th>
                    <th>サーバーニックネーム / Discord ID</th>
                    <th>登録日時</th>
                    <th>方法</th>
                    <th className="text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.studentNumber}</strong>
                      </td>
                      <td>
                        <bdi>{nicknameLabel(r)}</bdi>
                        {r.userId && <small className="account-id">ID {r.userId}</small>}
                      </td>
                      <td>
                        <time dateTime={r.registeredAt}>
                          {r.registeredAt.slice(0, 10).replaceAll("-", "/")}{" "}
                          {r.registeredAt.slice(11, 16)}
                        </time>
                      </td>
                      <td>
                        <span className={"method " + r.method}>
                          {r.method === "code" ? "コード" : "手動"}
                        </span>
                      </td>
                      <td>
                        <div className="actions">
                          <button
                            className="icon"
                            disabled={busy}
                            title="修正"
                            aria-label={r.studentNumber + " を修正"}
                            onClick={() => open({ kind: "edit", row: r })}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            className="icon danger"
                            disabled={busy}
                            title="取り消し"
                            aria-label={r.studentNumber + " を取り消す"}
                            onClick={() => open({ kind: "cancel", row: r })}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="hint text-center py-8">
                {term ? "検索に一致する出席者はいません。" : "この日の出席記録はまだありません。"}
              </p>
            )}
          </section>
          {action && (
            <RecordDialog
              action={action}
              data={data}
              busy={busy}
              error={error}
              close={() => open()}
              submit={(op) => load(data.day, op)}
            />
          )}
        </>
      )}
    </div>
  );
}
