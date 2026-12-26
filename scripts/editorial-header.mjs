import { categoryLandingPath } from '../functions/_seo.js';

export const BRAND_TAGLINE_HTML = 'KOREA MACRO &amp; MARKET RESEARCH';

// One sentence says what the site is, on every page and in both layouts.
export const brandCopy = {
  ko: { scope: '한국 증시 · 기업 · 거시경제', tagline: '종목 추천 대신, 시장을 읽는 법', mobileTagline: '종목 추천 대신, 시장을 읽는 법' },
  en: { scope: 'KOREAN STOCKS, COMPANIES AND MACRO', tagline: 'Not stock picks. How to read the market.', mobileTagline: 'Not stock picks. How to read the market.' }
};

// The menu names are the short ones the phone tabs already used; the category
// pages, footer and report titles keep the full assets/locale.js labels.
const labels = {
  ko: { all: '홈', market: '마켓', note: '인사이트', research: '리서치', basics: '입문', briefing: '데일리·위클리', daily: '데일리', weekly: '위클리', basicsFull: '시장 입문', more: '더보기' },
  en: { all: 'Home', market: 'Market', note: 'Insights', research: 'Research', basics: 'Basics', briefing: 'Daily &amp; Weekly', daily: 'Daily', weekly: 'Weekly', basicsFull: 'Market Basics', more: 'More' }
};

// The tagline may fold onto two lines on a narrow phone, but only between its two halves.
const taglineParts = text => text.split(/(?<=[.,]) /).map(part => '<span>'+part+'</span>').join(' ');

// The six market data screens: one list for the Market menu, the home data
// band (assets/home-editorial.js keeps the same order) and nothing else.
export const marketMenu = [
  { key: 'summary', path: '/market/', ko: ['마켓 요약', '지수·환율·금리'], en: ['Market overview', 'Indices, FX, rates'] },
  { key: 'flows', path: '/market/investor-flows/', ko: ['투자자별 수급', '외국인·기관·개인'], en: ['Investor flows', 'Foreign, institutions, retail'] },
  { key: 'archive', path: '/market/archive/', ko: ['마감 기록', '날짜별 장 마감'], en: ['Close archive', 'Market close by date'] },
  { key: 'sectors', path: '/market/sectors/', ko: ['업종·테마', '오른 업종, 내린 업종'], en: ['Sectors &amp; themes', 'What rose, what fell'] },
  { key: 'filings', path: '/disclosures/', ko: ['공시', '주요 공시 모음'], en: ['Disclosures', 'Key company filings'] },
  { key: 'calendar', path: '/calendar/', ko: ['경제 캘린더', '지표·실적·만기 일정'], en: ['Economic calendar', 'Data, earnings, expiries'] }
];

const icons = {
  all: 'm3 10 9-7 9 7v10H3Z"/><path d="M9 20v-6h6v6',
  market: 'M3 3v18h18M7 15l4-4 3 2 5-6',
  note: 'M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h4',
  basics: 'M12 20a9 9 0 0 0-9-3V5a9 9 0 0 1 9 3 9 9 0 0 1 9-3v12a9 9 0 0 0-9 3zm0 0V8',
  more: 'M4 6h16M4 12h16M4 18h16',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM16 16l5 5',
  library: 'M7 3h10v18l-5-4-5 4z',
  summary: 'M3 3v18h18M7 15l4-4 3 2 5-6',
  flows: 'M4 8h13m-3-3 3 3-3 3M20 16H7m3-3-3 3 3 3',
  archive: 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4M9 15l2 2 4-4',
  sectors: 'M4 4h9v9H4zM15 4h5v5h-5zM15 11h5v9h-5zM4 15h9v5H4z',
  filings: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01'
};
export const headerIcon = (name, size = 18) => '<svg viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';

