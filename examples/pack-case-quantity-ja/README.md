# 受発注の「箱・個」照合 Knowledge Pack

注文書と納品書の同一品目について、`2箱+3個` のような数量を、各明細に適用される入数で個数に換算し、過不足を判定する Knowledge Pack です。ノート、コード、架空の例は Apache-2.0 で提供します。 [募集要項](https://github.com/HiveForensics-AI/knolo-core/issues/294) ・ [ライセンス全文](LICENSE)

MCP で検索できる日本語ノートを3本収録しています。

- `箱とばら個数の換算` では、12個入りの `2箱+3個` と `27個` が一致します。
- `荷姿変更` では、12個入りの `2箱` を注文して10個入りの `2箱` が届くと4個不足します。納品の箱入数が不明なら要確認です。
- `納品差分` では、注文12個に対する納品15個を3個超過と判定します。

## 変換器

`quantity.mjs` の `reconcileQuantity` に、同一品目にひもづく注文と納品を渡します。以下のコードを同じフォルダの `.mjs` ファイルに保存すると、Node.js で実行できます。

```javascript
import { reconcileQuantity } from './quantity.mjs';

console.log(reconcileQuantity({
  ordered: { quantity: '2箱', unitsPerCase: 12 },
  received: { quantity: '2箱', unitsPerCase: 10 },
}));
// { status: 'short', orderedUnits: '24', receivedUnits: '20', difference: '-4' }
```

数量は `2箱`、`3個`、`2箱+3個` のいずれかの文字列で、全角の数字と `＋` にも対応します。箱表記の行には、対象の伝票と荷姿に適用される `unitsPerCase` を正の整数文字列または安全な整数で指定します。変換器は1組の明細を照合します。入数の照会、明細のひも付け、分納の集計は呼び出し側で行います。差分は納品個数から注文個数を引いた値で、桁を保つため個数と差分を十進文字列で返します。`matched` は一致、`short` は不足、`over` は超過です。

空欄や未対応の数量表記、必要な入数が欠けた行では `review` と問題のある側（`ordered` または `received`）を返します。`reason` は `invalid_quantity`、`missing_units_per_case`、`invalid_units_per_case` のいずれかです。元の明細は呼び出し側で保持します。

## 実行方法

Node.js 20 以降で、このフォルダから実行します。Windows PowerShell では `npm` の代わりに以下の `npm.cmd` が使えます。

```powershell
npm.cmd ci --no-audit --no-fund
npm.cmd test
npm.cmd run check
```

`npm test` は換算、荷姿変更、空欄、入数欠損、桁の精度など8ケースを実行します。`npm run check` は配布用の Base64 イメージを一時ファイルに復元し、同梱のレシート3件を検証・引用します。記録済みの出力との一致と、1バイト変えたイメージの検証が失敗することも確認します。

`npm run replay` は `skills/` からイメージをビルドし、同梱の pin と照合してから digest を指定してマウントします。MCP stdio の `knolo_search`、`knolo_get`、`knolo_verify`、`knolo_status` を実行し、呼び出し元を伏せたレシートを `export`、`verify`、`cite` します。新しいレシートは一時フォルダだけに書き出し、同梱の `evidence/` は変更しません。依存のインストール後はローカルで実行できます。 [Knolo の Pack 共有ガイド](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) ・ [レシート束ガイド](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md)

## Pin と検証結果

- イメージ SHA-256 `1872c6053501c91038ebb1162c2993c2c439328cab5b5d3889b31a2e7aae8452`
- イメージ stateRoot `sha256-99b6e3b62090958570f93d9b77f2812cf3c62ccc4ef81e59c2a47696674de957`
- `knolo receipt verify` は3件とも `ok: true`、`integrity: record-and-replay`、`decision: allow`、`redactedCaller: true` を返しました。`knolo receipt cite` は同じイメージの pin を含む引用を返しました。 [verify と cite の全出力](evidence/verification.json)

レシートが検証するのは、イメージの完全性、検索権限、検索の再現です。数量の計算結果は変換器のテストで確認します。MCP が返したノートの抜粋と、同じ架空の入力を変換器に渡した結果を参照できます。 [MCP セッションと変換結果](evidence/mcp-session.json)

## 主なファイル

- `skills/` に Pack の日本語ノート、`quantity.mjs` と `quantity.test.mjs` に変換器とテストがあります。
- `replay.mjs` がビルド、マウント、検索、レシートの再現を実行します。`evidence/` には Base64 イメージ、pin、ポリシー、レシート、検証・引用の出力を収録しています。
