// The site's shared labels and the editorial blurb rule, the same file the
// pages load (MARKET_LOCALE), so a card reads the same before and after the
// browser re-renders it.
import { availableIndicatorCodes, listedIndicators } from './_market-indicators.js';
import { SOCIAL_PROFILES as FOOTER_SOCIAL_PROFILES } from './_footer.js';
import '../assets/locale.js';
// The search-title rule the admin publisher applies before it stores one.
import '../assets/report-metadata.js';

export const PRODUCTION_ORIGIN = 'https://snowshagal.com';

// Landscape 1200x630 card used wherever a page has no artwork of its own.
export const SOCIAL_FALLBACK_IMAGE = '/assets/social/snowshagal-home.jpg';

// Report covers are 900x1350 portrait, and a 1.91:1 unfurler keeps only the
// middle 35% of them, which cut the report title away on four of five sampled
// covers and sliced through the glyphs on one. So a report with a cover gets a
// 1200x630 card composed from it — the cover whole on the left, the brand and
// category on the right — written to this directory at publish time and named
// after the post id. A report without a cover falls back to the brand card.
//
// twitter:image is unaffected: X shows a summary thumbnail rather than a
// cropped band, so it keeps the cover itself.
export const SOCIAL_REPORT_CARD_DIR = 'covers/share';

export const CATEGORY_LANDINGS = Object.freeze({
  daily: {
    ko: {
      title: '한국 주식시장 데일리 리포트 | Snowshagal',
      description: '코스피·코스닥 마감과 외국인·기관 수급, 원/달러 환율과 주요 산업의 움직임을 거래일별로 정리합니다. 당일 시장을 움직인 요인과 다음 거래일에 살펴볼 변수를 Snowshagal 데일리 리포트에서 확인하세요.',
      heading: '한국 주식시장 데일리 리포트',
      lead: '한국 증시의 지수와 수급을 정리하고 다음 거래일에 주목할 이슈를 짚습니다.'
    },
    en: {
      title: 'Korean Market Daily Reports | Snowshagal',
      description: 'Review Korean stocks by trading day: KOSPI and KOSDAQ moves, foreign and institutional flows, sector drivers, and signals to watch in the next session.',
      heading: 'Korean Market Daily Reports',
      lead: 'Daily coverage of Korean market moves, investor flows, and what to watch next.'
    }
  },
  weekly: {
    ko: {
      title: '주간 시장 전망 및 위클리 리포트 | Snowshagal',
      description: '한 주의 한국 시장을 복기하고 금리·환율·수급 등 다음 주 핵심 변수를 정리한 위클리 리포트입니다.',
      heading: '주간 시장 전망 및 위클리 리포트',
      lead: '한 주간의 시장 흐름을 돌아보고 다음 주 주요 일정과 이슈를 짚습니다.'
    },
    en: {
      title: 'Korean Market Weekly Outlooks | Snowshagal',
      description: 'Weekly reviews and outlooks covering Korean market moves, rates, currencies, flows, and the variables ahead.',
      heading: 'Korean Market Weekly Outlooks',
      lead: 'Korean markets this week and what to watch next.'
    }
  },
  research: {
    ko: {
      title: '한국 시장 심층 리서치 | Snowshagal',
      description: '산업·기업·정책과 주요 경제·시장 이슈의 구조적 변화를 깊이 살펴보는 Snowshagal 리서치 아카이브입니다.',
      heading: '한국 시장 심층 리서치',
      lead: '산업·기업·정책의 변화가 시장에 미치는 영향을 분석합니다.'
    },
    en: {
      title: 'Korean Market Research | Snowshagal',
      description: 'In-depth Snowshagal research on structural shifts across industries, companies, policy, and major market issues.',
      heading: 'Korean Market Research',
      lead: 'In-depth analysis of Korean industries, companies, and policy.'
    }
  },
  basics: {
    ko: {
      title: '경제·주식시장 기초 설명 | Snowshagal 시장 입문',
      description: '주가지수와 거래시간, 주문 체결과 투자자 수급 등 한국 주식시장의 기본 개념을 설명합니다. 시장 입문 글과 용어 사전을 통해 경제지표와 시장 데이터를 읽는 데 필요한 배경을 주제별로 찾아볼 수 있습니다.',
      heading: '시장 입문',
      lead: '경제와 주식시장의 기본 개념을 사례와 함께 설명합니다.'
    },
    en: {
      title: 'Market Basics | Snowshagal',
      description: 'Learn how Korean stock markets work, from indices and trading hours to order execution and investor flows. Browse beginner guides and the market glossary.',
      heading: 'Market Basics',
      lead: 'A guide to how markets work, from trading to economic data.'
    }
  },
  note: {
    ko: {
      title: '시장·투자 아이디어와 관찰 | Snowshagal 투자 인사이트',
      description: '기업과 산업의 변화, 환율·금리와 자금 흐름을 주제로 한 Snowshagal의 투자 인사이트입니다. 공개 자료를 바탕으로 시장의 배경과 확인할 지표를 정리한 글을 주제별로 찾아 읽을 수 있습니다.',
      heading: '투자 인사이트',
      lead: '시장 이슈와 데이터를 투자 관점에서 해석합니다.'
    },
    en: {
      title: 'Investment Insights | Snowshagal',
      description: 'Explore Korean companies, industries, currencies and capital flows through focused investment notes, with public sources and indicators to follow.',
      heading: 'Investment Insights',
      lead: 'What market developments and new data mean for investors.'
    }
  }
});

export const CATEGORY_SLUGS = Object.freeze({
  daily: 'daily',
  weekly: 'weekly',
  research: 'research',
  basics: 'basics',
  note: 'notes'
});

// Having a cover does not mean a card exists: composing one can fail, and
// publishing continues without it. Only `shareCardImage`, written when a card
// was actually committed, may be trusted — and only when it names the card
// this post owns, so metadata can never point the crawler somewhere else.
export function reportCardPath(post) {
  const declared = String(post?.shareCardImage || '').replace(/^\/+/, '');
  if (!declared || !post?.id) return '';
  return declared === `${SOCIAL_REPORT_CARD_DIR}/${post.id}.jpg` ? declared : '';
}

/**
 * The 450px thumbnail that sits beside every cover: `covers/x.webp` →
 * `covers/x-450.webp`. Always WebP, whatever the original was.
 *
 * The homepage draws a cover at 112px on a desktop and never wider than 140px
 * on a phone, so even a 3× screen needs 420 source pixels at most. Sending
 * the 900×1350 original there is four times the pixels any of those cards
 * can show. The original stays where it is for the report page, the share
 * card and anyone who wants the full artwork.
 */
export const COVER_THUMBNAIL_WIDTH = 450;
export const COVER_ORIGINAL_WIDTH = 900;

export function coverThumbnailPath(cover) {
  const normalized = normalizeSitePath(cover);
  const match = normalized.match(/^(.*)\.(webp|png|jpe?g)$/i);
  return match ? `${match[1]}-${COVER_THUMBNAIL_WIDTH}.webp` : '';
}

/**
 * Where each cover surface draws its image, as the `sizes` the browser needs
 * in order to pick the smaller file. Each is the layout's own measure, not a
 * shared guess: a `100vw` here would send the 900px original to a 112px card.
 */
export const LATEST_CARD_COVER_SIZES = '(max-width: 760px) 30vw, 112px';
export const HERO_FEATURED_COVER_SIZES = '(max-width: 760px) 48px, 78px';
// Cover columns in the editorial category spread, from assets/editorial-shell.css.
export const CATEGORY_FEATURED_COVER_SIZES = '(max-width: 680px) 72px, (max-width: 950px) 96px, 128px';

/**
 * The thumbnail a post actually has, or nothing.
 *
 * Only `coverThumbnail` in the post's metadata counts: it is written when the
 * file was committed and removed when it was not, so the cards never name a
 * file that was merely expected. A browser does not fall back to `src` when a
 * srcset candidate is missing — it shows a broken image — so guessing here
 * would turn one failed thumbnail into a broken card.
 */
