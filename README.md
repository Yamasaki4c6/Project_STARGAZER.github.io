# PROJECT STARGAZER

天体観測会の告知サイト。学内に貼る QR コードの飛び先（ポスター代わり）。

## いまの構成

- 背景: 画面に固定されたフラクタルのシェーダー（Shadertoy から移植。重いので解像度を半分にして描画）
- 画面の真ん中に半透明のカード1枚: 12/18 に観測した月の写真（`public/moon-20261218.jpg`）、0 で止まったカウントダウン、終了のお知らせ。スクロールはしない
- 背景はページを開くと 5 秒かけて動き出す（カウントダウンの終了時刻 2026年12月18日 17:30 を過ぎているため）
- スマホを傾けるとカメラが動く（iPhone は最初のタップで許可を求める）。PC ではマウスで代用
- 読み込み画面: 数字だけ（モデルを読み込むようになったら進捗が出る）
- 画面の一番下: Open-Meteo の天気予報から、天体観測ができそうな日を日付だけ表示（会期の 12/31 まで。いまは 12/28 だけを固定表示。仕組みは [docs/observable-days.md](docs/observable-days.md)）

## ファイル

| ファイル | 役割 |
| --- | --- |
| `index.html` | ページの骨組みと文言 |
| `src/style.css` | 見た目 |
| `src/main.js` | 背景の描画・傾き・読み込み画面・カウントダウン |
| `src/observable-days.js` | 天気予報を取得して、天体観測できる日を判定・表示 |
| `docs/observable-days.md` | 天体観測できる日の仕組みのメモ（取得する値・判定の基準） |
| `src/background.frag` | 背景のシェーダー本体（見た目の数値は先頭の `#define`） |
| `src/background.vert` | 背景の板を画面いっぱいに置くだけのシェーダー |
| `.github/workflows/deploy.yml` | `main` に push すると GitHub Pages に公開 |

## 手元で動かす

```bash
npm install
npm run dev   # 表示された URL をブラウザで開く
```
