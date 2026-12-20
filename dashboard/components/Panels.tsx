"use client";
import { botName } from "@/lib/brand.mjs";
import { useState } from "react";
import { Bot, Check, ChevronDown, Pencil, Trash2, Plus } from "lucide-react";
import { defaultDesign } from "@/lib/contracts.mjs";
import type { Guild, Save, Design } from "@/lib/types";

function Preview({ value }: { value: Design }) {
  return (
    <section className="card preview">
      <div className="flex items-center gap-2">
        <span className="avatar">
          <Bot size={20} />
        </span>
        <b>{botName}</b>
        <small className="badge">アプリ</small>
      </div>
      <div className="embed" style={{ borderColor: value.color }}>
        <b>{value.title || "タイトル"}</b>
        <p className="mt-2 whitespace-pre-wrap">{value.description}</p>
      </div>
      {["百", "十", "一"].map((unit) => (
        <div className="mockSelect" key={unit}>
          {unit}の位を選択
          <ChevronDown size={16} />
        </div>
      ))}
      <span className={"mockBtn " + value.style}>{value.button || "決定"}</span>
      <p className="hint mt-4">Discord での表示イメージ</p>
    </section>
  );
}
export default function Panels({ guild, save, busy }: { guild: Guild; save: Save; busy: boolean }) {
  const [edit, setEdit] = useState("");
  const [channel, setChannel] = useState("");
  const [message, setMessage] = useState("");
  const [importing, setImporting] = useState(false);
  const [value, setValue] = useState<Design>({ ...defaultDesign, style: "green" });
  function reset() {
    setEdit("");
    setChannel("");
    setMessage("");
    setImporting(false);
    setValue({ ...defaultDesign, style: "green" });
  }
  function update(key: keyof Design, text: string) {
    setValue((v) => ({ ...v, [key]: text }));
  }
  return (
    <>
      <div className="card row mb-5">
        <div>
          <h3>学年ロールの受付</h3>
          <p className="hint">オフにすると全パネルのロール付与を一時停止します。</p>
        </div>
        <button
          type="button"
          className="switch"
          role="switch"
          aria-label="学年ロールの受付"
          aria-checked={guild.config.enabled}
          disabled={busy}
          onClick={() => save({ kind: "enabled", value: !guild.config.enabled })}
        />
      </div>
      {guild.candidates.length > 0 && (
        <section className="card mb-5">
          <h3>既存の回生ロール</h3>
          <p className="hint">
            登録したロールは参加者が自由に選択できます。限定チャンネルの閲覧権限も確認してください。未登録のロールは自動では外れません。
          </p>
          {guild.candidates.map((role) => (
            <div className="row line" key={role.id}>
              <span>
                {role.name}
                <small className="block">{role.id}</small>
              </span>
              <button
                className="secondary"
                disabled={busy || !role.eligible}
                onClick={() => {
                  if (confirm(role.name + " を全員が選べるようにしますか？"))
                    void save({ kind: "approve", roleId: role.id });
                }}
              >
                {role.eligible ? "登録" : "権限・順位を確認"}
              </button>
            </div>
          ))}
        </section>
      )}
      {guild.panels.length > 0 && (
        <section className="card mb-5">
          <h3>設置済み</h3>
          {guild.panels.map((p) => (
            <div key={p.messageId} className="row line">
              <div>
                <b># {guild.channels.find((c) => c.id === p.channelId)?.name || "チャンネルなし"}</b>
                <p className="hint">{p.design.title}</p>
              </div>
              <div className="flex gap-2">
                <button
                  aria-label="編集"
                  className="icon"
                  disabled={busy}
                  onClick={() => {
                    setEdit(p.messageId);
                    setChannel(p.channelId);
                    setValue(p.design);
                    setImporting(false);
                    document.getElementById("editor")?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  <Pencil size={17} />
                </button>
                <button
                  aria-label="削除"
                  disabled={busy}
                  className="icon danger"
                  onClick={async () => {
                    if (
                      confirm("Discord のパネルを削除しますか？ 付与済みのロールは残ります。") &&
                      (await save({ kind: "delete", messageId: p.messageId })) &&
                      edit === p.messageId
                    )
                      reset();
                  }}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      <div className="editor" id="editor">
        <form
          className="card space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = edit
              ? await save({ kind: "edit", messageId: edit, design: value })
              : importing
                ? await save({
                    kind: "import",
                    channelId: channel,
                    messageId: message.trim(),
                    design: value,
                  })
                : await save({ kind: "create", channelId: channel, design: value });
            if (ok) reset();
          }}
        >
          <h3>{edit ? "パネルを編集" : "パネルを設置"}</h3>
          <label>
            設置先チャンネル
            <select
              required
              value={channel}
              disabled={!!edit}
              onChange={(e) => setChannel(e.target.value)}
            >
              <option value="">選択してください</option>
              {guild.channels.map((c) => (
                <option
                  key={c.id}
                  value={c.id}
                  disabled={!c.canPost || guild.panels.some((p) => p.channelId === c.id)}
                >
                  # {c.name}
                  {!c.canPost && "（権限不足）"}
                </option>
              ))}
            </select>
          </label>
          {!edit && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={importing}
                onChange={(e) => setImporting(e.target.checked)}
              />
              旧パネルを引き継ぐ
            </label>
          )}
          {importing && (
            <label>
              メッセージ ID（内容を下記の設定に更新）
              <input
                required
                pattern="[1-9][0-9]{16,19}"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
          )}
          <label>
            タイトル
            <input
              required
              maxLength={100}
              value={value.title}
              onChange={(e) => update("title", e.target.value)}
            />
          </label>
          <label>
            説明文
            <textarea
              required
              maxLength={1000}
              rows={4}
              value={value.description}
              onChange={(e) => update("description", e.target.value)}
            />
          </label>
          <label>
            アクセントカラー
            <span className="flex gap-3 items-center mt-2">
              <input
                type="color"
                value={value.color}
                onChange={(e) => update("color", e.target.value)}
              />
              {value.color}
            </span>
          </label>
          <label>
            ボタンの文字
            <input
              required
              maxLength={40}
              value={value.button}
              onChange={(e) => update("button", e.target.value)}
            />
          </label>
          <label>
            ボタンの色
            <select value={value.style} onChange={(e) => update("style", e.target.value)}>
              <option value="green">緑</option>
              <option value="blue">青</option>
              <option value="gray">グレー</option>
              <option value="red">赤</option>
            </select>
          </label>
          <div className="flex gap-2 flex-wrap">
            <button className="primary" disabled={busy || !guild.canManageRoles}>
              {edit ? <Check size={18} /> : <Plus size={18} />}
              {edit ? "変更を保存" : importing ? "引き継いで更新" : "設置する"}
            </button>
            {edit && (
              <button type="button" className="secondary" onClick={reset}>
                キャンセル
              </button>
            )}
          </div>
        </form>
        <Preview value={value} />
      </div>
    </>
  );
}