export function editorialHeader(lang, pathname, current) {
  const en = lang === 'en';
  const base = en ? '/en' : '';
  const home = base + '/';
  const brand = brandCopy[lang];
  const text = labels[lang];
  const marketPaths = marketMenu.map(item => base + item.path);
  const active = current || (pathname === home ? 'all'
    : pathname.startsWith(base+'/market/') || marketPaths.includes(pathname) ? 'market' : '');
  const alternate = (en ? '' : '/en') + (pathname.slice(base.length) || '/');
  const destination = key => key === 'all' ? home : key === 'market' ? base+'/market/' : categoryLandingPath(key, lang);
  const here = path => pathname === path ? ' aria-current="page"' : '';

  // One top-level link. `keys` are the sections that light it up.
  const top = (key, label, keys = [key]) => {
    const on = keys.includes(active);
    const category = key === 'market' ? '' : ' data-nav-category="'+key+'"';
    return '<a'+category+(on ? ' class="active"' : '')+' href="'+destination(key)+'"'+(on && key === active ? ' aria-current="page"' : '')+'><span>'+label+'</span></a>';
  };
  const group = (link, panel, wide) => '<div class="nav-group'+(wide ? ' nav-group-wide' : '')+'">'+link+'<div class="nav-panel"><div class="nav-panel-inner">'+panel+'</div></div></div>';
  const marketPanel = marketMenu.map(item => '<a href="'+base+item.path+'"'+here(base+item.path)+'>'+headerIcon(item.key, 20)+'<span>'+item[lang][0]+'<em>'+item[lang][1]+'</em></span></a>').join('');
  const basicsPanel = [
    [destination('basics'), text.basicsFull],
    [base+'/basics/glossary/', en ? 'Glossary' : '용어집'],
    [base+'/basics/#data-guides', en ? 'Data guides' : '데이터 길라잡이']
  ].map(([href, label]) => '<a href="'+href+'"'+here(href)+'>'+label+'</a>').join('');
  const briefingPanel = ['daily', 'weekly'].map(key => '<a data-nav-category="'+key+'" href="'+destination(key)+'"'+(key === active ? ' class="active" aria-current="page"' : '')+'>'+text[key]+'</a>').join('');

  const tab = (key, label) => {
    const on = key === active;
    const category = key === 'market' ? '' : ' data-nav-category="'+key+'"';
    return '<a'+category+(on ? ' class="active"' : '')+' href="'+destination(key)+'"'+(on ? ' aria-current="page"' : '')+'>'+headerIcon(key)+'<span>'+label+'</span></a>';
  };
  const sheetLink = ([href, label, attrs = '']) => '<a'+attrs+' href="'+href+'"'+here(href)+'>'+label+'</a>';
  const sheetGroup = (title, links) => '<div class="editorial-more-group"><p>'+title+'</p><div>'+links.map(sheetLink).join('')+'</div></div>';
  const sheet = sheetGroup(en ? 'Reports' : '글', [
      ...['research', 'daily', 'weekly'].map(key => [destination(key), text[key], ' data-nav-category="'+key+'"'+(key === active ? ' class="active"' : '')]),
      [home+'#archive-heading', en ? 'Find a report' : '전체 글 찾기']
    ])
    + sheetGroup(en ? 'Basics resources' : '입문 자료', [
      [base+'/basics/glossary/', en ? 'Glossary' : '용어집'], [base+'/basics/#data-guides', en ? 'Data guides' : '데이터 길라잡이']
    ])
    + sheetGroup(en ? 'Mine · Site' : '내 것 · 사이트', [
      [home+'#my-library', en ? 'My Library' : '나의 서가', ' class="editorial-library-link" data-library-open aria-haspopup="dialog"'],
      [base+'/tools/', en ? 'Research Tools' : '리서치 도구'], [base+'/about/', en ? 'About' : '소개'],
      [alternate, en ? '한국어' : 'English', ' data-language-choice="'+(en ? 'ko' : 'en')+'" lang="'+(en ? 'ko' : 'en')+'"']
    ]);

  return `<header class="site-header editorial-header">
  <div class="site-wrap editorial-bar">
    <a class="editorial-wordmark" href="${home}" aria-label="${en ? 'Snowshagal home' : 'Snowshagal 홈'}">
      <img src="/assets/brand/snowshagal-owl.webp" alt="" width="232" height="256">
      <span class="editorial-brand-text"><strong>Snowshagal</strong><small>${taglineParts(brand.tagline)}</small></span>
    </a>
    <nav class="main-nav" aria-label="${en ? 'Main menu' : '주 메뉴'}">
      ${group(top('market', text.market), marketPanel, true)}
      ${top('note', text.note)}
      ${top('research', text.research)}
      ${group(top('basics', text.basics), basicsPanel)}
      ${group(top('daily', text.briefing, ['daily', 'weekly']), briefingPanel)}
    </nav>
    <div class="header-actions editorial-actions">
      <button class="icon-btn search-trigger" type="button" data-search-trigger aria-label="${en ? 'Search' : '검색'}">${headerIcon('search')}</button>
      <a class="editorial-library-link" data-library-open href="${home}#my-library" aria-haspopup="dialog" aria-label="${en ? 'My Library' : '나의 서가'}">${headerIcon('library')}</a>
      <a class="language-pill" data-language-choice="${en ? 'ko' : 'en'}" href="${alternate}" aria-label="${en ? '한국어로 보기' : 'Read in English'}">${en ? 'KO' : 'EN'}</a>
      <button class="icon-btn" type="button" data-theme-toggle aria-label="${en ? 'Toggle color theme' : '라이트·다크모드 전환'}">◐</button>
    </div>
  </div>
  <nav class="mobile-quick-nav" aria-label="${en ? 'Mobile navigation' : '모바일 주 메뉴'}">
      ${tab('all', text.all)}
      ${tab('market', text.market)}
      ${tab('note', text.note)}
      ${tab('basics', text.basics)}
      <details class="editorial-more">
        <summary>${headerIcon('more')}<span>${text.more}</span></summary>
        <div class="editorial-more-menu" role="group" aria-label="${en ? 'More links' : '더보기 링크'}">${sheet}</div>
      </details>
  </nav>
</header>`;
}
