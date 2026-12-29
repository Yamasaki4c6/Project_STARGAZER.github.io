// ============================================================
//  PROJECT STARGAZER
//  ・画面いっぱいにフラクタルを描く背景（スクロールしても動かない）
//  ・画面の真ん中にカード（写真・カウントダウン・お知らせ）。スクロールはしない
//  ・スマホを傾けると視点がずれる（AR風）
// ============================================================

import * as THREE from 'three';
import vertexShader from './background.vert?raw';   // ?raw = ファイルの中身を文字列として読み込む（Vite の機能）
import fragmentShader from './background.frag?raw';
import { showObservableDays } from './observable-days.js'; // 次に天体観測できる日（Open-Meteo）

// ------------------------------------------------------------
// 0. 次に天体観測できる日（画面の下に日付だけ。仕組みは docs/observable-days.md）
//    3D の準備より先に呼ぶ: WebGL が使えない端末で下の処理が止まっても、日付は出るように
// ------------------------------------------------------------
showObservableDays(document.getElementById('observable-days'));

// ------------------------------------------------------------
// 1. 3D の準備（レンダラー・シーン・カメラ）
// ------------------------------------------------------------
const canvas = document.getElementById('canvas');

// レンダラー: シーンをキャンバスに描く係。
// WebGL が使えない PC（ハードウェアアクセラレーションが切ってある等）では作れずにエラーになるので、
// そのときは背景なし（黒）で、カードと文字だけは出す
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas });
} catch (error) {
  console.warn('WebGL が使えないため、背景を描かずに表示します', error);
}

// 解像度の倍率。このシェーダーは 1 ピクセルごとに 100×7×3 回ほどループするのでとても重い。
// 0.5 にすると縦横半分（ピクセル数は 1/4）で計算し、CSS で画面いっぱいに引き伸ばす。
const RENDER_SCALE = 0.5;
// 描くピクセル数の上限。PC は画面が大きく、0.5 倍でもスマホの 6 倍ほどのピクセルを描くことになり、
// 重さで固まったり描画が止まったりするので、スマホと同じくらいの数に抑える。重ければ下げる、軽ければ上げる
const MAX_PIXELS = 160000;

// 背景は画面に貼り付けた板 1 枚なので、遠近のあるカメラは使わない
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// ------------------------------------------------------------
// 2. 背景のシェーダー（中身は src/background.frag）
// ------------------------------------------------------------
// 開始位置: カウントダウン中は START_T_FROM で止めておき、0 になったら START_T_DURATION 秒かけて START_T_TO へ
const START_T_FROM = 2.0;
const START_T_TO = 0.1;
const START_T_DURATION = 5;

// uniform = JavaScript からシェーダーに渡す値
const uniforms = {
  uTime: { value: 0 },                          // 経過時間（秒）。Shadertoy の iTime
  uResolution: { value: new THREE.Vector2() },  // 描画するピクセル数。Shadertoy の iResolution
  uTilt: { value: new THREE.Vector2() },        // スマホの傾き（-1〜1）
  // ↓ 見た目の数値
  uStartT: { value: START_T_FROM },  // レイの出発位置。0 になると動く（「6. カウントダウン」を参照）
  uSteps: { value: 7 },              // フラクタルの繰り返し回数。PC もスマホと同じ 7（11 だと PC で重すぎて固まる）
  uTimeDivider: { value: 4.9 },      // 時間を割る数（大きいほどゆっくり）。固定
  uColorFreq: { value: 0.2 },        // 色の変化の細かさ。固定
};

// 縦横 2×2 の板 = ちょうど画面全体を覆う大きさ（座標が -1〜1 なので）
const background = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms })
);
scene.add(background);

// GPU が重さに耐えられず描画が落ちた（コンテキストロスト）ら、背景を止めて文字だけ動かし続ける
let canDraw = renderer !== null;
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  canDraw = false;
  console.warn('背景の描画が止まりました（WebGL コンテキストロスト）');
});

