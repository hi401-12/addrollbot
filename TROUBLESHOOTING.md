# AddRollBot のエラー対処ガイド

Windows の PowerShell で使う手順です。エラー文の一部を Ctrl + F で検索してください。

## 最初に実行中の版を確認する

Bot を起動したフォルダで、次のコマンドを実行します。別の場所に保存した場合は、1 行目のパスを変更してください。

```powershell
Set-Location "$HOME\addrollbot"
git status -sb
git log -1 --oneline
npm.cmd run
```

| 確認した版 | 起動方法 | 正常時の目印 |
| --- | --- | --- |
| [旧版の main](https://github.com/hi401-12/addrollbot/tree/8f27afac74fad9021aed4af726e3d363c9fd92eb) | `node index.js` | `Bot起動！` |
| [ダッシュボード版の dev](https://github.com/hi401-12/addrollbot/tree/a6839c734c0bcc7ff00e815662fae336899db2bc) | 別々の PowerShell で `npm.cmd run bot` と `npm.cmd run dev` | `Bot connected` と [サーバー選択画面](http://localhost:3000/dashboard) |

今後ブランチの内容が変わったら、`npm.cmd run` の一覧に `bot`、`dev`、`db:setup` があるかで判断できます。旧版で `Missing script: "bot"` や `Error: no test specified` が出る場合、新版のコマンドは使えません。旧版の管理画面にはログイン処理がないため、外部に公開しないでください。

> **作業前の注意**  
> 同じ Bot を旧フォルダ、新フォルダ、ホスティング先で同時に起動しないでください。設定を変更したら、対象の PowerShell で Ctrl + C を押してから再起動します。トークン、秘密鍵、Cookie、認証直後の URL は共有しないでください。

## 1. Bot が起動しない

**旧版で `TOKEN設定: false` と表示される**  
`index.js` と同じ階層の `.env` に `TOKEN` が設定されているか確認します。ホスティング先では、そのサービスの環境変数を確認します。`Dashboard server started` は Web 側の起動だけを示します。

**ダッシュボード版で「Bot 起動失敗。TOKEN、内部キー、DB 初期化を確認してください。」と表示される**  
末尾のエラー名と番号を控え、次の順で確認します。

1. プロジェクト直下の `.env` に Bot の `TOKEN` と `INTERNAL_API_SECRET` があるか確認します。内部キーの条件は「3. Bot と通信できない」を参照してください。
2. `DATABASE_URL` の標準値は `file:./data/bot.db` です。移行後に設定が消えた場合は、先に「10. 設定が消えた」を確認します。
3. データベース（DB）の初期化が必要な場合、Bot と Web を停止します。既存データがあれば `data` フォルダごと別の安全な場所にコピーしてから実行します。

```powershell
npm.cmd run db:setup
npm.cmd run bot
```

`Bot connected` が出れば接続完了です。Web は別の PowerShell から起動します。

## 2. Discord ログイン後に Server error が出る

`There is a problem with the server configuration.` だけでは原因を特定できません。Web 側の PowerShell で `Authentication failed:` に続くエラー名を確認します。

- `dashboard/.env.local` に `AUTH_DISCORD_ID`、`AUTH_DISCORD_SECRET`、`AUTH_SECRET` があるか確認します。ID と Client Secret は同じ Discord アプリのものを使います。
- Windows での標準設定は `AUTH_URL=http://localhost:3000` です。[Discord Developer Portal](https://discord.com/developers/applications) の対象アプリで OAuth2 のリダイレクト先（認証後の戻り先）に `http://localhost:3000/api/auth/callback/discord` を登録します。
- 以前の版で認証に失敗した場合、`dashboard/auth.ts` の Discord 設定に `issuer: "https://discord.com"` があるか確認します。修正版の取得手順は「8. Git で更新できない」にあります。
- Web を再起動し、[ログイン画面](http://localhost:3000/)からやり直します。「送信元を確認できません」と出る場合は、ブラウザーのアドレスと `AUTH_URL` の通信方式、ホスト名、ポート番号をそろえます。

## 3. Bot と通信できない

| 画面のメッセージ | 確認する場所 |
| --- | --- |
| Bot の接続を待っています | Bot 側に `Bot connected` が出るまで待ちます。起動に失敗したら「1」を確認します。 |
| Bot と通信できません | `.env` の `BOT_PORT=3001` と `dashboard/.env.local` の `BOT_API_URL=http://127.0.0.1:3001` の末尾の番号をそろえます。 |
| Bot と Web の内部キーを確認してください | 両ファイルの `INTERNAL_API_SECRET` を同じ値にします。半角の数字と小文字 a〜f で構成される 64 文字です。 |

設定変更後は Bot と Web を両方再起動し、サーバー一覧を更新します。

## 4. サーバーが一覧に表示されない

1. ログインした Discord アカウントが正しいか確認します。
2. 対象サーバーの所有者、または「管理者」「サーバー管理」のいずれかの権限が必要です。
3. 同じサーバーに起動中の Bot が参加しているか確認し、一覧の検索欄を空にして更新します。必要に応じてログインし直してください。

## 5. パネルを設置できない、DiscordAPIError[50013]: Missing Permissions

`50013` は操作に必要な権限の不足を示します。対象チャンネルの個別設定も確認します。

- ダッシュボード版では通常のテキストチャンネルを選択します。操作する人にも閲覧と送信の権限が必要です。
- Bot に「チャンネルを見る」「メッセージを送信」「埋め込みリンク」「メッセージ履歴を読む」を許可します。設置と引き継ぎには「ロールの管理」も必要です。
- 「設置済み」にある場合は、そのパネルを編集します。旧版の投稿が残っている場合は、同じチャンネルで「旧パネルを引き継ぐ」を選び、同じ Bot が投稿したパネルのメッセージ ID を入力します。更新時に本文とデザインが変わるので、元の内容を先に控えてください。
- 通信が途切れたら、再度設置する前に Discord の投稿と「設置済み」を確認します。

## 6. 学年ロールを付与できない

Discord の「サーバー設定」→「ロール」で、Bot に「ロールの管理」があり、Bot の最上位ロールが対象の学年ロールより上にあるか確認します。Bot に「管理者」を付ける必要はありません。

| ダッシュボード版の表示 | 対処法 |
| --- | --- |
| 権限・順位を確認 | 対象は `132回生` のような半角数字 3 桁の回生ロールです。連携サービスが管理するロールや、サーバー権限を持つロールは登録できません。サーバー所有者以外は、自分にも「ロールの管理」と対象より上のロールが必要です。 |
| この回生の既存ロールは管理者の登録が必要です | 参加者が自由に選んでよいロールか、限定チャンネルを閲覧できるようにならないか確認してから「学年ロール」→「既存の回生ロール」で登録します。 |
| 以前のロールを変更できません | 変更前の回生ロールについても、登録時の名前、現在の権限、Bot との順位を確認します。 |
| パネルが無効または未登録です | 「学年ロールの受付」を確認し、該当の投稿が「設置済み」にあるか調べます。 |
| 5分以内に3桁すべてを選択してください | 同じパネルで 3 桁を選び直し、最初の選択から 5 分以内に決定します。 |

## 7. EADDRINUSE で起動できない

ポート（通信に使う番号）を別のプロセスが使用中です。標準では Web が 3000、ダッシュボード版の Bot が 3001 を使います。

```powershell
Get-NetTCPConnection -LocalPort 3000,3001 -State Listen -ErrorAction SilentlyContinue |
    Select-Object LocalAddress, LocalPort, OwningProcess
```

`OwningProcess` はプロセスの識別番号です。以前起動した AddRollBot だと確認できた場合は、元の PowerShell で Ctrl + C を押して停止します。他のアプリを一括終了しないでください。

## 8. Git で更新できない

`Your local changes would be overwritten by merge` が出たら、まず自分の変更を確認します。

```powershell
git status -sb
git diff
git diff --cached
```

必要な変更は別の場所にも保存してください。`git reset --hard` や `git clean` で消さないでください。作業中の変更がなく、先頭行が `dev...origin/dev` であることを確認したら、次のコマンドで更新します。

```powershell
git pull --ff-only
```

履歴が分岐して更新できない場合は、強制的に上書きせず、`git status -sb` とエラー文を確認してください。

## 9. Windows の自動テストが EPERM で失敗する

`tests\integration.test.cjs` の `rmSync` で `data\addroll-test-...` の削除に失敗する場合の手順です。修正版では一時ファイルの代わりにメモリ上のテスト用 DB を使います。

1. 「8」の手順で `dev` を更新します。古い ZIP の展開先でテストしていないか確認します。
2. プロジェクト直下で実行します。

```powershell
Select-String -Path .\tests\integration.test.cjs -SimpleMatch 'file::memory:'
npm.cmd test
```

修正済みの版では検索結果に `file::memory:` が含まれます。確認時の目安は `tests 9`、`pass 9`、`fail 0`、`cancelled 0` です。別の場所で `EPERM` が出たら、失敗した操作とパスを確認します。`data\bot.db` は削除しないでください。

## 10. 設定が消えた、コマンドが使えない

- **移行後に設定やパネルが空になった** — Bot を停止し、旧フォルダと新フォルダの `DATABASE_URL` と保存先を確認します。`.env`、`dashboard/.env.local`、`data` は Git で同期されません。両方のデータを保管してから、使用する DB を決めます。空の DB で旧データを上書きしないでください。
- **このコマンドは無効です** — 対象サーバーの「コマンド」で該当項目を有効にします。動作確認用コマンドは旧版が `!ping`、ダッシュボード版が `/ping` です。

### ダッシュボードの HTTP ステータス早見表

HTTP ステータスは Web の処理結果を表す番号です。同じ番号でも原因が複数あるので、画面のメッセージも確認してください。

| 番号 | 最初に確認すること |
| --- | --- |
| 400 | 入力した文字数、メッセージ ID、色の形式（例 `#5865F2`） |
| 401 | ログインの有効期限。ログインし直す |
| 403 | サーバーやチャンネルの権限、アクセス元と `AUTH_URL` の一致 |
| 409 | 処理中の操作や登録済みのパネル。再読み込みして結果を確認する |
| 429 | 操作回数の制限。連打せず 1 分ほど待つ。Discord 側の制限が続く場合はさらに待つ |
| 502 | 内部キーの一致、Bot 側のエラー。再送前に操作結果を確認する |
| 503 | Bot の接続状態、Web の環境設定、Discord との通信 |

解決しない場合は、どの操作で発生したか、使用中のブランチ、`git log -1 --oneline` の結果、秘密情報を伏せたエラー名と番号を控えてください。

参考資料 · [Discord のエラー番号](https://docs.discord.com/developers/topics/opcodes-and-status-codes) · [ロールの順位と権限](https://docs.discord.com/developers/topics/permissions) · [Node.js のエラー](https://nodejs.org/api/errors.html)