export function coverThumbnailOf(post) {
  const thumbnail = normalizeSitePath(post?.coverThumbnail);
  return /-450\.webp$/i.test(thumbnail) ? thumbnail : '';
}

/**
 * An <img> for a post's cover. With a thumbnail it offers both files and lets
 * the browser choose by the space it actually has; without one it is the
 * plain original, exactly as the cards were before thumbnails existed.
 *
 * Covers load lazily unless the caller says otherwise: `{ loading: 'eager' }`
 * is for the one cover that is a page's largest first paint, which a lazy
 * image only requests after every stylesheet has arrived and laid out.
 */
export function coverImageMarkup(post, sizes, { loading } = {}) {
  const original = normalizeSitePath(post?.coverImage);
  const thumbnail = coverThumbnailOf(post);
  const loadingAttr = loading === 'eager' ? 'eager' : 'lazy';
  if (!original) return '';
  if (!thumbnail) return `<img src="/${escapeHtml(original)}" alt="" loading="${loadingAttr}">`;
  return `<img src="/${escapeHtml(original)}"`
    + ` srcset="/${escapeHtml(thumbnail)} ${COVER_THUMBNAIL_WIDTH}w, /${escapeHtml(original)} ${COVER_ORIGINAL_WIDTH}w"`
    + ` sizes="${escapeHtml(sizes)}"`
    + ` width="${COVER_ORIGINAL_WIDTH}" height="${COVER_ORIGINAL_WIDTH * 3 / 2}"`
    + ` alt="" loading="${loadingAttr}">`;
}

// Uploaded report HTML declares no icon, so the shared shell supplies one.
export const FAVICON_TAGS = '<link rel="icon" href="/favicon.ico" sizes="any">'
  + '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">'
  + '<link rel="apple-touch-icon" href="/apple-touch-icon.png">'
  + '<link rel="manifest" href="/site.webmanifest">';

export function postLanguage(post) {
  return post?.lang === 'en' ? 'en' : 'ko';
}

export function categoryLandingPath(type, lang = 'ko') {
  const slug = CATEGORY_SLUGS[type];
  if (!slug) return '';
  return lang === 'en' ? `/en/${slug}/` : `/${slug}/`;
}

export function categoryLandingFromPath(pathname) {
  const normalized = `/${normalizeSitePath(pathname).replace(/\/+$/, '')}/`;
  const match = normalized.match(/^\/(en\/)?(daily|weekly|research|basics|notes)\/$/i);
  if (!match) return null;
  const lang = match[1] ? 'en' : 'ko';
  const slug = match[2].toLowerCase();
  const type = Object.keys(CATEGORY_SLUGS).find((key) => CATEGORY_SLUGS[key] === slug);
  return type ? { type, lang, path: categoryLandingPath(type, lang) } : null;
}

export function categoryHasPosts(posts, type, lang) {
  return (Array.isArray(posts) ? posts : []).some((post) => (
    post?.type === type
    && postLanguage(post) === lang
    && normalizeSitePath(post?.href)
  ));
}

export function categoryAlternates(posts, type) {
  if (!categoryHasPosts(posts, type, 'ko') || !categoryHasPosts(posts, type, 'en')) return [];
  const ko = `${PRODUCTION_ORIGIN}${categoryLandingPath(type, 'ko')}`;
  const en = `${PRODUCTION_ORIGIN}${categoryLandingPath(type, 'en')}`;
  return [
    { lang: 'ko', href: ko },
    { lang: 'en', href: en },
    { lang: 'x-default', href: ko }
  ];
}

export function categoryAlternateTags(posts, type) {
  return categoryAlternates(posts, type)
    .map((entry) => `<link rel="alternate" hreflang="${entry.lang}" href="${escapeHtml(entry.href)}">`)
    .join('');
}

