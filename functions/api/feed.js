// 바른한도: 블로그 새 글 + 대출 규제 뉴스 (10분 캐시)
const BLOG_RSS = 'https://rss.blog.naver.com/bareunhando.xml';
const NEWS_Q = '(주담대 OR 주택담보대출 OR LTV OR DSR OR 대출규제 OR 가계대출 OR 생활안정자금) when:7d';
const NEWS_RSS = 'https://news.google.com/rss/search?q=' + encodeURIComponent(NEWS_Q) + '&hl=ko&gl=KR&ceid=KR:ko';
const KEEP = /주담대|주택담보|LTV|DSR|대출\s?규제|가계대출|대환|생활안정|퇴거|스트레스|부동산\s?대책|토지거래허가|규제지역|전세대출|잔금/i;
const DROP = /장학|기부|코인|비트코인|증시|코스피|코스닥|카드사|보험료|채용/;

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
    cf: { cacheTtl: 600, cacheEverything: true },
  });
  if (!r.ok) throw new Error('fetch ' + r.status);
  return r.text();
}
function iso(d) { const t = Date.parse(d); return isNaN(t) ? '' : new Date(t).toISOString(); }

async function build() {
  const [blogXml, newsXml] = await Promise.allSettled([get(BLOG_RSS), get(NEWS_RSS)]);

  let blog = [];
  if (blogXml.status === 'fulfilled') {
    blog = items(blogXml.value).slice(0, 5).map(i => ({
      title: i.title,
      link: i.link.split('?')[0],
      date: iso(i.date),
    }));
  }

  let news = [];
  if (newsXml.status === 'fulfilled') {
    const seen = new Set();
    for (const i of items(newsXml.value)) {
      let title = i.title;
      if (i.source && title.endsWith(' - ' + i.source)) title = title.slice(0, -(i.source.length + 3));
      if (!KEEP.test(title) || DROP.test(title)) continue;
      const key = title.replace(/\s|[^\p{L}\p{N}]/gu, '').slice(0, 18);
      if (seen.has(key)) continue;
      seen.add(key);
      news.push({ title, link: i.link, source: i.source, date: iso(i.date) });
    }
    news.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    news = news.slice(0, 6);
  }
  return { updated: new Date().toISOString(), blog, news };
}

export async function onRequestGet(context) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL('/api/feed?v=1', context.request.url).toString());
  if (cache) {
    try { const hit = await cache.match(key); if (hit) return hit; } catch (e) {}
  }
  let data;
  try { data = await build(); } catch (e) { data = { updated: new Date().toISOString(), blog: [], news: [] }; }
  const res = new Response(JSON.stringify(data), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600',
    },
  });
  if (cache && (data.blog.length || data.news.length)) {
    try { context.waitUntil(cache.put(key, res.clone())); } catch (e) {}
  }
  return res;
}
