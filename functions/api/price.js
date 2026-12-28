// 바른한도: 아파트 최근 실거래가 조회 (국토교통부 아파트 매매 실거래가 자료)
// Cloudflare Pages 비밀 변수 MOLIT_KEY 필요. 주소는 저장하지 않음.
const API = 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade';

function json(body, status, cache) {
  return new Response(JSON.stringify(body), { status: status || 200, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cache ? 'public, max-age=' + cache : 'no-store',
    'X-Robots-Tag': 'noindex',
  } });
}
function val(b, name) {
  const m = b.match(new RegExp('<' + name + '>([^<]*)</' + name + '>'));
  return m ? m[1].trim() : '';
}
// 한국 시간 기준 이번 달부터 n개월
export function months(from, n, now) {
  const d = new Date((now || Date.now()) + 9 * 3600e3), out = [];
  for (let i = from; i < from + n; i++) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push(x.getUTCFullYear() + String(x.getUTCMonth() + 1).padStart(2, '0'));
  }
  return out;
}
// 이름 비교: '상계주공7단지아파트' 와 '상계주공7(고층)' 을 같은 단지로 봄. 숫자가 다르면 다른 단지
export function sameName(a, b) {
  const n = x => x.replace(/\(.*?\)/g, '').replace(/아파트|단지|제(?=\d)|[\s\-·,.]/g, '');
  const d = x => (x.match(/\d+/g) || []).join('-');
  a = n(a); b = n(b);
  if (!a || !b) return false;
  if (a === b) return true;
  const s = a.length < b.length ? a : b, l = s === a ? b : a;
  return d(a) === d(b) && s.length >= 4 && s.length / l.length >= 0.6 && l.includes(s);
}
export function pick(xml, umd, jibun, name) {
  const out = [];
  for (const b of xml.split('<item>').slice(1)) {
    if (b.indexOf(umd) < 0) continue;
    const u = val(b, 'umdNm');
    if (u !== umd && !u.endsWith(' ' + umd)) continue;
    const lot = val(b, 'jibun') === jibun;
    if (!lot && !(name && sameName(name, val(b, 'aptNm')))) continue;
    if (val(b, 'cdealType') === 'O') continue;            // 해제된 거래
    if (val(b, 'dealingGbn') === '직거래') continue;      // 가족 간 거래 등 시세와 다를 수 있음
    const price = +val(b, 'dealAmount').replace(/,/g, ''), area = +val(b, 'excluUseAr');
    if (!price || !area) continue;
    out.push({ lot, name: val(b, 'aptNm'), area, price,
      day: val(b, 'dealYear') + '-' + val(b, 'dealMonth').padStart(2, '0') + '-' + val(b, 'dealDay').padStart(2, '0') });
  }
  return out;
}
export function summarize(rows) {
  const g = {};
  rows.forEach(r => { const k = Math.floor(r.area); (g[k] = g[k] || []).push(r); });
  return Object.keys(g).map(Number).sort((a, b) => a - b).map(k => {
    const t = g[k].sort((a, b) => b.day < a.day ? -1 : 1).slice(0, 5);   // 최근 5건
    const p = t.map(x => x.price).sort((a, b) => a - b), m = p.length >> 1;
    const mid = p.length % 2 ? p[m] : (p[m - 1] + p[m]) / 2;
    return { area: k, mid: Math.round(mid), low: p[0], high: p[p.length - 1], n: p.length, last: t[0].day.slice(0, 7) };
  });
}
async function month(key, lawd, ym) {
  const k = key.includes('%') ? key : encodeURIComponent(key);
  const r = await fetch(API + '?serviceKey=' + k + '&LAWD_CD=' + lawd + '&DEAL_YMD=' + ym + '&pageNo=1&numOfRows=2000',
    { signal: AbortSignal.timeout(8000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 21600, '400-599': 0 } } });
  if (!r.ok) throw new Error('api ' + r.status);
  const t = await r.text();
  const code = val(t, 'resultCode');
  if (code !== '000' && code !== '00') throw new Error('api code ' + (code || val(t, 'returnReasonCode') || '?'));
  return t;
}
export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  const lawd = q.get('lawd') || '', umd = (q.get('umd') || '').trim(), name = (q.get('name') || '').trim().slice(0, 40), jibun = (q.get('jibun') || '').trim();
  if (!/^\d{5}$/.test(lawd) || !/^[가-힣0-9· ]{1,20}$/.test(umd) || !/^\d{1,5}(-\d{1,5})?$/.test(jibun)) return json({ ok: false, why: 'input' }, 400);
  const site = request.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin') return json({ ok: false, why: 'origin' }, 403);
  if (!env.MOLIT_KEY) return json({ ok: false, why: 'setup' }, 503);
  let rows = [], failed = 0, asked = 0;
  for (const from of [0, 6]) {                            // 6개월 먼저, 거래가 없으면 1년까지
    const got = await Promise.allSettled(months(from, 6).map(ym => month(env.MOLIT_KEY.trim(), lawd, ym)));
    asked += got.length;
    got.forEach(x => {
      if (x.status === 'fulfilled') rows = rows.concat(pick(x.value, umd, jibun, name));
      else { failed++; console.log('price', String(x.reason && x.reason.message)); }
    });
    if (rows.length) break;
  }
  // 지번이 맞는 거래가 있으면 그것만, 없으면(단지에 지번이 여러 개) 이름이 같은 단지의 거래
  if (rows.some(x => x.lot)) rows = rows.filter(x => x.lot);
  if (!rows.length && failed) return json({ ok: false, why: 'api' }, 502);
  return json({ ok: true, name: [...new Set(rows.map(x => x.name))].slice(0, 3).join(', '), sizes: summarize(rows) }, 200, failed ? 0 : 21600);
}
