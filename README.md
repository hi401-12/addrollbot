# extra role bot

Discord で参加者が自分の回生を選べる Bot です。たとえばパネルで **1 → 3 → 2 → 決定** と選ぶと、`132回生` が付きます。管理者はブラウザーから、サーバーごとにパネルの設置やコマンドの設定ができます。

**[管理ダッシュボードを開く](https://extra-role-bot-production.up.railway.app/)** · [稼働確認](https://extra-role-bot-production.up.railway.app/health)

| 目的 | 読む場所 |
| --- | --- |
| 自分の回生を選ぶ、変更する | [回生ロールの選び方](#回生ロールの選び方) |
| Bot の応答を確認する | [スラッシュコマンド](#スラッシュコマンド) |
| サーバーにパネルを置く | [管理ダッシュボード](#管理ダッシュボード) |
| 自分の環境で動かす | [Windows での開発](#windows-での開発) · [Railway での運用](#railway-での運用) |
| 動かないときに調べる | [トラブルシューティング](#トラブルシューティング) · [HTTP ステータス早見表](#http-ステータス早見表) |

## 回生ロールの選び方

サーバーに設置された「学年ロールを選択」パネルを使います。タイトルやボタンの文字はサーバーによって異なります。参加者は管理ダッシュボードへのログイン不要です。

1. 同じパネルで「百の位」「十の位」「一の位」をそれぞれ選びます。
2. 最初の選択から **5分以内** に「決定」を押します。
3. 「132回生 を付与しました。」のような通知が届いたら、サーバー内のプロフィールでロールを確認します。

| 欲しいロール | 百の位 | 十の位 | 一の位 |
| --- | --- | --- | --- |
| `132回生` | 1 | 3 | 2 |
| `012回生` | 0 | 1 | 2 |

**選び直すとき**も、もう一度3桁すべてを選んで確定します。同じサーバーでこの Bot に登録された他の回生ロールは自動で外れます。未登録のロールは残ります。別のパネルで選んだ数字は合算されません。時間切れや Bot の再起動後は、最初から選び直してください。

パネルの結果やエラー通知は操作した本人だけに届きます。付与後のロールは他のメンバーにも見える場合があり、管理者は操作ログで選択した回生を確認できます。

## スラッシュコマンド

サーバーのテキストチャンネルで `/` と入力し、**extra role bot** のコマンドを選んで送信します。追加の引数は不要です。返信はそのチャンネルを閲覧できる人に公開されます。DM では使用できません。

| 入力 | 返ってくる内容 |
| --- | --- |
| `/ping` | Bot の応答速度。表示例 `Pong! 42 ms`。接続直後は測定中と表示される場合があります。 |
| `/help` | そのサーバーで有効なコマンドと説明 |
| `/serverinfo` | サーバー名とメンバー数 |

パネルを置くときは、下記の管理画面を使います。`/` に Bot が出ない場合は [コマンドが表示されないとき](#コマンドが表示されないとき) を確認してください。

## 管理ダッシュボード

### 最初のパネルを設置する

1. Bot がサーバーに参加していることと、下の権限表を確認します。
2. [管理ダッシュボード](https://extra-role-bot-production.up.railway.app/) で「Discord でログイン」を押し、対象のサーバーを選びます。サーバー名でも検索できます。
3. 「学年ロール」を開きます。「概要」から「パネル設定」を押しても開けます。
4. 「学年ロールの受付」をオンにします。「パネルを設置」で通常のテキストチャンネルを選びます。
5. プレビューを確認して「設置する」を押します。「設置済み」と Discord の両方にパネルが表示されたら完了です。

| 対象 | 必要な権限・条件 |
| --- | --- |
| 管理画面を使う人 | サーバー所有者、または「管理者」「サーバー管理」のどちらかを持つ人 |
| パネルを設置する人 | 上記に加え、設置先でチャンネルを閲覧し、投稿できること |
| Bot | 「チャンネルを見る」「メッセージを送信」「埋め込みリンク」「メッセージ履歴を読む」「ロールの管理」 |
| ロールの順番 | 「サーバー設定」→「ロール」で Bot の最上位ロールを、付け外しする回生ロールより上に置く |

Bot に「管理者」を付ける必要はありません。**自己申告で選べるロールです。** 在籍確認や本人確認には使えません。限定チャンネルへの入室や管理権限を、自己選択できるロールだけで許可しないでください。

### パネルの設定例

| 項目 | 入力例 | 入力条件 |
| --- | --- | --- |
| タイトル | 学年ロールを選択 | 1〜100文字 |
| 説明文 | 自分の回生を3桁で選んでください。132回生なら 1 / 3 / 2 | 1〜1,000文字 |
| アクセントカラー | `#8066ff` | `#` に続けて16進数6桁 |
| ボタンの文字 | 決定 | 1〜40文字 |
| ボタンの色 | 緑 | 緑・青・グレー・赤 |

### 設置後の管理

- **編集** — 「設置済み」の鉛筆アイコンを押し、内容を直して「変更を保存」を押します。パネルは1チャンネルにつき1件です。
- **一時停止** — 「学年ロールの受付」をオフにすると、そのサーバー内の全パネルでロール付与が止まります。再開するときはオンに戻します。
- **削除** — 「設置済み」のごみ箱アイコンを押して確認します。パネルの投稿と登録が消え、付与済みのロールは残ります。
- **旧パネルの引き継ぎ** — 同じ Bot が投稿した旧パネルのチャンネルを選び、「旧パネルを引き継ぐ」にチェックを入れます。投稿のメッセージ ID と新しいデザインを入力し、「引き継いで更新」を押します。元の投稿内容が変わるので、先に控えてください。
- **既存ロールの登録** — 同名のロールがすでにある場合、「既存の回生ロール」で権限と公開範囲を確認し、「登録」を押します。同名のロールがない場合、初回の選択時に Bot がサーバー権限のないロールを作成します。

### 設置後の動作確認

テストサーバーで、別のメンバーからも `/ping` の返信が見えることを確認します。次にパネルから `132回生`、続けて `133回生` を選びます。本人にだけ完了通知が届き、登録済みの `132回生` が外れて `133回生` が付けば成功です。

### その他の画面

| 画面 | できること |
| --- | --- |
| 概要 | メンバー数、オンライン数の概算、チャンネル数、パネル数、最近の操作を確認 |
| コマンド | サーバーごとに各コマンドの有効・無効を切り替え。無効でも Discord の候補には残り、実行時に無効と表示 |
| 操作ログ | パネル変更、ロール選択、コマンド実行などの日時・操作内容・ユーザー ID を直近50件まで日本時間で表示 |

操作履歴はサーバーごとに直近300件まで保存されます。画面上部で Bot の接続状態、応答速度、参加サーバー数を確認できます。共有端末で使った後は「ログアウト」を押してください。

## Windows での開発

ここからは **Bot を自分で動かす人向け** です。公開中の Bot を使うだけなら、この作業は不要です。

Bot は Node.js と discord.js、管理画面は Next.js・TypeScript・Tailwind CSS、データ保存は Prisma と SQLite を使います。SQLite はファイルにデータを保存するデータベースです。Bot と管理画面は同じコンピューター内の非公開 API で通信します。

### 1. Discord アプリを準備する

本番と並行してテストするときは、別の開発用 Discord アプリとテスト用サーバーを使います。

1. [Discord Developer Portal](https://discord.com/developers/applications) でアプリを作成または選択します。
2. 「Installation」の「Guild Install」（サーバーへの追加）で `bot` と `applications.commands` を選びます。上の権限表にある Bot 用の権限を設定し、インストール用リンクからテストサーバーに追加します。
3. 「OAuth2」のリダイレクト先に `http://localhost:3000/api/auth/callback/discord` を登録します。OAuth2 は Discord アカウントでログインする仕組みです。管理画面は `identify` と `guilds` を要求します。
4. 同じアプリの Bot Token、Client ID、Client Secret を、次の手順でそれぞれ指定のファイルに入力します。この Bot が指定するインテント（Discord から受け取るイベントの種類）は `Guilds` のみです。特権インテントの追加は不要です。

### 2. 初回セットアップ

[Node.js](https://nodejs.org/) 24 系と [Git](https://git-scm.com/downloads/win) を用意します。このリポジトリの「Code」→「HTTPS」で URL をコピーし、PowerShell で次を実行します。すでに手元にある場合は、そのフォルダを開いて `node --version` から進めてください。

```powershell
$repo = Read-Host "GitHub の HTTPS URL を貼り付けてください"
git clone $repo extra-role-bot
Set-Location .\extra-role-bot
node --version
npm.cmd ci
npm.cmd --prefix dashboard ci
npm.cmd run setup:env
```

`setup:env` は [.env.example](.env.example) と [dashboard/.env.example](dashboard/.env.example) から不足している設定ファイルを作成します。既存ファイルは上書きしません。

| ファイル | 自分で入力する値 | 自動生成・初期設定される値 |
| --- | --- | --- |
| `.env` | `TOKEN` に開発用 Bot Token | `INTERNAL_API_SECRET`、`BOT_PORT=3001`、`DATABASE_URL=file:./data/bot.db` |
| `dashboard/.env.local` | `AUTH_DISCORD_ID` に Client ID、`AUTH_DISCORD_SECRET` に Client Secret | `AUTH_SECRET`、`INTERNAL_API_SECRET`、`AUTH_URL=http://localhost:3000`、`BOT_API_URL=http://127.0.0.1:3001` |

`INTERNAL_API_SECRET` は両ファイルで同じ値を使います。`AUTH_SECRET` はログイン用の別の鍵です。秘密情報やデータベースを GitHub に追加しないでください。

### 3. テストして起動する

プロジェクト直下で実行します。`db:setup` はデータベースを準備します。既存データを使う場合は先にバックアップしてください。

```powershell
npm.cmd run db:setup
npm.cmd test
npm.cmd run typecheck
npm.cmd run bot
```

`Bot connected` が出たら、その画面は開いたままにします。別の PowerShell で同じプロジェクトフォルダを開き、次を実行します。

```powershell
npm.cmd run dev
```

[ローカルの管理画面](http://localhost:3000/) からログインし、[稼働確認](http://localhost:3000/health) で `OK` が返ることを確認します。終了するときは両方の PowerShell で Ctrl + C を押します。

### 4. テストサーバーにコマンドを登録する

通常のローカル起動では自動登録されません。テスト用 Bot をサーバーに追加した後、プロジェクト直下の別の PowerShell から実行します。サーバー ID は Discord の開発者モードを有効にしてサーバー名のメニューからコピーできます。

```powershell
$guildId = Read-Host "テストサーバーの ID を入力してください"
npm.cmd run register -- $guildId
```

`Registered /ping`、`Registered /help`、`Registered /serverinfo` が出たら、Discord で `/ping` を試します。手動登録は指定したサーバーの同名コマンドを更新するため、対象の Bot とサーバーを確認してください。

## Railway での運用

本番は `main`、開発は `dev` と `feature/*` を使います。現在の Railway サービスは `main` の更新時に自動デプロイします。デプロイとは、更新したコードをサーバーに反映して起動することです。

- **起動** — [Dockerfile](Dockerfile) でビルドし、`node scripts/start.js` でデータベースの変更を適用して Bot と管理画面を同時に起動します。運用は1サービス・1レプリカです。
- **保存先** — 永続ストレージ（Volume）を `/app/data` に接続し、`DATABASE_URL=file:./data/bot.db` を使います。実際の保存先は `/app/data/bot.db` です。新しい環境に移す前に、書き込みを止めてデータをバックアップしてください。
- **環境変数** — Railway の Variables に本番用の `TOKEN`、`AUTH_DISCORD_ID`、`AUTH_DISCORD_SECRET`、`AUTH_SECRET`、`INTERNAL_API_SECRET` を設定します。`BOT_PORT` の既定値は `3001` です。内部 API の URL は起動時に設定されます。外部に公開するのは Web 側だけです。
- **ログイン** — `AUTH_URL` は公開 HTTPS URL です。未指定なら `RAILWAY_PUBLIC_DOMAIN` から組み立てます。現在の本番用リダイレクト先は `https://extra-role-bot-production.up.railway.app/api/auth/callback/discord` です。別の環境ではホスト名を置き換え、Discord 側にも同じ URL を登録します。
- **コマンド** — Railway 上で Bot が接続すると、参加サーバー共通のスラッシュコマンドを確認し、未登録のもののみ追加します。登録済みの説明文の更新やコマンドの削除は行いません。
- **確認** — [稼働確認](https://extra-role-bot-production.up.railway.app/health) の `OK` は Web から Bot の接続を確認できたことを示します。コマンドの登録結果は別途、起動ログの `Slash commands ready. Added:` で確認します。`none` は今回の追加がなかったという意味です。

## トラブルシューティング

Windows では PowerShell、Railway では対象サービスのログを確認します。エラー文の一部を Ctrl + F で検索できます。

### コマンドが表示されないとき

1. Bot が参加しているサーバーの通常のテキストチャンネルで `/ping` と入力し、候補のアプリ名を確認します。
2. 「サーバー設定」→「連携サービス」→「extra role bot」で、コマンド一覧とロール・チャンネルごとの利用許可を確認します。チャンネルの「アプリケーションコマンドを使う」権限も確認します。
3. 「このアプリケーションにはコマンドがありません」と出たら、ローカルでは上の登録手順を実行します。Railway では `Bot connected` の後に `Slash commands ready. Added:` または `Slash command registration failed` があるか確認します。失敗時はエラー番号と、対象アプリのインストール設定を確認してください。
4. 登録後に Discord を再読み込みします。コマンドが候補にあり「このコマンドは無効です」と返る場合は管理画面の「コマンド」を確認します。

### 最初に実行中の版を確認する

エクスプローラーで Bot のプロジェクトフォルダ（`index.js` と `package.json` がある場所）を開き、アドレスバーに `powershell` と入力して Enter を押します。開いた画面で次のコマンドを実行します。

```powershell
git status -sb
git log -1 --oneline
npm.cmd run
```

| 確認した版 | 起動方法 | 正常時の目印 |
| --- | --- | --- |
| 旧版（`8f27afac74`） | `node index.js` | `Bot起動！` |
| ダッシュボード版（現在の `main` と `dev`、旧版 `a6839c734c` を含む） | 別々の PowerShell で `npm.cmd run bot` と `npm.cmd run dev` | `Bot connected` と [サーバー選択画面](http://localhost:3000/dashboard) |

古いコピーを使っている場合は、`npm.cmd run` の一覧に `bot`、`dev`、`db:setup` があるかで判断できます。旧版で `Missing script: "bot"` や `Error: no test specified` が出る場合、新版のコマンドは使えません。旧版の管理画面にはログイン処理がないため、外部に公開しないでください。

> **作業前の注意**
>
> 同じ Bot を旧フォルダ、新フォルダ、ホスティング先で同時に起動しないでください。設定を変更したら、対象の PowerShell で Ctrl + C を押してから再起動します。トークン、秘密鍵、Cookie、認証直後の URL は共有しないでください。

### 1. Bot が起動しない

**旧版で `TOKEN設定: false` と表示される**

`index.js` と同じ階層の `.env` に `TOKEN` が設定されているか確認します。ホスティング先では、そのサービスの環境変数を確認します。`Dashboard server started` は Web 側の起動だけを示します。

**ダッシュボード版で「Bot 起動失敗。TOKEN、内部キー、DB 初期化を確認してください。」と表示される**

末尾のエラー名と番号を控え、次の順で確認します。

1. プロジェクト直下の `.env` に Bot の `TOKEN` と `INTERNAL_API_SECRET` があるか確認します。内部キーの条件は「3. Bot と通信できない」を参照してください。
2. `DATABASE_URL` の標準値は `file:./data/bot.db` です。移行後に設定が消えた場合は、先に「10. 設定が消えた、コマンドが使えない」を確認します。
3. データベース（DB）の初期化が必要な場合、Bot と Web を停止します。既存データがあれば `data` フォルダごと別の安全な場所にコピーしてから実行します。

```powershell
npm.cmd run db:setup
npm.cmd run bot
```

`Bot connected` が出れば接続完了です。Web は別の PowerShell から起動します。

### 2. Discord ログイン後に Server error が出る

`There is a problem with the server configuration.` だけでは原因を特定できません。Web 側の PowerShell または Railway のログで `Authentication failed:` に続くエラー名を確認します。

- `dashboard/.env.local` に `AUTH_DISCORD_ID`、`AUTH_DISCORD_SECRET`、`AUTH_SECRET` があるか確認します。ID と Client Secret は同じ Discord アプリのものを使います。
- Windows での標準設定は `AUTH_URL=http://localhost:3000` です。[Discord Developer Portal](https://discord.com/developers/applications) の対象アプリで OAuth2 のリダイレクト先（認証後の戻り先）に `http://localhost:3000/api/auth/callback/discord` を登録します。
- 以前の版で認証に失敗した場合、`dashboard/auth.ts` の Discord 設定に `issuer: "https://discord.com"` があるか確認します。修正版の取得手順は「8. Git で更新できない」にあります。
- Web を再起動し、[ログイン画面](http://localhost:3000/)からやり直します。「送信元を確認できません」と出る場合は、ブラウザーのアドレスと `AUTH_URL` の通信方式、ホスト名、ポート番号をそろえます。

### 3. Bot と通信できない

| 画面のメッセージ | 確認する場所 |
| --- | --- |
| Bot の接続を待っています | Bot 側に `Bot connected` が出るまで待ちます。起動に失敗したら「1」を確認します。 |
| Bot と通信できません | `.env` の `BOT_PORT=3001` と `dashboard/.env.local` の `BOT_API_URL=http://127.0.0.1:3001` の末尾の番号をそろえます。 |
| Bot と Web の内部キーを確認してください | 両ファイルの `INTERNAL_API_SECRET` を同じ値にします。半角の数字と小文字 a〜f で構成される 64 文字です。 |

設定変更後は Bot と Web を両方再起動し、サーバー一覧を更新します。

### 4. サーバーが一覧に表示されない

1. ログインした Discord アカウントが正しいか確認します。
2. 対象サーバーの所有者、または「管理者」「サーバー管理」のいずれかの権限が必要です。
3. 同じサーバーに起動中の Bot が参加しているか確認し、一覧の検索欄を空にして更新します。必要に応じてログインし直してください。

### 5. パネルを設置できない、DiscordAPIError[50013]: Missing Permissions

`50013` は操作に必要な権限の不足を示します。対象チャンネルの個別設定も確認します。

- ダッシュボード版では通常のテキストチャンネルを選択します。操作する人にも閲覧と送信の権限が必要です。
- Bot に「チャンネルを見る」「メッセージを送信」「埋め込みリンク」「メッセージ履歴を読む」を許可します。設置と引き継ぎには「ロールの管理」も必要です。
- 「設置済み」にある場合は、そのパネルを編集します。旧版の投稿が残っている場合は、同じチャンネルで「旧パネルを引き継ぐ」を選び、同じ Bot が投稿したパネルのメッセージ ID を入力します。更新時に本文とデザインが変わるので、元の内容を先に控えてください。
- 通信が途切れたら、再度設置する前に Discord の投稿と「設置済み」を確認します。

### 6. 学年ロールを付与できない

Discord の「サーバー設定」→「ロール」で、Bot に「ロールの管理」があり、Bot の最上位ロールが対象の学年ロールより上にあるか確認します。Bot に「管理者」を付ける必要はありません。

| ダッシュボード版の表示 | 対処法 |
| --- | --- |
| 権限・順位を確認 | 対象は `132回生` のような半角数字 3 桁の回生ロールです。連携サービスが管理するロールや、サーバー権限を持つロールは登録できません。サーバー所有者以外は、自分にも「ロールの管理」と対象より上のロールが必要です。 |
| この回生の既存ロールは管理者の登録が必要です | 参加者が自由に選んでよいロールか、限定チャンネルを閲覧できるようにならないか確認してから「学年ロール」→「既存の回生ロール」で登録します。 |
| 以前のロールを変更できません | 変更前の回生ロールについても、登録時の名前、現在の権限、Bot との順位を確認します。 |
| パネルが無効または未登録です | 「学年ロールの受付」を確認し、該当の投稿が「設置済み」にあるか調べます。 |
| 5分以内に3桁すべてを選択してください | 同じパネルで 3 桁を選び直し、最初の選択から 5 分以内に決定します。 |

### 7. EADDRINUSE で起動できない

ポート（通信に使う番号）を別のプロセスが使用中です。標準では Web が 3000、ダッシュボード版の Bot が 3001 を使います。

```powershell
Get-NetTCPConnection -LocalPort 3000,3001 -State Listen -ErrorAction SilentlyContinue |
    Select-Object LocalAddress, LocalPort, OwningProcess
```

`OwningProcess` はプロセスの識別番号です。以前起動した extra role bot だと確認できた場合は、元の PowerShell で Ctrl + C を押して停止します。他のアプリを一括終了しないでください。

### 8. Git で更新できない

`Your local changes would be overwritten by merge` が出たら、まず自分の変更を確認します。

```powershell
git status -sb
git diff
git diff --cached
```

必要な変更は別の場所にも保存してください。`git reset --hard` や `git clean` で消さないでください。作業中の変更がなく、`git status -sb` の先頭行が目的のブランチ（例 `main...origin/main` または `dev...origin/dev`）であることを確認したら、次のコマンドで更新します。

```powershell
git pull --ff-only
```

履歴が分岐して更新できない場合は、強制的に上書きせず、`git status -sb` とエラー文を確認してください。

### 9. Windows の自動テストが EPERM で失敗する

`tests\integration.test.cjs` の `rmSync` で `data` 内のテスト用一時フォルダの削除に失敗する場合の手順です。修正版では一時ファイルの代わりにメモリ上のテスト用 DB を使います。

1. 「8」の手順で利用中のブランチを更新します。古い ZIP の展開先でテストしていないか確認します。
2. プロジェクト直下で実行します。

```powershell
Select-String -Path .\tests\integration.test.cjs -SimpleMatch 'file::memory:'
npm.cmd test
```

修正済みの版では検索結果に `file::memory:` が含まれます。すべてのテストが通ると `tests` と `pass` が同じ件数になり、`fail 0`、`cancelled 0` と表示されます。別の場所で `EPERM` が出たら、失敗した操作とパスを確認します。`data\bot.db` は削除しないでください。

### 10. 設定が消えた、コマンドが使えない

- **移行後に設定やパネルが空になった** — Bot を停止し、旧フォルダと新フォルダの `DATABASE_URL` と保存先を確認します。`.env`、`dashboard/.env.local`、`data` は Git で同期されません。両方のデータを保管してから、使用する DB を決めます。空の DB で旧データを上書きしないでください。
- **このコマンドは無効です** — 対象サーバーの「コマンド」で該当項目を有効にします。動作確認用コマンドは旧版が `!ping`、ダッシュボード版が `/ping` です。

## HTTP ステータス早見表

HTTP ステータスは Web の処理結果を表す番号です。同じ番号でも原因が複数あるので、画面のメッセージも確認してください。

| 番号 | 最初に確認すること |
| --- | --- |
| 400 | 入力した文字数、メッセージ ID、色の形式（例 `#5865F2`） |
| 401 | ログインの有効期限。ログインし直す |
| 403 | サーバーやチャンネルの権限、アクセス元と `AUTH_URL` の一致 |
| 404 | 対象のメッセージやパネルが残っているか、サーバーとチャンネルの指定が正しいか |
| 409 | 処理中の操作や登録済みのパネル。再読み込みして結果を確認する |
| 413 | 入力データの大きさ。長い説明文を短くしてから再送する |
| 429 | 操作回数の制限。連打せず 1 分ほど待つ。Discord 側の制限が続く場合はさらに待つ |
| 502 | 内部キーの一致、Bot 側のエラー。再送前に操作結果を確認する |
| 503 | Bot の接続状態、Web の環境設定、Discord との通信 |

解決しない場合は、どの操作で発生したか、使用中のブランチ、`git log -1 --oneline` の結果、秘密情報を伏せたエラー名と番号を控えてください。

## 参考資料

[Discord アプリの準備](https://docs.discord.com/developers/quick-start/getting-started) · [コマンド登録](https://docs.discord.com/developers/interactions/application-commands) · [Discord のエラー番号](https://docs.discord.com/developers/topics/opcodes-and-status-codes) · [ロールの順位と権限](https://docs.discord.com/developers/topics/permissions) · [Node.js のエラー](https://nodejs.org/api/errors.html)
