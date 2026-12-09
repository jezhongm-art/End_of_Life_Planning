# 終活みちしるべ

高齢者・ご本人とそのご家族が、これからの暮らしの備えを一歩ずつ無理なく進められる終活サポートWebアプリケーションです。  
フロントエンドは **React + Vite + React Router**、バックエンドは **Cloudflare Workers + D1**（クラウド同期・家族ルーム共有・AI相談プロキシ）で構成されています。

---

## 主な機能

- **生活状況アンケート（全9問）**  
  緊急連絡先・医療介護・お金と保険・住まいと引き継ぎ・スマホとネット契約・お墓と葬儀・身の回りの品・ペットの世話・家族との話し合いの9問から、優先して取り組む準備項目をルールベースで提案します（途中保存・音声読み上げ・ペット未飼育時の対象外候補提案に対応）。
- **12の準備項目チェックリスト**  
  12項目 × 各4手順のチェックリスト、状態管理（未着手／進行中／完了／対象外）、公的相談窓口（地域包括支援センター、法テラス等）への直リンクを提供します。
- **やってみたいこと・ごほうび目標／希望・思い出帳**  
  準備の区切りに楽しむ「ごほうび」の設定と、写真添付（自動250KB以下圧縮・透過PNG白背景補正）や音声入力に対応した思い出帳を備えています。
- **クラウド保存・引き継ぎ（Cloudflare D1）**  
  控えID（8文字）と暗証番号（4〜6桁）で別端末へ引き継ぎ可能。楽観ロックによる競合検知・解決ダイアログ、未同期変更のローカル永続化、写真の個別アップロードに対応しています。
- **家族ルーム共有・相談カード**  
  招待リンク（QRコード）と合言葉で家族が閲覧専用ルームへ入室し、公開範囲を絞ったノート閲覧と双方向の相談カード・返信を行えます。
- **AI相談・文章整理（Gemini API）**  
  Cloudflare Workers のプロキシ経由（`GEMINI_API_KEY` 設定時）またはブラウザ保存の個人APIキーで、やさしい日本語での相談・思い出文章の整え・話し合いメモの整理を利用できます。

---

## ディレクトリ構成

```text
src/
├── App.jsx / main.jsx        # ルーティング・共通レイアウト・競合解決ダイアログ
├── memberA/                  # ホーム・初回案内・アンケート・やってみたいこと
├── memberB/                  # 準備項目一覧/詳細・思い出帳・家族共有/家族ルーム
├── memberC/                  # 質問データ・診断ルール・基本設定
└── shared/                   # AppContext・共通UI部品・APIクライアント・画像圧縮
worker/
├── index.js                  # Cloudflare Workers エントリポイント（/api/* + ASSETS）
├── cloudNotebook.js          # クラウドノート・写真・控えID復元・PIN変更・ヘルスチェック
├── familyRoom.js             # 家族ルーム共有設定・入室・相談カード/返信
├── aiProxy.js                # Gemini API プロキシ
├── cryptoAuth.js             # PBKDF2ハッシュ・セッション認証・期限切れクリーンアップ
└── httpUtils.js              # Origin検証・ボディ上限読み込み・レート制限
migrations/                   # D1 マイグレーションSQL
public/_headers               # セキュリティヘッダー（CSP 等）
tests/                        # Node.js 標準テストランナー（node --test）
```

---

## セットアップ・開発コマンド

```bash
npm install            # 依存パッケージのインストール
npm run dev            # フロントエンド開発サーバー（Vite）
npm run dev:worker     # Cloudflare Workers ローカル開発サーバー（Wrangler）
npm test               # ユニットテスト・APIテスト実行（node --test）
npm run build          # 本番ビルド（dist/ 出力）
npm run preview        # ビルド結果のローカルプレビュー
```

### D1 マイグレーション

```bash
npm run db:migrate:local   # ローカルD1へマイグレーション適用
npm run db:migrate:remote  # 本番D1へマイグレーション適用
```

---

## 環境変数・バインディング

### Cloudflare Workers（`wrangler.jsonc` / Secrets）

| 変数・バインディング名 | 種別 | 用途 |
|---|---|---|
| `DB` | D1 Binding | ノート・セッション・写真・相談カードの保存先 |
| `AI_RATE_LIMITER` | Rate Limit | `/api/ai/generate` のレート制限 |
| `AUTH_RATE_LIMITER` | Rate Limit | 控えID復元・家族ルーム入室のレート制限 |
| `WRITE_RATE_LIMITER` | Rate Limit | ノート作成・写真保存・相談カード/返信投稿のレート制限 |
| `GEMINI_API_KEY` | Secret | サーバー連携AIプロキシ用 Gemini API キー（未設定時は個人キー入力モード） |
| `GEMINI_MODEL` | Var（任意） | Worker 側で使用する Gemini モデル名の上書き（既定: `gemini-3.5-flash-lite`） |
| `ALLOWED_ORIGINS` | Var（任意） | 同一オリジン以外に許可する追加オリジン（カンマ区切り） |

### フロントエンド（Vite）

| 環境変数名 | 用途 |
|---|---|
| `VITE_API_BASE` | 任意のAPIベースURL（未設定時は同一オリジンの `/api/*` を使用） |

---

## デプロイ

- **Cloudflare Workers（フル機能）**: `npm run build` 後、`npx wrangler deploy` でフロントエンド静的アセットと `/api/*` Worker を一体デプロイします。
- **GitHub Pages（静的ホスティング）**: `master` ブランチへの push 時に `.github/workflows/deploy.yml` がテスト・ビルド・公開を自動実行します。静的環境では `/api/cloud/status` の事前検知によりクラウド引き継ぎ・家族共有が自動的に非対応表示となり、端末内保存（`localStorage`）のみで安全に動作します。
