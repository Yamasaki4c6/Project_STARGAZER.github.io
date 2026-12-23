// ============================================================
//  次に天体観測できる日（Open-Meteo の予報から判定する）
//  仕組みのメモは docs/observable-days.md
// ============================================================

// 観測する場所: 東京造形大学（東京都八王子市宇津貫町）のあたり
const LATITUDE = 35.624;
const LONGITUDE = 139.343;

// 夜のどの時間を見るか（日本時間の「時」）。17:00〜20:00 の 4 時間分 = 17 時〜21 時の枠
// ・直江さんの助言「17時〜18時を目安に開催」
// ・大学の施設は 21 時まで
const NIGHT_HOURS = [17, 18, 19, 20];

// 開催できるとみなす基準（多摩六都科学館・直江さんの基準）
export const RULES = {
  maxCloudCoverAvg: 20,      // 雲の量（%）: 4 時間の平均がこれ以下
  maxPrecipProbability: 10,  // 降水確率（%）: 4 時間のうち一番高い値がこれ以下
  maxHumidityAvg: 85,        // 湿度（%）: 4 時間の平均がこれ以下（高いとレンズが曇る）
  maxWindSpeed: 5,           // 風速（m/s、地上10m）: 4 時間のうち一番強い値がこれ以下（望遠鏡が揺れる）
};

// 載せる最後の日（展覧会「スコア」の会期の終わり）。会期を延ばすならここを変える
const LAST_DATE = '2026-12-31';

// 今日の観測枠が終わる時刻（日本時間）。これを過ぎたら今日は載せない
const END_HOUR_TODAY = 21;

// 決まった日を固定で載せるときはここに書く（"YYYY-MM-DD"）。
// 1つでも書いてあれば、予報の判定は使わずにこの日付だけを出す（過ぎた日は消える）。
// 空 [] に戻すと、予報から判定した日を出す元の動きに戻る。
// 2026/12/23: ikura さんの指定で 12/28 だけを表示
const PINNED_DATES = ['2026-12-28'];

const FORECAST_URL =
  'https://api.open-meteo.com/v1/forecast' +
  `?latitude=${LATITUDE}&longitude=${LONGITUDE}` +
  '&hourly=cloud_cover,precipitation_probability,relative_humidity_2m,wind_speed_10m' +
  '&wind_speed_unit=ms&timezone=Asia%2FTokyo&forecast_days=16';

// 今の日本時間を "YYYY-MM-DD" と「時」で返す（海外の端末で開いても日本時間で数える）
function nowInTokyo() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// Open-Meteo の hourly データから、基準を満たす日（"YYYY-MM-DD"）の一覧を作る
export function findObservableDays(hourly, now = nowInTokyo()) {
  // 日付ごとに、夜の時間帯の値だけを集める（time は "2026-12-23T18:00" のような日本時間の文字列）
  const nights = new Map();
  hourly.time.forEach((time, i) => {
    const date = time.slice(0, 10);
    const hour = Number(time.slice(11, 13));
    if (!NIGHT_HOURS.includes(hour)) return;
    if (!nights.has(date)) nights.set(date, []);
    nights.get(date).push({
      cloud: hourly.cloud_cover[i],
      precip: hourly.precipitation_probability[i],
      humidity: hourly.relative_humidity_2m[i],
      wind: hourly.wind_speed_10m[i],
    });
  });

  const days = [];
  for (const [date, hours] of nights) {
    if (date < now.date || date > LAST_DATE) continue;               // 過去の日と会期後の日は載せない
    if (date === now.date && now.hour >= END_HOUR_TODAY) continue;   // 今日の枠がもう終わっている
    if (hours.length < NIGHT_HOURS.length) continue;                 // 予報の最後の日などで時間がそろわない
    if (hours.some((h) => Object.values(h).some((v) => v === null || v === undefined))) continue; // 値が欠けている

    const ok =
      average(hours.map((h) => h.cloud)) <= RULES.maxCloudCoverAvg &&
      Math.max(...hours.map((h) => h.precip)) <= RULES.maxPrecipProbability &&
      average(hours.map((h) => h.humidity)) <= RULES.maxHumidityAvg &&
      Math.max(...hours.map((h) => h.wind)) <= RULES.maxWindSpeed;
    if (ok) days.push(date);
  }
  return days;
}

// "2026-12-25" → "12/25"
const toLabel = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

// 日付をページ下部の要素に書き込む（何もなければ隠したまま）
function render(el, days) {
  if (days.length === 0) return;
  el.textContent = days.map(toLabel).join('　');
  el.hidden = false;
}

// PINNED_DATES のうち、まだ過ぎていない日（今日は 21 時まで）
function upcomingPinnedDates(now = nowInTokyo()) {
  return PINNED_DATES.filter((date) =>
    date > now.date || (date === now.date && now.hour < END_HOUR_TODAY));
}

// ページ下部の要素に日付だけを書き込む。
// PINNED_DATES があればそれを出す。なければ予報を取りに行き、基準を満たす日を出す。
// 観測できる日がない・取得に失敗したときは何も出さない（要素は隠したまま）
export async function showObservableDays(el) {
  if (!el) return;
  if (PINNED_DATES.length > 0) {
    render(el, upcomingPinnedDates());
    return;
  }
  try {
    const res = await fetch(FORECAST_URL);
    if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
    const { hourly } = await res.json();
    render(el, findObservableDays(hourly));
  } catch (error) {
    console.warn('天気予報を取得できませんでした', error);
  }
}
