# 週次進捗報告（第1週）

## 1. 公開環境のURL
- **最新稼働環境URL**：https://jan-ex-f8b5.vercel.app/
- **ソースコードリポジトリ**：https://github.com/taisei0621/jan-ex.git

## 2. 今週の進捗
- **実装したシナリオ**：
  利用者がブラウザでURLを開くだけで、特殊ルール「少牌マイティ（手牌12枚＋万能★マイティ牌1枚）」の **4人CPU対局（東風戦：東1局〜東4局・リーチ・ツモ・ロン・連荘・点数移動）** および **10巡一人スコアアタック** を実牌画像でプレイでき、終局・和了結果を全国ランキングへ登録・閲覧できる状態を開通させた。
- **全層の実装内容**：
  - **UI層**：実牌画像（`public/pai-images/`）を用いた牌コンポーネント（`MahjongTile.tsx`）、4人対局卓UI（`MightyMatchGame.tsx`）、一人スコアアタックUI（`MightyGame.tsx`）、リアルタイム待ち牌チェッカー、ランキング表示・登録パネル（`LeaderboardPanel.tsx`）を実装。
  - **ロジック層**：`src/engine/mightyEngine.ts`（12枚＋ワイルドカード全34種代入による和了・多面待ち・最高打点判定）および `src/engine/mightyMatchEngine.ts`（4人対局・CPU打牌/リーチ/ロン判定・東風戦局進行・点数精算）を実装。
  - **データ永続化層**：`supabase/schema.sql` にランキングテーブル（`jan_ex_scores`）とRLSポリシーを定義し、`src/lib/scoreRepository.ts` にて Supabase 接続および環境変数未設定時の LocalStorage 自動フォールバックを実装。
  - **ハーネス・インフラ層**：`AGENTS.md`、Vitest 単体テスト（`src/engine/__tests__/mahjongEngines.test.ts`）、GitHub + Vercel 自動デプロイパイプラインを構築。

## 3. 検証された事実や利用者の反応
- 静的型検査（`npx tsc --noEmit`）および本番ビルド（`npm run build`）がエラーなく完了し、Vercel 上の公開URL（https://jan-ex-f8b5.vercel.app/）へ自動配備されたことを確認した。
- Vitest による自動テストを実行し、全15件のテストケース（牌画像マッピング、少牌マイティ和了・待ち牌判定、4人対局初期配牌・リーチ打牌・次局進行等）がすべて成功することを確認した。
- 複数ルールを同時に広げるのではなく「1つのルール（少牌マイティ）に絞って対局できるようにする」方針へ焦点を定め、一人スコアアタックに加えて実際に4人で打てるCPU東風戦モードを第1週のうちに実装・公開した。

## 4. 直面した技術的課題
- **課題1：実牌画像ファイル名のマッピング差異と型エラー**
  - `pai-images` 内のファイル名が一般的な番号順と異なっていた（例：`ji5`=發、`ji6`=白、赤ドラ `aka1`=5p / `aka2`=5s / `aka3`=5m）ため、画像内容を確認した上で `getTileImagePath` のマッピングを修正し、Vitest で検証テストを追加した。
  - 4人対局エンジンの初期化時に TypeScript の厳密なタプル型検査で型エラー（`TS2352`）が発生したが、`npx tsc --noEmit` の出力をもとに型注釈を修正し解消した。
- **課題2：Git リモート設定ミスによる Vercel デプロイ失敗**
  - 初回プッシュ時にリモート名を `origin` ではなく `prigin` と誤記していたため GitHub が空のままとなり Vercel がエラーとなったが、リモート名を `origin` へ修正し `main` ブランチへプッシュすることで自動ビルド・公開に成功した。

## 5. 次週の計画
- Supabase の本番プロジェクトを作成して Vercel の環境変数（`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`）を接続し、複数端末間で全国ランキングがリアルタイムに共有・永続化されることを実機で検証する。
- 友人・ゼミ生に公開URLを操作してもらい、4人CPU対局のテンポや待ち牌表示の分かりやすさに関するフィードバックを収集する。
