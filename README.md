# GitHub Video Embed

GitHub の PR / Issue / コミットコメント内にある「リポジトリ内の動画ファイルへのリンク」を、インライン再生可能なプレイヤーに自動で置き換える Chrome 拡張です。

背景として、E2E テスト（Playwright）のスクリーンショット動画（mp4）を専用ブランチに保存し、PR 本文からリンク参照する運用をしています。これまではリンクをクリックして別タブで開かないと内容を確認できず、レビューの手間になっていました。この拡張を入れると、そのリンクがページ内でそのまま再生できるプレイヤーに置き換わります。

## インストール

Chrome Web Store には公開していません。unpacked（パッケージ化されていない拡張機能）として読み込んでください。

1. `chrome://extensions` を開く
2. 右上の「デベロッパーモード」を ON にする
3. 「パッケージ化されていない拡張機能を読み込む」からこのリポジトリのディレクトリを選択する

## 対応 URL 形式

以下の形式のリンクが対象です。

- `https://github.com/{owner}/{repo}/blob/{ref}/{path}.{mp4,webm,mov}`（`?raw=true` の有無は問わない）
- `https://github.com/{owner}/{repo}/raw/{ref}/{path}.{mp4,webm,mov}`
- `https://raw.githubusercontent.com/...` への直リンク

拡張子の大文字小文字は問いません。日本語などを含む percent-encoded なパスにも対応しています。`feature/v2` のようにスラッシュを含むブランチ名も解釈できます。

## 仕組み（将来の自分向け）

GitHub の CSP（`media-src`）には `raw.githubusercontent.com` が含まれていないため、ページに直接 `<video src>` を挿入しても再生できません。`blob/...?raw=true` は `github.com/{owner}/{repo}/raw/refs/heads/...` を経由する **2ホップのリダイレクト**であり、CSP はリダイレクトチェーン内の全 URL に対して評価されるため、中間ホップが `github.com` であっても最終的には弾かれます。

一方で `chrome-extension:` スキームのページはホストページの CSP 適用対象外です。そこで拡張に同梱した `player.html` を iframe として埋め込み、その中で `<video>` を再生しています。iframe 内では manifest の `content_security_policy.extension_pages` が適用されるため、そちらに `raw.githubusercontent.com` 等を許可しておけば再生できます。

なお、`declarativeNetRequest` で CSP レスポンスヘッダーを書き換える方式は検討の上で却下しています。GitHub の `script-src` はリクエストごとに変わる nonce を含んでおり部分的な書き換えができず、「CSP を丸ごと削除する」ことしかできません。ログイン中の `github.com` で CSP を無効化するのは割に合わないと判断しました。iframe 方式を将来「単純化」しようとした際に、同じ検討を繰り返さないための記録です。

## 既知の制限

- **プライベートリポジトリは現状再生できません**（raw URL が署名付き・短命なため。詳細は後述の Roadmap を参照）
- `.mov` はコーデック依存です。H.264 であれば再生できますが、ProRes / HEVC は Chrome が再生できません。その場合はプレイヤーにエラーが表示され、「元のファイルを開く」リンクから元ファイルに遷移できます
- 大きいファイルはストリーミング開始が遅くなります
- Chrome のみ対応です（Firefox / Safari は未対応）
- Files changed タブなど、リンクではなくプレーンテキストとして URL が表示されるケースは対象外です
- コードブロック（`pre` / `code`）内のリンクは意図的に置換しません

## 今後の予定（Roadmap）

### Phase 3: プライベートリポジトリ対応（実測が前提）

まず実測から始めます。プライベートリポジトリの動画リンクで現状の実装を試し、DevTools のコンテキストを iframe 側に切り替えて `<video>` のリクエストのステータスを確認してください。拡張オリジンから `github.com/.../blob/...?raw=true` へのリクエストは cross-site subresource になるため、GitHub のセッション Cookie が SameSite の都合で送信されない可能性があります。その場合、302 でログイン画面に飛ばされるか、404 になることが予想されます。

失敗した場合のフォールバック実装:

1. content script（`github.com` オリジンなので Cookie が確実に付与される）で `fetch(videoUrl)` して `Blob` を取得する
2. iframe の `load` を待ってから `postMessage({ type: 'video-blob', blob }, chrome.runtime.getURL('/'))` で渡す（`Blob` は structured clone 可能）
3. `player.js` 側で `URL.createObjectURL(blob)` して `video.src` に設定する。Blob URL は拡張オリジンで生成されるため CSP には抵触しない
4. `player.js` は受信時に `event.origin === 'https://github.com'` を検証する

このフォールバックには以下の制約があります。

- 全体をダウンロードし終わるまで再生を開始できません（プログレッシブ再生やシーク時の Range リクエストが使えないため）
- 動画データがメモリに丸ごと載ります。**10MB を超える場合はダウンロードせずリンクのままにする**閾値を設ける想定です
- `raw.githubusercontent.com` は `Access-Control-Allow-Origin: *` を返すため CORS では詰まりません。`host_permissions` も既に fetch をカバーしていることを実測で確認済みです

実装時に必ず踏む落とし穴が2つあります（現行コードの前提が Phase 3 で崩れる箇所）。

- `player.js` の `notified` フラグは「`resize` は1回しか送らない」前提です。Blob URL で `video.src` を差し替えると `loadedmetadata` が再発火しますが、初回の失敗時に fallback の 16:9 を送信済みなので**2回目が送られず、アスペクト比が 16:9 に固定されます**。「本物の寸法なら fallback を上書きしてよい」形に変える必要があります
- `resize` メッセージは成功と失敗を区別しません（失敗時も 16:9 を送る）。そのため content script 側は「直リンクでの再生が失敗した」ことを知る手段を持ちません。fetch フォールバックの起動条件にするには、`resize` に `degraded` 相当のフィールドを足すか `error` 型を追加する必要があります

### Phase 4: 仕上げ

プレイヤー体裁の追い込み、テストの網羅拡充を行います。

## 開発

```sh
pnpm install
pnpm test
```

`pnpm test` は vitest による `src/match.js`（URL 判定ロジック）のユニットテストです。ビルドステップは無く、`src/` 以下のファイルをそのまま拡張として読み込む構成になっています。
