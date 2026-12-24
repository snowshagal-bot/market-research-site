// One line says what the site is, wherever the site introduces itself.
export const brandCopy = {
  ko: { tagline: '종목 추천 대신, 시장을 읽는 법', mobileTagline: '종목 추천 대신, 시장을 읽는 법' },
  en: { tagline: 'MARKET DATA · ECONOMIC ANALYSIS', mobileTagline: 'KOREAN MARKET DATA · ECONOMIC ANALYSIS' }
};

// Three menus. Everything else sits one tap inside one of them, as tabs.
const menus = {
  home: { path: '/', ko: '홈', en: 'Home', icon: '<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-6h6v6"/>' },
  market: { path: '/market/', ko: '마켓', en: 'Market', icon: '<path d="M3 3v18h18M6 16l5-5 4 2 6-7m-5 0h5v5"/>' },
  analysis: { path: '/analysis/', ko: '분석', en: 'Analysis', icon: '<circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 5 5M7 11l2-2 2 1 2-3"/>' },
  basics: { path: '/basics/', ko: '입문', en: 'Basics', icon: '<path d="M12 20a9 9 0 0 0-9-3V5a9 9 0 0 1 9 3 9 9 0 0 1 9-3v12a9 9 0 0 0-9 3zm0 0V8"/>' }
};
const sections = [
  ['market', /^\/(?:market|daily|weekly|disclosures|calendar)\//],
  ['analysis', /^\/(?:analysis|notes|research)\//],
  ['basics', /^\/basics\//],
  ['home', /^\/$/]
];
const icon = path => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';

// The pages that share a menu entry, as tabs under the header. The market tabs
// are in assets/market-ui.js, because the server draws them on its own pages.
const tabGroups = {
  analysis: {
    label: { ko: '분석', en: 'Analysis' },
    tabs: [['analysis', '/analysis/', '전체', 'All'], ['note', '/notes/', '투자 인사이트', 'Investment Insights'], ['research', '/research/', '리서치', 'Research']]
  },
  basics: {
    label: { ko: '시장 입문', en: 'Market Basics' },
    tabs: [['basics', '/basics/', '글', 'Articles'], ['guides', '/basics/#data-guides', '데이터 길라잡이', 'Data Guides'], ['glossary', '/basics/glossary/', '용어 사전', 'Glossary']]
  }
};

export function sectionTabs(group, lang, current) {
  const base = lang === 'en' ? '/en' : '';
  return '<nav class="section-tabs" aria-label="'+tabGroups[group].label[lang]+'"><div class="section-tabs-inner">'
    + tabGroups[group].tabs.map(([key, path, ko, en]) => '<a href="'+base+path+'"'+(key === current ? ' aria-current="page"' : '')+'>'+(lang === 'en' ? en : ko)+'</a>').join('')
    + '</div></nav>';
}

export function editorialHeader(lang, pathname) {
  const en = lang === 'en';
  const base = en ? '/en' : '';
  const home = base + '/';
  const brand = brandCopy[lang];
  const local = pathname.slice(base.length) || '/';
  const section = sections.find(([, pattern]) => pattern.test(local))?.[0];
  const alternate = (en ? '' : '/en') + local;
  const nav = (keys, mobile) => keys.map(key => {
    const menu = menus[key];
    const state = key === section ? ' class="active" href="'+base+menu.path+'" aria-current="'+(local === menu.path ? 'page' : 'true')+'"' : ' href="'+base+menu.path+'"';
    return '<a data-nav-section="'+key+'"'+state+'>'+(mobile ? icon(menu.icon) : '')+'<span>'+menu[lang]+'</span></a>';
  }).join('\n      ');
  const more = [['/tools/', en ? 'Currency Tools' : '환율 도구'], ['/about/', en ? 'About' : '소개']];
  return `<header class="site-header editorial-header">
  <div class="site-wrap editorial-masthead">
    <a class="editorial-wordmark" href="${home}" aria-label="Snowshagal Market Research">
      <span class="editorial-brand-lockup"><img src="/assets/brand/snowshagal-owl.webp" alt="" width="232" height="256"><strong>Snowshagal</strong></span>
      <small><span class="editorial-tagline-desktop">${brand.tagline}</span><span class="editorial-tagline-mobile">${brand.mobileTagline}</span></small>
    </a>
    <div class="header-actions editorial-actions">
      <button class="icon-btn search-trigger" type="button" data-search-trigger aria-label="${en ? 'Search' : '검색'}">${icon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>')}<span>${en ? 'Search' : '검색'}</span></button>
      <a class="language-pill" data-language-choice="${en ? 'ko' : 'en'}" href="${alternate}" aria-label="${en ? '한국어로 보기' : 'Read in English'}">${en ? 'KO' : 'EN'}</a>
      <details class="editorial-more">
        <summary aria-label="${en ? 'More' : '더보기'}">${icon('<path d="M4 6h16M4 12h16M4 18h16"/>')}</summary>
        <div class="editorial-more-menu">
          <a class="editorial-library-link" data-library-open href="${home}#my-library" aria-haspopup="dialog">${en ? 'Saved' : '저장한 글'}</a>
          ${more.map(([path, text]) => '<a href="'+base+path+'"'+(local === path ? ' aria-current="page"' : '')+'>'+text+'</a>').join('\n          ')}
          <button class="editorial-theme" type="button" data-theme-toggle>${en ? 'Dark or light mode' : '어두운·밝은 화면 바꾸기'}</button>
        </div>
      </details>
    </div>
  </div>
  <nav class="main-nav" aria-label="${en ? 'Main menu' : '주 메뉴'}"><div class="site-wrap editorial-nav-inner">
      ${nav(['market', 'analysis', 'basics'], false)}
  </div></nav>
  <nav class="mobile-quick-nav" aria-label="${en ? 'Mobile navigation' : '모바일 주 메뉴'}">
      ${nav(['home', 'market', 'analysis', 'basics'], true)}
  </nav>
</header>`;
}