export function normalizeSitePath(value) {
  let path = String(value || '').split(/[?#]/, 1)[0].replace(/^\/+/, '');
  try { path = decodeURIComponent(path); } catch (_) {}
  return path.replace(/\\/g, '/');
}

export function absoluteSiteUrl(path) {
  const normalized = normalizeSitePath(path);
  return new URL(`/${normalized}`, PRODUCTION_ORIGIN).href;
}

export function reportSiteUrl(path) {
  const normalized = normalizeSitePath(path).replace(/\.html?$/i, '');
  return new URL(`/${normalized}`, PRODUCTION_ORIGIN).href;
}

/**
 * Strip .html extension from a report href for internal navigation links.
 * Returns a root-relative path like "/reports/foo" (no .html).
 * Only applies to paths under reports/; other paths pass through unchanged.
 */
export function cleanReportHref(href) {
  const str = String(href || '').trim();
  const match = str.match(/^([^?#]*)([?#].*)?$/);
  const pathPart = (match && match[1]) || '';
  const suffix = (match && match[2]) || '';
  const normalized = normalizeSitePath(pathPart);
  if (/^reports\//i.test(normalized)) {
    return `/${normalized.replace(/\.html?$/i, '')}${suffix}`;
  }
  return `/${normalized}${suffix}`;
}

const postPaths = new WeakMap();
const deployedPostLists = new WeakSet();
const reportPathKey = path => normalizeSitePath(path).replace(/\.html?$/i, '');

export function findPostByPath(posts, pathname) {
  const normalized = reportPathKey(pathname);
  if (!deployedPostLists.has(posts)) return posts.find(post => reportPathKey(post?.href) === normalized) || null;
  let byPath = postPaths.get(posts);
  if (!byPath) {
    byPath = new Map();
    for (const post of posts) {
      const key = reportPathKey(post?.href);
      if (!byPath.has(key)) byPath.set(key, post);
    }
    postPaths.set(posts, byPath);
  }
  return byPath.get(normalized) || null;
}

// Keep the chronological reading path available in the first HTTP response,
// including when the browser cannot load posts.json or execute report-shell.js.
// The richer Shadow DOM discovery UI replaces this only after it has rendered.
/**
 * The Daily report's link to that session's own market page
 * (/market/YYYY-MM-DD/), or ''. `marketDate` is the date of the published
 * final Market Close the report's facts came from: the page exists exactly
 * when that record does, so a Daily without one gets no link.
 */
export function reportMarketSessionLink(post, marketDate) {
  const date = String(marketDate || '');
  if (post?.type !== 'daily' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  if (String(post.reportDate || post.date || '').slice(0, 10) !== date) return '';
  const lang = postLanguage(post);
  const [year, month, day] = date.split('-').map(Number);
  const en = lang === 'en';
  const href = `${en ? '/en' : ''}/market/${date}/`;
  const label = en ? 'Market data for this session' : '이날의 시장 수치';
  const title = en
    ? `Korea Market Close, ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)))}: closes, investor flows, FX and rates`
    : `${month}월 ${day}일 한국 증시 마감: 종가·수급·환율·금리 한눈에`;
  return `<a href="${href}" data-market-session="${date}"><span>${label}</span><strong>${escapeHtml(title)}</strong></a>`;
}

export function reportReadingNavigation(posts, post, { marketDate = '' } = {}) {
  if (!post || !categoryLandingPath(post.type)) return '';
  const lang = postLanguage(post);
  const path = value => normalizeSitePath(value).replace(/\.html?$/i, '').toLowerCase();
  const siblings = (Array.isArray(posts) ? posts : [])
    .filter(candidate => candidate?.href && candidate.type === post.type && postLanguage(candidate) === lang)
    .sort((a, b) => String(a.reportDate || a.date || '').localeCompare(String(b.reportDate || b.date || ''))
      || String(a.registeredAt || '').localeCompare(String(b.registeredAt || '')));
  const index = siblings.findIndex(candidate => path(candidate.href) === path(post.href));
  if (index < 0) return '';
  const links = [[siblings[index - 1], 'prev', lang === 'en' ? 'Previous' : '이전 글'],
    [siblings[index + 1], 'next', lang === 'en' ? 'Next' : '다음 글']]
    .filter(([candidate]) => candidate)
    .map(([candidate, rel, label]) => `<a href="${escapeHtml(cleanReportHref(candidate.href))}" rel="${rel}"><span>${label}</span><strong>${escapeHtml(candidate.title)}</strong></a>`)
    .join('');
  // Provide one same-language, cross-category recommendation without an
  // additional request or repeating the browser's full related-report rank.
  const tags = Array.isArray(post.tags) ? post.tags : [];
  const related = tags.length && posts.find(candidate => candidate?.href
    && candidate.type !== post.type && postLanguage(candidate) === lang
    && Array.isArray(candidate.tags) && candidate.tags.some(tag => tags.includes(tag)));
  const relatedLink = related
    ? `<a href="${escapeHtml(cleanReportHref(related.href))}" data-related-report><span>${lang === 'en' ? 'Related report' : '관련 리포트'}</span><strong>${escapeHtml(related.title)}</strong></a>`
    : '';
  const marketLink = reportMarketSessionLink(post, marketDate);
  if (!links && !marketLink && !relatedLink) return '';
  return `<nav id="mrs-reading-nav" aria-label="${lang === 'en' ? 'Previous and Next Reports' : '이전/다음 리포트'}">
<style>
#mrs-reading-nav{all:initial!important;box-sizing:border-box!important;display:grid!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))!important;gap:24px!important;width:100%!important;max-width:860px!important;clear:both!important;margin:32px auto!important;padding:24px 20px!important;border-top:1px solid #d8d0c2!important;font:15px/1.55 system-ui,sans-serif!important;background:#f7f3eb!important;color:#22241f!important}
#mrs-reading-nav a{all:initial!important;box-sizing:border-box!important;display:flex!important;flex-direction:column!important;gap:6px!important;min-width:0!important;font:inherit!important;color:inherit!important;text-decoration:none!important;cursor:pointer!important;overflow-wrap:anywhere!important}
#mrs-reading-nav span{all:initial!important;display:block!important;font:12px/1.5 system-ui,sans-serif!important;color:#666b62!important}
#mrs-reading-nav strong{all:initial!important;display:block!important;font:600 16px/1.5 system-ui,sans-serif!important;color:inherit!important;overflow-wrap:anywhere!important}
#mrs-reading-nav a:hover strong{text-decoration:underline!important}#mrs-reading-nav a:focus-visible{outline:2px solid #344b40!important;outline-offset:4px!important}
${marketLink ? '#mrs-reading-nav a[data-market-session]{grid-column:1/-1!important}' : ''}</style>${marketLink}${links}${relatedLink}</nav>`;
}

export function findTranslationCounterpart(posts, post) {
  const groupKey = (candidate) => String(candidate?.translationGroup || candidate?.id || '').trim();
  const group = groupKey(post);
  if (!group) return null;
  const lang = postLanguage(post);
  const grouped = (Array.isArray(posts) ? posts : []).filter((candidate) => (
    groupKey(candidate) === group
  ));
  const korean = grouped.filter((candidate) => postLanguage(candidate) === 'ko');
  const english = grouped.filter((candidate) => postLanguage(candidate) === 'en');
  if (korean.length !== 1 || english.length !== 1) return null;
  return lang === 'en' ? korean[0] : english[0];
}

export function reportAlternates(posts, post, counterpart = findTranslationCounterpart(posts, post)) {
  if (!counterpart) return [];
  const entries = [post, counterpart]
    .map((candidate) => ({ lang: postLanguage(candidate), href: reportSiteUrl(candidate.href) }))
    .sort((left, right) => left.lang.localeCompare(right.lang));
  const korean = entries.find((entry) => entry.lang === 'ko');
  if (korean) entries.push({ lang: 'x-default', href: korean.href });
  return entries;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isoDateParts(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
}

function reportDateLabel(post, lang) {
  const parts = isoDateParts(post?.reportDate || post?.date);
  if (!parts) return '';
  if (lang === 'ko') return `${parts.year}년 ${parts.month}월 ${parts.day}일`;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  }).format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)));
}

// ---------------------------------------------------------------------------
// Report <title> / description
//
// A report's H1 is its editorial headline and stays untouched. The <title>
// and description are written for search intent instead: what the market
// did, on which date, then the brand. Every number comes from `facts`
// (functions/_report-facts.js, the published Market Close row); when there is
// no such row the wording below degrades to a dated fallback with no numbers,
// never to a guess scraped out of the HTML.
// ---------------------------------------------------------------------------
const DESCRIPTION_MAX = 180;
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const normalizeText = (value) => String(value || '').replace(/\s+/g, ' ').trim();

function limitText(value, max = DESCRIPTION_MAX) {
  const text = normalizeText(value);
  if (text.length <= max) return text;
  const clipped = text.slice(0, max - 1).replace(/[\s,;:·\-]+\S*$/, '').trim();
  return `${clipped || text.slice(0, max - 1).trim()}…`;
}

export function formatIndexLevel(value) {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export function formatSignedPct(value) {
  const fixed = Math.abs(value).toFixed(2);
  if (Number(fixed) === 0) return '0.00%';
  return `${value > 0 ? '+' : '-'}${fixed}%`;
}

function trimZeros(text) {
  return text.replace(/\.?0+$/, '');
}

// `value` is in KRW billion (10억원), the unit the Market Close contract uses.
export function formatFlowAmount(value, lang) {
  const abs = Math.abs(value);
  if (lang === 'en') {
    return abs >= 1000 ? `KRW ${trimZeros((abs / 1000).toFixed(2))}tn` : `KRW ${Math.round(abs).toLocaleString('en-US')}bn`;
  }
  return abs >= 1000 ? `${trimZeros((abs / 1000).toFixed(2))}조` : `${Math.round(abs * 10).toLocaleString('en-US')}억`;
}

function flowPhrase(investor, value, lang, style = 'title') {
  if (typeof value !== 'number' || !Number.isFinite(value) || value === 0) return '';
  const amount = formatFlowAmount(value, lang);
  const names = { foreign: { ko: '외국인', en: 'Foreign' }, institution: { ko: '기관', en: 'Institutions' }, individual: { ko: '개인', en: 'Retail' } };
  const name = names[investor][lang === 'en' ? 'en' : 'ko'];
  if (lang === 'en') {
    if (style === 'title') return `${name} Net ${value > 0 ? 'Buy' : 'Sell'} ${amount}`;
    const verb = value > 0 ? 'net bought' : 'net sold';
    return investor === 'foreign' ? `Foreign investors ${verb} ${amount}` : `${name.toLowerCase()} ${verb} ${amount}`;
  }
  return `${name} ${amount} ${value > 0 ? '순매수' : '순매도'}`;
}

function shortDateLabel(reportDate, lang) {
  const parts = isoDateParts(reportDate);
  if (!parts) return '';
  return lang === 'en' ? `${EN_MONTHS[parts.month - 1]} ${parts.day}` : `${parts.month}월 ${parts.day}일`;
}

function periodLabel(period, lang) {
  const start = isoDateParts(period?.start);
  const end = isoDateParts(period?.end);
  if (!start || !end) return '';
  if (lang === 'en') return `${EN_MONTHS[start.month - 1]} ${start.day}–${EN_MONTHS[end.month - 1]} ${end.day}`;
  return `${start.month}월 ${start.day}일–${end.month}월 ${end.day}일`;
}

function weeklyPeriodOf(reportDate) {
  const parts = isoDateParts(reportDate);
  if (!parts) return null;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const day = date.getUTCDay();
  const monday = new Date(date.getTime() - (day === 0 ? 6 : day - 1) * 86400000);
  const friday = new Date(monday.getTime() + 4 * 86400000);
  return { start: monday.toISOString().slice(0, 10), end: friday.toISOString().slice(0, 10) };
}

export function postTagLabels(post, lang, tagRegistry = null, max = 3) {
  return (Array.isArray(post?.tags) ? post.tags : [])
    .map((tag) => tagLabel(tag, lang, tagRegistry))
    .filter(Boolean)
    .filter((label, index, all) => all.indexOf(label) === index)
    .slice(0, max);
}

// The closes a Daily title names, in the words people search with: the
// KOSPI close, then the KOSDAQ close when the row has one.
function dailyCloses(facts, lang) {
  const kospi = `${lang === 'en' ? 'KOSPI' : '코스피'} ${formatIndexLevel(facts.kospi.close)}`;
  return facts.kosdaq ? `${kospi} · ${lang === 'en' ? 'KOSDAQ' : '코스닥'} ${formatIndexLevel(facts.kosdaq.close)}` : kospi;
}

// Whether the row carries the session's foreign or institutional net flow.
function hasDailyFlows(facts) {
  return [facts?.foreignNet, facts?.institutionNet].some((value) => typeof value === 'number' && Number.isFinite(value) && value !== 0);
}

function dailyFactsFor(post, facts) {
  if (!facts || facts.kind !== 'daily' || !facts.kospi) return null;
  const reportDate = String(post?.reportDate || post?.date || '').slice(0, 10);
  return facts.marketDate === reportDate ? facts : null;
}

function weeklyFactsFor(post, facts) {
  if (!facts || facts.kind !== 'weekly' || !facts.period || typeof facts.pct !== 'number' || !Number.isFinite(facts.pct)) return null;
  return facts;
}

function legacyContext(post, lang) {
  const type = CATEGORY_LANDINGS[post?.type]?.[lang]?.heading || (lang === 'en' ? 'Market Report' : '시장 리포트');
  if (post?.type === 'daily') return lang === 'en' ? 'Korean Market Daily Report' : '한국 주식시장 데일리';
  if (post?.type === 'weekly') return lang === 'en' ? 'Korean Market Weekly Outlook' : '주간 시장 전망';
  return type;
}

// The post's own search title, when its category takes one (never a Daily or
// a Weekly, whose titles carry the session's close).
export function postSeoTitle(post) {
  const rules = globalThis.REPORT_METADATA;
  return rules.acceptsSeoTitle(post?.type) ? rules.seoTitleText(post?.seoTitle) : '';
}

// What the uploaded report says about itself in its <head>, read by the
// middleware as the page streams: `report-seo-title`, `report-seo-description`
// and `report-takeaway`. Absent on older uploads, which keep the generated text.
function reportOwnMeta(options) {
  const meta = options?.reportMeta || {};
  return {
    seoTitle: normalizeText(meta.seoTitle),
    seoDescription: normalizeText(meta.seoDescription),
    takeaway: normalizeText(meta.takeaway)
  };
}

export function reportSeoTitle(post, options = {}) {
  // The report's own search title, used exactly as written: it already ends
  // in " | Snowshagal", so nothing is added to it.
  const own = reportOwnMeta(options).seoTitle;
  if (own) return own;
  const lang = postLanguage(post);
  const title = normalizeText(post?.title);
  const date = reportDateLabel(post, lang);
  const reportDate = String(post?.reportDate || post?.date || '').slice(0, 10);

  if (post?.type === 'daily') {
    const facts = dailyFactsFor(post, options.facts);
    const day = shortDateLabel(reportDate, lang);
    // Date, the closes and the investor flows, as a search for the day's
    // close is typed: "10월 22일 코스피 코스닥 마감 외국인 기관 수급".
    if (facts && day) {
      const flows = hasDailyFlows(facts);
      return lang === 'en'
        ? `${day} ${dailyCloses(facts, lang)} Close${flows ? ' & Flows' : ''} | Snowshagal`
        : `${day} ${dailyCloses(facts, lang)} 마감${flows ? ' | 외국인·기관 수급' : ''} | Snowshagal`;
    }
    // No published close for this date: say what the page is, with no number.
    if (day) {
      return lang === 'en'
        ? `${day} KOSPI & KOSDAQ Close · ${title} | Snowshagal`
        : `${day} 코스피·코스닥 마감 · ${title} | Snowshagal`;
    }
  }

  if (post?.type === 'weekly') {
    const facts = weeklyFactsFor(post, options.facts);
    const period = periodLabel(facts?.period || weeklyPeriodOf(reportDate), lang);
    const themes = postTagLabels(post, lang, options.tagRegistry);
    if (facts && period) {
      const catalyst = themes.length ? themes.join(lang === 'en' ? ', ' : '·') : title;
      return lang === 'en'
        ? `KOSPI Week ${formatSignedPct(facts.pct)} · ${catalyst} | ${period} | Snowshagal`
        : `코스피 주간 ${formatSignedPct(facts.pct)} · ${catalyst} | ${period} | Snowshagal`;
    }
    if (period) {
      return lang === 'en'
        ? `${period} Korea Market Weekly · ${title} | Snowshagal`
        : `${period} 주간 시장 전망 · ${title} | Snowshagal`;
    }
  }

  // A Research, Note or Basics post whose author wrote its own search title
  // keeps it; the brand is the only thing added.
  const ownTitle = postSeoTitle(post);
  if (ownTitle) return `${ownTitle} | Snowshagal`;

  if (post?.type === 'research') {
    const themes = postTagLabels(post, lang, options.tagRegistry);
    if (title && themes.length) {
      return lang === 'en'
        ? `${title} | ${themes.join(', ')} Research | Snowshagal`
        : `${title} | ${themes.join('·')} 리서치 | Snowshagal`;
    }
  }

  const context = legacyContext(post, lang);
  const datedContext = date ? (lang === 'en' ? `${context} — ${date}` : `${date} ${context}`) : context;
  return [datedContext, title, 'Snowshagal'].filter(Boolean).join(' | ');
}

// The sentence that says what the day meant: the Market Close row's own
// takeaway first, then the one published with the post, then its summary.
function dailyTakeaway(post, facts, lang) {
  return normalizeText(facts?.takeaway?.[lang]) || normalizeText(post?.takeaway) || normalizeText(post?.summary);
}

// A text written as a sentence: kept as it is when it already ends one — a
// full stop, question or exclamation mark or an ellipsis, with any closing
// quotes or brackets after it — and given a full stop otherwise. A question
// stays a question, so "되는가?" never turns into "되는가?.".
const SENTENCE_END = /[.!?…。！？]["'”’」』)\]]*$/;
export function sentence(value) {
  const text = normalizeText(value);
  if (!text) return '';
  return SENTENCE_END.test(text) ? text : `${text}.`;
}

// The public name of a post's category, as the site's own labels give it
// (assets/locale.js): 데일리 · 위클리 · 리서치 · 투자 인사이트 · 시장 입문.
function categoryLabel(type, lang) {
  return globalThis.MARKET_LOCALE.copy[lang === 'en' ? 'en' : 'ko'].categories[type]?.label || (lang === 'en' ? 'Report' : '리포트');
}

// What a post is, in facts alone, for one with no editorial line: its date,
// its category and its title. Whatever of the three exists is used, so the
// result is never empty and never claims anything the post does not say.
function factualDescription(post, lang) {
  const head = [reportDateLabel(post, lang), categoryLabel(post?.type, lang)].filter(Boolean).join(' ');
  return sentence([head, normalizeText(post?.title)].filter(Boolean).join(' — '));
}

/**
 * A report's search and share description, one of three things:
 * - a Daily or a Weekly with a published Market Close: the facts, then the
 *   editor's line for the session (Daily: its takeaway, else its summary;
 *   Weekly: its summary only — the description repeats the week's numbers);
 * - otherwise the editorial blurb, as written;
 * - with no editorial line at all, the date, category and title.
 * The meta, Open Graph, X and JSON-LD descriptions all use this one text.
 */
export function reportDescription(post, options = {}) {
  const lang = postLanguage(post);
  const date = reportDateLabel(post, lang);
  const own = reportOwnMeta(options);
  // The report's own search description, used as written.
  if (own.seoDescription) return own.seoDescription;
  // A Daily or Weekly whose upload names its takeaway opens with it — the
  // reason for the move — and the numbers follow. Older uploads keep the
  // numbers first.
  const lead = (post?.type === 'daily' || post?.type === 'weekly') ? sentence(own.takeaway) : '';

  if (post?.type === 'daily') {
    const facts = dailyFactsFor(post, options.facts);
    if (facts && date) {
      const kospi = `${formatIndexLevel(facts.kospi.close)} (${formatSignedPct(facts.kospi.pct)})`;
      const kosdaq = facts.kosdaq ? `${formatIndexLevel(facts.kosdaq.close)} (${formatSignedPct(facts.kosdaq.pct)})` : '';
      const flows = [flowPhrase('foreign', facts.foreignNet, lang, 'sentence'), flowPhrase('institution', facts.institutionNet, lang, 'sentence')]
        .filter(Boolean);
      const parts = lang === 'en'
        ? [`${date}: KOSPI closed at ${kospi}${kosdaq ? `, KOSDAQ ${kosdaq}` : ''}.`, flows.length ? `${flows.join('; ')}.` : '']
        : [`${date} 코스피 ${kospi}${kosdaq ? `, 코스닥 ${kosdaq}` : ''} 마감.`, flows.length ? `수급: ${flows.join(' · ')}.` : ''];
      if (lead) return limitText([lead, ...parts].filter(Boolean).join(' '));
      return limitText([...parts, sentence(dailyTakeaway(post, facts, lang))].filter(Boolean).join(' '));
    }
  }

  if (post?.type === 'weekly') {
    const facts = weeklyFactsFor(post, options.facts);
    const period = periodLabel(facts?.period, lang);
    if (facts && period) {
      const themes = postTagLabels(post, lang, options.tagRegistry);
      const year = isoDateParts(facts.period.end)?.year;
      const move = `${formatIndexLevel(facts.previousClose)} → ${formatIndexLevel(facts.close)}`;
      const parts = lang === 'en'
        ? [`${period}, ${year}: KOSPI ${formatSignedPct(facts.pct)} for the week (${move}).`, themes.length ? `Key variables ahead: ${themes.join(', ')}.` : '']
        : [`${year}년 ${period} 코스피 주간 ${formatSignedPct(facts.pct)} (${move}).`, themes.length ? `다음 주 변수: ${themes.join('·')}.` : ''];
      if (lead) return limitText([lead, ...parts].filter(Boolean).join(' '));
      return limitText([...parts, sentence(post?.summary)].filter(Boolean).join(' '));
    }
  }

  const blurb = globalThis.MARKET_LOCALE.editorialBlurb(post);
  if (lead) {
    const rest = normalizeText(blurb) === normalizeText(own.takeaway) ? '' : (blurb || factualDescription(post, lang));
    return limitText([lead, rest].filter(Boolean).join(' '));
  }
  return limitText(blurb || factualDescription(post, lang));
}

// One archive row, drawn as the browser draws it (assets/site.js for the
// HOME archive, assets/category-landing.js for a category archive): the
// public category name, date and reading time, title, a line, tags, read.
// The line is the caller's: the HOME archive shows only an explicit subtitle,
// a category archive the editorial blurb.
function reportRowMarkup(post, lang, { line = '', tagRegistry = null, isLatest = false } = {}) {
  const date = String(post?.reportDate || post?.date || '');
  const category = isLatest ? (lang === 'en' ? 'LATEST' : '최신 리포트') : categoryLabel(post?.type, lang);
  const text = normalizeText(line);
  const tags = Array.isArray(post?.tags) ? post.tags.map((tag) => tagLabel(tag, lang, tagRegistry)).filter(Boolean).join(' · ') : '';
  const mins = typeof post?.readingMinutes === 'number' && post.readingMinutes > 0 ? post.readingMinutes : 0;
  const readLabel = mins > 0 ? (lang === 'en' ? ` · ${mins} min read` : ` · 약 ${mins}분`) : '';
  const latestAttr = isLatest ? ' data-latest="true"' : '';
  return `<a class="report-item"${latestAttr} href="${escapeHtml(cleanReportHref(post?.href))}">`
    + `<div><span class="report-type ${escapeHtml(post?.type || '')}">${escapeHtml(category)}</span>`
    + `<span class="report-date">${escapeHtml(date)}${escapeHtml(readLabel)}</span></div>`
    + `<div><div class="report-title">${escapeHtml(post?.title || '')}</div>`
    + `${text ? `<div class="report-subtitle">${escapeHtml(text)}</div>` : ''}`
    + `${tags ? `<div class="report-tags">${escapeHtml(tags)}</div>` : ''}</div>`
    + `<span class="report-arrow"><span class="report-read-label">${lang === 'en' ? 'Read' : '읽기'}</span><span aria-hidden="true">→</span></span></a>`;
}

export function tagLabel(key, lang, tagRegistry = null) {
  if (!key || typeof key !== 'string') return '';
  const entry = tagRegistry?.[key];
  if (!entry) return '';
  return entry[lang] || entry.ko || '';
}

export function categoryFeaturedCards(posts, type, lang, tagRegistry = null) {
  const categoryMetaLabels = {
    daily: 'DAILY',
    weekly: 'WEEKLY',
    research: 'RESEARCH',
    basics: 'MARKET BASICS',
    note: 'INVESTMENT INSIGHTS'
  };
  return (Array.isArray(posts) ? posts : [])
    .filter((post) => postLanguage(post) === lang && post?.type === type && normalizeSitePath(post?.href))
    .sort((left, right) => {
      const byDate = String(right?.reportDate || right?.date || '').localeCompare(String(left?.reportDate || left?.date || ''));
      return byDate || String(right?.registeredAt || '').localeCompare(String(left?.registeredAt || ''));
    })
    .slice(0, 2)
    .map((post, index) => {
      const summary = globalThis.MARKET_LOCALE.editorialBlurb(post);
      const cover = normalizeSitePath(post?.coverImage);
      // The first card's cover is the landing's largest contentful paint on
      // every measured page. Lazy, the browser only asks for it once all seven
      // stylesheets have arrived and laid out — about 700ms after the HTML on
      // a phone, 260ms on a desktop — so that one is eager; the second card
      // stays lazy. assets/category-landing.js re-renders with the same rule.
      const visual = cover
        ? `<span class="category-featured-cover">${coverImageMarkup(post, CATEGORY_FEATURED_COVER_SIZES, { loading: index === 0 ? 'eager' : 'lazy' })}</span>`
        : '<span class="category-featured-art" aria-hidden="true"></span>';
      const mins = typeof post?.readingMinutes === 'number' && post.readingMinutes > 0 ? post.readingMinutes : 0;
      const readingSuffix = mins > 0 ? (lang === 'en' ? ` · ${mins} min read` : ` · 약 ${mins}분`) : '';
      const metaLabel = categoryMetaLabels[post.type] || post.type.toUpperCase();
      const summaryCopy = summary ? `<p class="category-featured-summary">${escapeHtml(summary)}</p>` : '';
      const tags = Array.isArray(post?.tags) ? post.tags.map((tag) => tagLabel(tag, lang, tagRegistry)).filter(Boolean).join(' · ') : '';
      const tagsMarkup = tags ? `<div class="category-featured-tags">${escapeHtml(tags)}</div>` : '';
      const readLabel = lang === 'en' ? 'Read report' : '리포트 보기';
      const date = post?.reportDate || post?.date || '';

      return `<a class="category-featured-card category-featured-card-${escapeHtml(post.type)}" href="${escapeHtml(cleanReportHref(post.href))}">`
        + `<span class="category-featured-cover-wrap">${visual}</span>`
        + `<span class="category-featured-content">`
        + `<span class="category-featured-meta"><b>${escapeHtml(metaLabel)}${escapeHtml(readingSuffix)}</b><time datetime="${escapeHtml(date)}">${escapeHtml(date)}</time></span>`
        + `<strong class="category-featured-title">${escapeHtml(post.title || '')}</strong>`
        + summaryCopy
        + tagsMarkup
        + `<span class="category-featured-action"><span class="category-featured-read">${escapeHtml(readLabel)} <i aria-hidden="true">→</i></span></span>`
        + `</span></a>`;
    }).join('');
}

export function categoryArchiveLinks(posts, type, lang, tagRegistry = null) {
  return (Array.isArray(posts) ? posts : [])
    .filter((post) => postLanguage(post) === lang && post?.type === type && normalizeSitePath(post?.href))
    .sort((left, right) => {
      const byDate = String(right?.reportDate || right?.date || '').localeCompare(String(left?.reportDate || left?.date || ''));
      return byDate || String(right?.registeredAt || '').localeCompare(String(left?.registeredAt || ''));
    })
    .slice(2)
    .map((post) => reportRowMarkup(post, lang, { line: globalThis.MARKET_LOCALE.editorialBlurb(post), tagRegistry }))
    .join('');
}

export function categoryReportLinks(posts, type, lang, tagRegistry = null) {
  return (Array.isArray(posts) ? posts : [])
    .filter((post) => postLanguage(post) === lang && post?.type === type && normalizeSitePath(post?.href))
    .sort((left, right) => {
      const byDate = String(right?.reportDate || right?.date || '').localeCompare(String(left?.reportDate || left?.date || ''));
      return byDate || String(right?.registeredAt || '').localeCompare(String(left?.registeredAt || ''));
    })
    .map((post, idx) => reportRowMarkup(post, lang, { line: globalThis.MARKET_LOCALE.editorialBlurb(post), tagRegistry, isLatest: idx === 0 }))
    .join('');
}

// The HOME archive is a compact index: a row carries an explicit subtitle
// when the post has one and never a summary or description in its place, and
// past the first page the same "more" button the browser draws, so the first
// HTML and the page after assets/site.js runs show the same list.
export function homepageReportLinks(posts, lang, limit = 20, tagRegistry = null) {
  const localized = (Array.isArray(posts) ? posts : [])
    .filter((post) => postLanguage(post) === lang && normalizeSitePath(post?.href))
    .sort((left, right) => {
      const byDate = String(right?.reportDate || right?.date || '').localeCompare(String(left?.reportDate || left?.date || ''));
      return byDate || String(right?.registeredAt || '').localeCompare(String(left?.registeredAt || ''));
    });
  const remaining = localized.length - limit;
  const more = globalThis.MARKET_LOCALE.copy[lang === 'en' ? 'en' : 'ko'].archiveMore;
  return localized
    .slice(0, limit)
    .map((post) => reportRowMarkup(post, lang, { line: post?.subtitle, tagRegistry }))
    .join('')
    + (remaining > 0 ? `<button type="button" class="archive-more" id="archive-more">${escapeHtml(more)} <span>${remaining}</span></button>` : '');
}

export function homepageLatestLinks(posts, lang, tagRegistry = null) {
  const localized = (Array.isArray(posts) ? posts : [])
    .filter((post) => postLanguage(post) === lang && normalizeSitePath(post?.href))
    .sort((left, right) => String(right?.reportDate || right?.date || '').localeCompare(String(left?.reportDate || left?.date || '')));
  return ['daily', 'weekly', 'note', 'research'].map((type) => localized.find((post) => post?.type === type)).filter(Boolean)
    .map((post) => {
      // Card copy is the editorial blurb only: never the SEO description's
      // dated fallback, which would repeat the card's own title and date.
      const summary = globalThis.MARKET_LOCALE.editorialBlurb(post);
      const cover = normalizeSitePath(post?.coverImage);
      const visual = cover
        ? `<span class="latest-card-cover">${coverImageMarkup(post, LATEST_CARD_COVER_SIZES)}</span>`
        : '<span class="latest-card-art" aria-hidden="true"></span>';
      const mins = typeof post?.readingMinutes === 'number' && post.readingMinutes > 0 ? post.readingMinutes : 0;
      const readingSuffix = mins > 0 ? (lang === 'en' ? ` · ${mins} min read` : ` · 약 ${mins}분`) : '';
      const summaryCopy = summary ? `<p class="latest-card-summary">${escapeHtml(summary)}</p>` : '';
      const tags = Array.isArray(post?.tags) ? post.tags.map((tag) => tagLabel(tag, lang, tagRegistry)).filter(Boolean).join(' · ') : '';
      const tagsMarkup = tags ? `<div class="latest-card-tags">${escapeHtml(tags)}</div>` : '';
      const readLabel = lang === 'en' ? 'Read report' : '리포트 보기';
      const date = post?.reportDate || post?.date || '';
      return `<a class="latest-card latest-card-${escapeHtml(post.type)}" href="${escapeHtml(cleanReportHref(post.href))}">`
        + `<span class="latest-card-meta"><b>${escapeHtml(post.type === 'note' ? 'INVESTMENT INSIGHTS' : post.type.toUpperCase())}${escapeHtml(readingSuffix)}</b><time datetime="${escapeHtml(date)}">${escapeHtml(date)}</time></span>`
        + `<strong class="latest-card-title">${escapeHtml(post.title || '')}</strong>`
        + `<span class="latest-card-body">${visual}<span class="latest-card-copy">${summaryCopy}${tagsMarkup}`
        + `<span class="latest-card-read">${escapeHtml(readLabel)} <i aria-hidden="true">→</i></span></span></span></a>`;
    }).join('');
}

export const ORGANIZATION_ID = `${PRODUCTION_ORIGIN}/#organization`;
export const WEBSITE_ID = `${PRODUCTION_ORIGIN}/#website`;
export const BRAND_LOGO_URL = `${PRODUCTION_ORIGIN}/assets/brand/snowshagal-owl.webp`;

export const CATEGORY_BREADCRUMB_NAMES = Object.freeze({
  daily: { ko: '데일리', en: 'Daily' },
  weekly: { ko: '위클리', en: 'Weekly' },
  research: { ko: '리서치', en: 'Research' },
  basics: { ko: '시장 입문', en: 'Market Basics' },
  note: { ko: '투자 인사이트', en: 'Investment Insights' }
});

export function serializeJsonLd(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function structuredDataScript(data) {
  if (!data) return '';
  return `<script type="application/ld+json">${serializeJsonLd(data)}</script>`;
}

// The About pages link to every public profile in the publisher's sameAs list.
export const SOCIAL_PROFILES = Object.freeze([
  ...FOOTER_SOCIAL_PROFILES,
  'https://blog.naver.com/snow_shagal',
  'https://snowelsi.tistory.com/',
  'https://x.com/Shagal_Market'
]);

export function organizationStructuredData(lang = 'ko') {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    'name': 'Snowshagal',
    'url': `${PRODUCTION_ORIGIN}/`,
    'logo': BRAND_LOGO_URL,
    'sameAs': [...SOCIAL_PROFILES],
    'description': lang === 'en'
      ? 'A market research publication offering daily market reviews, weekly outlooks, deep-dive research, and market explainers.'
      : '한국 시장의 데일리 복기와 위클리 전망, 주요 경제·시장 이슈와 투자에 참고할 만한 인사이트를 정리하는 시장 리서치 사이트입니다.'
  };
}

export function websiteStructuredData() {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    'url': `${PRODUCTION_ORIGIN}/`,
    'name': 'Snowshagal',
    'alternateName': 'snowshagal.com',
    'publisher': { '@id': ORGANIZATION_ID }
  };
}

export function homepageStructuredData(lang = 'ko') {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationStructuredData(lang),
      websiteStructuredData()
    ]
  };
}

export function categoryBreadcrumbStructuredData(type, lang = 'ko') {
  const landingPath = categoryLandingPath(type, lang);
  const categoryName = CATEGORY_BREADCRUMB_NAMES[type]?.[lang] || type;
  const homeName = lang === 'en' ? 'Home' : '홈';
  const homeUrl = lang === 'en' ? `${PRODUCTION_ORIGIN}/en/` : `${PRODUCTION_ORIGIN}/`;
  const canonical = `${PRODUCTION_ORIGIN}${landingPath}`;

  return {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumb`,
    'itemListElement': [
      {
        '@type': 'ListItem',
        'position': 1,
        'name': homeName,
        'item': homeUrl
      },
      {
        '@type': 'ListItem',
        'position': 2,
        'name': categoryName,
        'item': canonical
      }
    ]
  };
}

export function categoryStructuredData(type, lang = 'ko') {
  return {
    '@context': 'https://schema.org',
    ...categoryBreadcrumbStructuredData(type, lang)
  };
}

export function reportArticleImage(post) {
  const card = reportCardPath(post);
  if (card) return absoluteSiteUrl(card);
  const cover = normalizeSitePath(post?.coverImage);
  if (cover) return absoluteSiteUrl(cover);
  return '';
}

// YYYY-MM-DD of the report date (reportDate before date), or '' when it is not one.
export function reportPublishedDate(post) {
  const value = String(post?.reportDate || post?.date || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
}

// An instant as Korean time, "2026-11-18T16:42:05+09:00", or '' when invalid.
export function kstIsoTime(value) {
  const ms = Date.parse(String(value || ''));
  if (!Number.isFinite(ms)) return '';
  return `${new Date(ms + 9 * 3600e3).toISOString().slice(0, 19)}+09:00`;
}

// How many days after its report date an upload still counts as the report's
// publication. Most go up the same evening or the next morning; a weekend
// Weekly can wait until Monday. Later uploads (backfills, imports and
// re-publications weeks on) keep the plain report date.
const PUBLISHED_WITHIN_DAYS = 3;

/**
 * When the report went up: the upload time in Korean time when it was
 * uploaded within a few days of its report date, else the report date alone.
 * The JSON-LD datePublished and article:published_time both use it.
 */
export function reportPublishedTime(post) {
  const date = reportPublishedDate(post);
  if (!date || post?.legacyImport) return date;
  const at = kstIsoTime(post?.registeredAt);
  if (!at) return date;
  const days = Math.round((Date.parse(at.slice(0, 10)) - Date.parse(date)) / 864e5);
  return days >= 0 && days <= PUBLISHED_WITHIN_DAYS ? at : date;
}

/**
 * The last edit saved from /admin/manage/ (updatedAt) when it is later than
 * the upload, else the publication time. A report uploaded again is a new
 * upload, so its registeredAt, and with it both times, move to that upload.
 */
export function reportModifiedTime(post) {
  const published = reportPublishedTime(post);
  const updated = kstIsoTime(post?.updatedAt);
  const after = Date.parse(post?.updatedAt) > (Date.parse(post?.registeredAt) || 0);
  return updated && after && updated.slice(0, 10) >= published.slice(0, 10) ? updated : published;
}

export function reportArticleStructuredData(post, options = {}) {
  const canonical = reportSiteUrl(post.href);
  const lang = postLanguage(post);
  // headline is the editorial H1, exactly as the page shows it; only the
  // description follows the search-intent wording of the meta tag.
  const title = String(post?.title || '').replace(/\s+/g, ' ').trim();
  const description = reportDescription(post, options);
  const datePublished = reportPublishedTime(post);
  const dateModified = reportModifiedTime(post);
  const section = CATEGORY_LANDINGS[post?.type]?.[lang]?.heading || post?.typeLabel || '';
  const image = reportArticleImage(post);

  const article = {
    '@type': 'Article',
    '@id': `${canonical}#article`,
    'url': canonical,
    'mainEntityOfPage': canonical,
    'headline': title,
    'description': description,
    'datePublished': datePublished,
    ...(dateModified ? { 'dateModified': dateModified } : {}),
    'inLanguage': lang === 'en' ? 'en' : 'ko-KR',
    'publisher': { '@id': ORGANIZATION_ID },
    'author': {
      '@type': 'Organization',
      '@id': ORGANIZATION_ID,
      'name': 'Snowshagal',
      'url': `${PRODUCTION_ORIGIN}/`
    }
  };

  if (section) article.articleSection = section;
  if (image) article.image = image;

  return article;
}

export function reportBreadcrumbStructuredData(post) {
  const canonical = reportSiteUrl(post.href);
  const lang = postLanguage(post);
  const categoryType = post?.type || 'daily';
  const categoryName = CATEGORY_BREADCRUMB_NAMES[categoryType]?.[lang] || categoryType;
  const landingPath = categoryLandingPath(categoryType, lang);
  const categoryUrl = `${PRODUCTION_ORIGIN}${landingPath}`;
  const homeName = lang === 'en' ? 'Home' : '홈';
  const homeUrl = lang === 'en' ? `${PRODUCTION_ORIGIN}/en/` : `${PRODUCTION_ORIGIN}/`;
  const title = String(post?.title || '').replace(/\s+/g, ' ').trim();

  return {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumb`,
    'itemListElement': [
      {
        '@type': 'ListItem',
        'position': 1,
        'name': homeName,
        'item': homeUrl
      },
      {
        '@type': 'ListItem',
        'position': 2,
        'name': categoryName,
        'item': categoryUrl
      },
      {
        '@type': 'ListItem',
        'position': 3,
        'name': title,
        'item': canonical
      }
    ]
  };
}

export function reportStructuredData(post, options = {}) {
  const lang = postLanguage(post);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationStructuredData(lang),
      reportArticleStructuredData(post, options),
      reportBreadcrumbStructuredData(post)
    ]
  };
}

export function reportSeoTags(posts, post, options = {}) {
  const canonical = reportSiteUrl(post.href);
  const lang = postLanguage(post);
  const title = reportSeoTitle(post, options);
  const description = reportDescription(post, options);
  // og:image is always a 1200x630 landscape card, so nothing that crops to
  // 1.91:1 can behead the artwork.
  const card = reportCardPath(post);
  const ogImage = absoluteSiteUrl(card || SOCIAL_FALLBACK_IMAGE);
  // X gets the same landscape card, at the full width a large card is given.
  // The card already carries the portrait cover whole, beside the wordmark and
  // the date, so nothing is cropped by asking for the bigger frame — the
  // small summary thumbnail only made the same artwork harder to read.
  const twitterImage = ogImage;
  const twitterCard = 'summary_large_image';
  const { counterpart = findTranslationCounterpart(posts, post) } = options;
  const alternates = reportAlternates(posts, post, counterpart)
    .map((entry) => `<link rel="alternate" hreflang="${entry.lang}" href="${escapeHtml(entry.href)}">`)
    .join('');
  const descriptionTags = `<meta name="description" content="${escapeHtml(description)}"><meta property="og:description" content="${escapeHtml(description)}"><meta name="twitter:description" content="${escapeHtml(description)}">`;
  const localeAlternate = counterpart
    ? `<meta property="og:locale:alternate" content="${postLanguage(counterpart) === 'en' ? 'en_US' : 'ko_KR'}">`
    : '';
  const jsonLd = structuredDataScript(reportStructuredData(post, options));
  // The same times as the JSON-LD datePublished/dateModified. Without them
  // Daum dates a page from the first date-like text in the body (a cited
  // 2006 Fed decision, a source's 2026.08.26), so its results showed years-old dates.
  const published = reportPublishedTime(post);
  const modified = reportModifiedTime(post);
  const publishedTimeTag = (published ? `<meta property="article:published_time" content="${published}">` : '')
    + (modified ? `<meta property="article:modified_time" content="${modified}">` : '');

  return `<title>${escapeHtml(title)}</title><link rel="canonical" href="${escapeHtml(canonical)}">${alternates}${descriptionTags}`
    + `<meta property="og:type" content="article">`
    + publishedTimeTag
    + `<meta property="og:site_name" content="Snowshagal">`
    + `<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'ko_KR'}">${localeAlternate}`
    + `<meta property="og:title" content="${escapeHtml(post.title)}">`
    + `<meta property="og:url" content="${escapeHtml(canonical)}">`
    + `<meta property="og:image" content="${escapeHtml(ogImage)}">`
    + `<meta property="og:image:width" content="1200">`
    + `<meta property="og:image:height" content="630">`
    + `<meta name="twitter:card" content="${twitterCard}">`
    + `<meta name="twitter:title" content="${escapeHtml(post.title)}">`
    + `<meta name="twitter:image" content="${escapeHtml(twitterImage)}">`
    + jsonLd;
}

// `marketSessions`: [{ market_date, published_at }] for every final Market
// Close, newest first. Each becomes a KO and an EN session page
// (/market/YYYY-MM-DD/), and the archive is listed once there is one.
export function sitemapXml(posts, { marketSessions = [], rateCodes = [], indicatorLastmods = {} } = {}) {
  const validPosts = posts.filter((post) => (
    post && typeof post.href === 'string' && /^reports\/.+\.html?$/i.test(normalizeSitePath(post.href))
  ));
  const homeAlternates = [
    { lang: 'ko', href: `${PRODUCTION_ORIGIN}/` },
    { lang: 'en', href: `${PRODUCTION_ORIGIN}/en/` },
    { lang: 'x-default', href: `${PRODUCTION_ORIGIN}/` }
  ];
  const aboutAlternates = [
    { lang: 'ko', href: `${PRODUCTION_ORIGIN}/about/` },
    { lang: 'en', href: `${PRODUCTION_ORIGIN}/en/about/` },
    { lang: 'x-default', href: `${PRODUCTION_ORIGIN}/about/` }
  ];
  const marketAlternates = [
    { lang: 'ko', href: `${PRODUCTION_ORIGIN}/market/` },
    { lang: 'en', href: `${PRODUCTION_ORIGIN}/en/market/` },
    { lang: 'x-default', href: `${PRODUCTION_ORIGIN}/market/` }
  ];
  const disclosuresAlternates = [
    { lang: 'ko', href: `${PRODUCTION_ORIGIN}/disclosures/` },
    { lang: 'en', href: `${PRODUCTION_ORIGIN}/en/disclosures/` },
    { lang: 'x-default', href: `${PRODUCTION_ORIGIN}/disclosures/` }
  ];
  const calendarAlternates = [
    { lang: 'ko', href: `${PRODUCTION_ORIGIN}/calendar/` },
    { lang: 'en', href: `${PRODUCTION_ORIGIN}/en/calendar/` },
    { lang: 'x-default', href: `${PRODUCTION_ORIGIN}/calendar/` }
  ];
  const glossaryAlternates = [
    { lang: 'ko', href: `${PRODUCTION_ORIGIN}/basics/glossary/` },
    { lang: 'en', href: `${PRODUCTION_ORIGIN}/en/basics/glossary/` },
    { lang: 'x-default', href: `${PRODUCTION_ORIGIN}/basics/glossary/` }
  ];
  const toolGroups = ['', 'krw-usd-return/', 'asian-currency-comparison/'].map(tool => [
    { lang: 'ko', href: `${PRODUCTION_ORIGIN}/tools/${tool}` },
    { lang: 'en', href: `${PRODUCTION_ORIGIN}/en/tools/${tool}` },
    { lang: 'x-default', href: `${PRODUCTION_ORIGIN}/tools/${tool}` }
  ]);
  const urlEntry = (loc, lastmod, alternates = [], preserveTimestamp = false) => {
    const alternateTags = alternates.map((entry) => (
      `<xhtml:link rel="alternate" hreflang="${entry.lang}" href="${escapeHtml(entry.href)}"/>`
    )).join('');
    const modified = /^\d{4}-\d{2}-\d{2}/.test(String(lastmod || ''))
      ? `<lastmod>${escapeHtml(preserveTimestamp ? String(lastmod) : String(lastmod).slice(0, 10))}</lastmod>`
      : '';
    return `<url><loc>${escapeHtml(loc)}</loc>${modified}${alternateTags}</url>`;
  };
  const categoryEntries = Object.keys(CATEGORY_SLUGS).flatMap((type) => {
    const alternates = categoryAlternates(validPosts, type);
    return ['ko', 'en']
      .filter((lang) => categoryHasPosts(validPosts, type, lang))
      .map((lang) => urlEntry(
        `${PRODUCTION_ORIGIN}${categoryLandingPath(type, lang)}`,
        '',
        alternates
      ));
  });
  const entries = [
    urlEntry(`${PRODUCTION_ORIGIN}/`, '', homeAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/en/`, '', homeAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/about/`, '', aboutAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/en/about/`, '', aboutAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/market/`, '', marketAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/en/market/`, '', marketAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/disclosures/`, '', disclosuresAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/en/disclosures/`, '', disclosuresAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/calendar/`, '', calendarAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/en/calendar/`, '', calendarAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/basics/glossary/`, '', glossaryAlternates),
    urlEntry(`${PRODUCTION_ORIGIN}/en/basics/glossary/`, '', glossaryAlternates),
    ...toolGroups.flatMap(group => group.slice(0, 2).map(({ href }) => urlEntry(href, '', group))),
    ...categoryEntries,
    ...marketSessionEntries(marketSessions, urlEntry, rateCodes, indicatorLastmods),
    ...validPosts.map((post) => urlEntry(
      reportSiteUrl(post.href),
      post.updatedAt || post.registeredAt || post.reportDate || post.date,
      reportAlternates(validPosts, post)
    ))
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${entries.join('')}</urlset>\n`;
}

function marketSessionEntries(sessions, urlEntry, rateCodes, indicatorLastmods) {
  const dates = (Array.isArray(sessions) ? sessions : [])
    .filter((session) => /^\d{4}-\d{2}-\d{2}$/.test(String(session?.market_date || '')));
  if (!dates.length) return [];
  const pair = (path) => [
    { lang: 'ko', href: `${PRODUCTION_ORIGIN}${path}` },
    { lang: 'en', href: `${PRODUCTION_ORIGIN}/en${path}` },
    { lang: 'x-default', href: `${PRODUCTION_ORIGIN}${path}` }
  ];
  const entries = [];
  const archive = pair('/market/archive/');
  const sectors = pair('/market/sectors/');
  const flows = pair('/market/investor-flows/');
  entries.push(urlEntry(archive[0].href, dates[0].published_at, archive), urlEntry(archive[1].href, dates[0].published_at, archive));
  entries.push(urlEntry(sectors[0].href, dates[0].published_at, sectors), urlEntry(sectors[1].href, dates[0].published_at, sectors));
  entries.push(urlEntry(flows[0].href, dates[0].published_at, flows), urlEntry(flows[1].href, dates[0].published_at, flows));
  // An optional indicator is listed once a record has its value, a domestic
  // rate once a day of it is stored (availableIndicatorCodes).
  for (const indicator of listedIndicators(availableIndicatorCodes(sessions, rateCodes))) {
    const history = pair(`/market/${indicator.slug}/`);
    const lastmod = indicatorLastmods[indicator.code];
    entries.push(urlEntry(history[0].href, lastmod, history, true), urlEntry(history[1].href, lastmod, history, true));
  }
  for (const session of dates) {
    const alternates = pair(`/market/${session.market_date}/`);
    const lastmod = session.published_at || session.market_date;
    entries.push(urlEntry(alternates[0].href, lastmod, alternates), urlEntry(alternates[1].href, lastmod, alternates));
  }
  return entries;
}

// Pages binds ASSETS to the deployed revision. Keep only completed reads;
// a pending fetch belongs to the request that initiated it.
const publishedPosts = new WeakMap();
const publishedTags = new WeakMap();

export async function loadPosts(request, env, { memoizeAssets = false } = {}) {
  const assets = env?.ASSETS;
  if (memoizeAssets && assets && publishedPosts.has(assets)) return publishedPosts.get(assets);
  const url = new URL('/data/posts.json', request.url);
  const response = assets?.fetch
    ? await assets.fetch(new Request(url, { headers: { accept: 'application/json' } }))
    : await fetch(url);
  if (!response.ok) throw new Error(`POSTS_FETCH_${response.status}`);
  const posts = await response.json();
  if (!Array.isArray(posts)) throw new Error('POSTS_INVALID');
  if (memoizeAssets && assets?.fetch) {
    deployedPostLists.add(posts);
    publishedPosts.set(assets, posts);
  }
  return posts;
}

export async function loadTags(request, env) {
  const assets = env?.ASSETS;
  if (assets && publishedTags.has(assets)) return publishedTags.get(assets);
  const url = new URL('/data/tags.json', request.url);
  const response = assets?.fetch
    ? await assets.fetch(new Request(url, { headers: { accept: 'application/json' } }))
    : await fetch(url);
  if (!response.ok) return null;
  const tags = await response.json().catch(() => null);
  if (!tags || typeof tags !== 'object' || Array.isArray(tags)) return null;
  if (assets?.fetch) publishedTags.set(assets, tags);
  return tags;
}

export function serializeTagRegistryBootstrap(tags) {
  if (!tags || typeof tags !== 'object' || Array.isArray(tags)) return '';
  const safeJson = JSON.stringify(tags)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `<script id="report-tag-registry">window.TAG_REGISTRY = ${safeJson};</script>`;
}

export { siteFooter, footerCss } from './_footer.js';
