// Who writes the reports: a small box the middleware puts right after every
// report's own body, before the reading navigation, the share and comment
// sections and the shared footer. The uploaded report files stay untouched and
// this file is the only place the wording lives.
//
// /about/ says one editor writes the site under a pen name, so the box makes
// no claim of a team, experts or credentials in either language.

// Below this many reports the count says nothing, so the sentence leaves it out.
const COUNT_FROM = 20;

/**
 * The round number the box quotes: the largest ten strictly below the count,
 * so "270여 편의" and "more than 270" are both true from 271 to 280. 0 when there
 * are too few reports to quote.
 */
export function quotedReportCount(count) {
  const total = Number(count);
  if (!Number.isFinite(total) || total < COUNT_FROM) return 0;
  return Math.floor((total - 1) / 10) * 10;
}

export const AUTHOR_NAMES = Object.freeze({ ko: 'Snowshagal 리서치', en: 'Snowshagal Research' });

const COPY = {
  ko: {
    label: '작성',
    bio: count => 'Snowshagal 리서치는 한국 증시를 거래일마다 기록하고 시장이 움직이는 이유를 분석합니다. '
      + '산업과 정책, 돈의 흐름을 연결해 뉴스 한 줄 뒤에 있는 구조를 읽습니다. '
      + `${count ? `지금까지 ${count}여 편의 리포트를 발행했으며, ` : ''}공시와 공식 통계를 바탕으로 분석합니다.`,
    aboutHref: '/about/',
    about: '소개와 자료 기준',
    report: '오류 제보'
  },
  en: {
    label: 'Written by',
    bio: count => 'Snowshagal Research tracks the Korean stock market every trading day and analyzes why it moves. '
      + 'It connects industries, policy and the flow of money to explain the structure behind a one-line headline. '
      + (count ? `It has published more than ${count} reports in English so far, with analysis based on company filings and official statistics.`
        : 'Its analysis is based on company filings and official statistics.'),
    aboutHref: '/en/about/',
    about: 'About and data sources',
    report: 'Report an error'
  }
};

/** `count` is the number of reports published in this language. */
export function reportAuthorBox(lang = 'ko', count = 0) {
  const key = lang === 'en' ? 'en' : 'ko';
  const copy = COPY[key];
  // A div, not a section or aside: report scripts and styles select those.
  return `<div id="mrs-author-box" role="group" aria-label="${copy.label}" lang="${key}"><div class="mab-card">
<div class="mab-head"><img src="/assets/brand/snowshagal-owl.webp" alt="" width="232" height="256" loading="lazy"><div><p class="mab-label">${copy.label}</p><p class="mab-name">${AUTHOR_NAMES[key]}</p></div></div>
<p class="mab-bio">${copy.bio(quotedReportCount(count))}</p>
<p class="mab-links"><a href="${copy.aboutHref}" rel="author">${copy.about}</a><a href="${copy.aboutHref}#contact">${copy.report}</a></p>
</div></div>`;
}

const DARK = '--mab-bg:#121c28;--mab-card:#182432;--mab-line:#354452;--mab-text:#f2eee3;--mab-text-2:#d1d7dd;--mab-muted:#adb7bf;--mab-link:#d6bd91';
const LIGHT = '--mab-bg:#faf7f0;--mab-card:#fffdf8;--mab-line:#d9d2c5;--mab-text:#172b41;--mab-text-2:#333b43;--mab-muted:#59616a;--mab-link:#785b32';

// The box is in the page itself (search engines read it), so report CSS can
// reach it. `all:initial` with !important on every element keeps it out, as in
// #mrs-reading-nav. Colors and width match the Related Reading section below it.
export function authorBoxCss() {
  const declare = css => css.split(';').map(rule => `${rule}!important`).join(';');
  return `#mrs-author-box{${LIGHT}}`
    + `@media(prefers-color-scheme:dark){#mrs-author-box{${DARK}}}`
    + `#mrs-author-box[data-theme="light"]{${LIGHT}}#mrs-author-box[data-theme="dark"]{${DARK}}`
    + `#mrs-author-box,#mrs-author-box *{${declare('all:initial;box-sizing:border-box;font-family:Inter,Pretendard,"Noto Sans KR","Apple SD Gothic Neo",system-ui,-apple-system,sans-serif;word-break:keep-all;overflow-wrap:anywhere')}}`
    + `#mrs-author-box::before,#mrs-author-box::after,#mrs-author-box *::before,#mrs-author-box *::after{${declare('content:none')}}`
    + `#mrs-author-box{${declare('display:block;position:relative;clear:both;width:100%;margin:0;padding:40px 20px;background:var(--mab-bg);border-top:1px solid var(--mab-line)')}}`
    + `#mrs-author-box .mab-card{${declare('display:block;max-width:820px;margin:0 auto;padding:24px;background:var(--mab-card);border:1px solid var(--mab-line);border-radius:12px')}}`
    + `#mrs-author-box .mab-head{${declare('display:flex;align-items:center;gap:12px')}}`
    + `#mrs-author-box .mab-head>div{${declare('display:block;min-width:0')}}`
    + `#mrs-author-box img{${declare('display:block;flex:0 0 auto;width:36px;height:auto')}}`
    + `#mrs-author-box .mab-label{${declare('display:block;font-size:12px;line-height:1.5;color:var(--mab-muted)')}}`
    + `#mrs-author-box .mab-name{${declare('display:block;font-size:17px;font-weight:700;line-height:1.4;color:var(--mab-text)')}}`
    + `#mrs-author-box .mab-bio{${declare('display:block;margin:14px 0 0;font-size:15px;line-height:1.75;color:var(--mab-text-2)')}}`
    + `#mrs-author-box .mab-links{${declare('display:flex;flex-wrap:wrap;gap:4px 20px;margin:14px 0 0;padding:8px 0 0;border-top:1px solid var(--mab-line)')}}`
    + `#mrs-author-box a{${declare('display:inline-block;padding:8px 0;font-size:14px;font-weight:600;line-height:1.5;color:var(--mab-link);cursor:pointer')}}`
    + `#mrs-author-box a:hover{${declare('text-decoration:underline;text-underline-offset:3px')}}`
    + `#mrs-author-box a:focus-visible{${declare('outline:2px solid var(--mab-link);outline-offset:2px')}}`
    + `@media(max-width:680px){#mrs-author-box{${declare('padding:28px 14px')}}#mrs-author-box .mab-card{${declare('padding:20px 18px')}}}`;
}
