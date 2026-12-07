// 바른한도: 블로그 새 글 + 대출 규제 뉴스 (10분 캐시)
const BLOG_RSS = 'https://rss.blog.naver.com/bareunhando.xml';
const NEWS_Q = '(주담대 OR 주택담보대출 OR LTV OR DSR OR 대출규제 OR 가계대출 OR 생활안정자금) when:7d';
const NEWS_SOURCES = [
  'https://www.fsc.go.kr/about/fsc_bbs_rss/?fid=0111',
  'https://www.korea.kr/rss/pressrelease.xml',
  'https://www.yna.co.kr/rss/economy.xml',
  'https://www.hankyung.com/feed/realestate',
  'https://www.hankyung.com/feed/finance',
  'https://www.hankyung.com/feed/economy',
  'https://rss.donga.com/economy.xml',
];
const SOURCE_NAME = { 'fsc.go.kr': '금융위원회', 'korea.kr': '정책브리핑', 'rss.donga.com': '동아일보', 'yna.co.kr': '연합뉴스', 'hankyung.com': '한국경제', 'mk.co.kr': '매일경제' };
const KEEP = /주담대|주택담보|(?<![A-Za-z])(LTV|DSR)(?![A-Za-z])|대출\s?규제|가계대출|가계부채|대환|생활안정|퇴거자금|스트레스\s?DSR|부동산\s?대책|토지거래허가|규제지역|전세대출|잔금대출|대출\s?(한도|금리|중단|제한|총량)|기준금리|주택\s?(구입|매수).{0,6}대출/i;
const DROP = /장학|기부|코인|비트코인|증시|코스피|코스닥|카드론|보험료|채용|학자금|햇살론|기업대출|소상공인|자영업자 대출|DSRV|\[게시판\]|\[인사\]|\[부고\]/;

function decode(s) {
  return (s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .trim();
}
function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>'));
  return m ? decode(m[1]) : '';
}
function items(xml) {
  return xml.split(/<item[\s>]/).slice(1).map(b => ({
    title: tag(b, 'title'),
    link: tag(b, 'link'),
    date: tag(b, 'pubDate'),
    source: tag(b, 'source'),
  }));
}
async function get(url) {
  const r = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (bareunhando feed)' },
    cf: { cacheTtl: 600 },
  });
  if (!r.ok) throw new Error('fetch ' + r.status);
  return r.text();
}
function iso(d) { const t = Date.parse(d); return isNaN(t) ? '' : new Date(t).toISOString(); }

async function build(debug) {
  const all = await Promise.allSettled([get(BLOG_RSS), ...NEWS_SOURCES.map(get)]);
  const blogXml = all[0];
  const newsXmls = all.slice(1);

  let blog = [];
  if (blogXml.status === 'fulfilled') {
    blog = items(blogXml.value).slice(0, 5).map(i => ({
      title: i.title,
      link: i.link.split('?')[0],
      date: iso(i.date),
    }));
  }

  let news = [];
  const report = [];
  const seen = new Set();
  newsXmls.forEach((res, n) => {
    const url = NEWS_SOURCES[n];
    if (res.status !== 'fulfilled') { report.push({ url, error: String(res.reason) }); return; }
    const list = items(res.value);
    let kept = 0;
    const host = new URL(url).hostname.replace(/^www\./, '');
    for (const i of list) {
      if (!i.source) i.source = SOURCE_NAME[host] || host;
      let title = i.title;
      if (i.source && title.endsWith(' - ' + i.source)) title = title.slice(0, -(i.source.length + 3));
      if (!KEEP.test(title) || DROP.test(title)) continue;
      const key = title.replace(/\s|[^\p{L}\p{N}]/gu, '').slice(0, 18);
      if (seen.has(key)) continue;
      seen.add(key);
      if (Date.now() - Date.parse(i.date) > 8 * 86400000) continue;
      news.push({ title, link: i.link, source: i.source, date: iso(i.date) });
      kept++;
    }
    report.push({ url, items: list.length, kept });
  });
  news.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  news = news.slice(0, 6);
  const out = { updated: new Date().toISOString(), blog, news };
  if (debug) out.report = report;
  return out;
}

export async function onRequestGet(context) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const debug = new URL(context.request.url).searchParams.has('debug');
  const key = new Request(new URL('/api/feed?v=2', context.request.url).toString());
  if (cache && !debug) {
    try { const hit = await cache.match(key); if (hit) return hit; } catch (e) {}
  }
  let data;
  try { data = await build(debug); } catch (e) { data = { updated: new Date().toISOString(), blog: [], news: [] }; }
  const res = new Response(JSON.stringify(data), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': debug ? 'no-store' : 'public, max-age=300',
    },
  });
  if (cache && !debug && data.news.length) {
    try { context.waitUntil(cache.put(key, res.clone())); } catch (e) {}
  }
  return res;
}