// ------------------------------------------------------------
// 3. 画面サイズに合わせる
// ------------------------------------------------------------
function resize() {
  if (!renderer) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  // 0.5 倍で描いたときのピクセル数が上限を超えるなら、さらに倍率を下げる
  const scale = Math.min(RENDER_SCALE, Math.sqrt(MAX_PIXELS / (w * h)));
  renderer.setPixelRatio(scale);
  renderer.setSize(w, h, false);
  // 実際に描画しているピクセル数（画面サイズ × 倍率）をシェーダーに教える
  renderer.getDrawingBufferSize(uniforms.uResolution.value);
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------
// 4. スマホの傾き（AR風の視差）
// ------------------------------------------------------------
// tilt.x / tilt.y は -1〜1 の値。傾きに応じて視点をずらす。
const tilt = { x: 0, y: 0 };

function onOrientation(event) {
  // gamma: 左右の傾き（度）、beta: 前後の傾き（度）
  // 手に持ったときの自然な角度（前に45度くらい）を 0 とみなす
  tilt.x = THREE.MathUtils.clamp(event.gamma / 30, -1, 1);
  tilt.y = THREE.MathUtils.clamp((event.beta - 45) / 30, -1, 1);
}

// iPhone は傾きを使うのにユーザーの許可が必要（requestPermission がある）。
// 許可のダイアログはタップしたときにしか出せないので、最初のタップで求める。
// Android などは許可がいらないので、すぐに受け取り始める。
const needsPermission =
  typeof DeviceOrientationEvent !== 'undefined' &&
  typeof DeviceOrientationEvent.requestPermission === 'function';

if (needsPermission) {
  window.addEventListener('click', () => {
    DeviceOrientationEvent.requestPermission().then((state) => {
      if (state === 'granted') window.addEventListener('deviceorientation', onOrientation);
    });
  }, { once: true });
} else {
  window.addEventListener('deviceorientation', onOrientation);
}

// PC で確認するとき用: マウスの位置を傾きの代わりに使う
window.addEventListener('mousemove', (event) => {
  tilt.x = (event.clientX / window.innerWidth) * 2 - 1;
  tilt.y = (event.clientY / window.innerHeight) * 2 - 1;
});

// ------------------------------------------------------------
// 5. 読み込み画面（数字だけ）
// ------------------------------------------------------------
// LoadingManager を GLTFLoader などに渡すと、読み込みの進み具合がここに届く。
// 例: new GLTFLoader(loadingManager).load('models/xxx.glb', (gltf) => { ... });
// 今は読み込むファイルがないので、下の showPage() ですぐ消している。
const loadingEl = document.getElementById('loading');
const loadingManager = new THREE.LoadingManager();

loadingManager.onProgress = (url, loaded, total) => {
  loadingEl.textContent = Math.round((loaded / total) * 100);
};
loadingManager.onLoad = showPage;

function showPage() {
  loadingEl.textContent = 100;
  loadingEl.classList.add('hidden');
}
showPage(); // ← モデルを読み込むようになったら、この行は消す

// ------------------------------------------------------------
// 6. カウントダウン
// ------------------------------------------------------------
// 0 になる日時。末尾の +09:00 は「日本時間」という意味（海外の端末で開いても同じ瞬間に 0 になる）
const COUNTDOWN_END = new Date('2026-12-28T17:00:00+09:00').getTime();

// 数字を書き込む見出し
const countdownEls = document.querySelectorAll('.countdown');

// 数字を 2 桁にそろえる（5 → "05"）
const pad = (n) => String(n).padStart(2, '0');

// 残り時間を「日:時間:分:秒.1/100秒」で表示する（例: 06:07:27:45.08）
function updateCountdown() {
  // 残りミリ秒。Date.now() は今の時刻（ミリ秒）。過ぎたら 0 で止める
  const ms = Math.max(COUNTDOWN_END - Date.now(), 0);

  const days = Math.floor(ms / 86400000);         // 日
  const hours = Math.floor(ms / 3600000) % 24;    // 時間（0〜23）
  const minutes = Math.floor(ms / 60000) % 60;    // 分（0〜59）
  const seconds = Math.floor(ms / 1000) % 60;     // 秒（0〜59）
  const centiseconds = Math.floor(ms / 10) % 100; // 1/100 秒（0〜99）

  const text = `${pad(days)}:${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(centiseconds)}`;
  countdownEls.forEach((el) => { el.textContent = text; });
}

// 背景が動き出す時刻。ふつうは 0 になった瞬間。
// 0 を過ぎてから開いた人にも動きが見えるよう、その場合は開いた瞬間にする。
const startTAt = Math.max(COUNTDOWN_END, Date.now());

// 開始位置を動かす（0 になるまでは START_T_FROM のまま）
function updateStartT() {
  // 動き出してからの経過割合（0 → 1）。動き出す前は 0、5秒たったら 1 で止める
  const progress = THREE.MathUtils.clamp((Date.now() - startTAt) / 1000 / START_T_DURATION, 0, 1);
  // 動き始めと終わりをなめらかにする（smoothstep: 0→1 を S字カーブにする）
  const eased = progress * progress * (3 - 2 * progress);
  uniforms.uStartT.value = START_T_FROM + (START_T_TO - START_T_FROM) * eased;
}

// ------------------------------------------------------------
// 7. 毎フレームの処理
// ------------------------------------------------------------
const clock = new THREE.Timer(); // 経過時間を測る

function animate() {
  clock.update();
  uniforms.uTime.value = clock.getElapsed();

  updateStartT();
  updateCountdown();

  // 傾きにいきなり飛ばず、少しずつ近づける（0.05 = 1フレームで残りの5%進む）
  uniforms.uTilt.value.lerp(tilt, 0.05);

  if (canDraw) renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();
