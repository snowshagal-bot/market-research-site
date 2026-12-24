import { categoryLandingPath } from '../functions/_seo.js';

// One line says what the site is, wherever the site introduces itself.
export const brandCopy = {
  ko: { tagline: '종목 추천 대신, 시장을 읽는 법', mobileTagline: '종목 추천 대신, 시장을 읽는 법' },
  en: { tagline: 'MARKET DATA · ECONOMIC ANALYSIS', mobileTagline: 'KOREAN MARKET DATA · ECONOMIC ANALYSIS' }
};

const order = ['all', 'note', 'research', 'basics', 'daily', 'weekly', 'market'];
const mobileOrder = ['all', 'note', 'research', 'basics', 'daily', 'market'];
const labels = {
  en: ['Home', 'Investment Insights', 'Research', 'Market Basics', 'Daily', 'Weekly', 'Market'],
  ko: ['홈', '투자 인사이트', '리서치', '시장 입문', '데일리', '위클리', '마켓']
};
const short = { en: { note: 'Insights', basics: 'Basics' }, ko: { note: '인사이트', basics: '입문' } };
const icons = {
  all:'<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-6h6v6"/>',
  note:'<path d="M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h4"/>',
  research:'<circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 5 5M7 11l2-2 2 1 2-3"/>',
  basics:'<path d="M12 20a9 9 0 0 0-9-3V5a9 9 0 0 1 9 3 9 9 0 0 1 9-3v12a9 9 0 0 0-9 3zm0 0V8"/>',
  daily:'<path d="M4 5h13v14H6a2 2 0 0 1-2-2Z"/><path d="M17 9h3v8a2 2 0 0 1-2 2M8 9h5m-5 4h5m-5 3h3"/>',
  market:'<path d="M3 3v18h18M6 16l5-5 4 2 6-7m-5 0h5v5"/>'
};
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

export function editorialHeader(lang, pathname, current) {
  const en = lang === 'en';
  const base = en ? '/en' : '';
  const home = base + '/';
  const brand = brandCopy[lang];
  const active = current || (pathname === home ? 'all' : pathname.startsWith(base+'/market/') ? 'market' : '');
  const alternate = (en ? '' : '/en') + (pathname.slice(base.length) || '/');
  const destination = key => key === 'all' ? home : key === 'market' ? base+'/market/' : categoryLandingPath(key, lang);
  const nav = (keys, mobile) => keys.map(key => {
    const state = key === active ? ' class="active"' : '';
    const selected = key === active ? ' aria-current="page"' : '';
    const name = labels[lang][order.indexOf(key)];
    const label = mobile ? short[lang][key] || name : name;
    const category = key === 'market' ? '' : ' data-nav-category="'+key+'"';
    return '<a'+category+state+' href="'+destination(key)+'"'+selected+'>'+ (mobile ? icon(icons[key]) : '') +'<span>'+label+'</span></a>';
  }).join('\n      ');
  const tools = [
    ['/weekly/', labels[lang][5]], ['/disclosures/', en ? 'Disclosures' : '공시'], ['/calendar/', en ? 'Calendar' : '캘린더'],
    ['/basics/glossary/', en ? 'Glossary' : '용어 사전'],
    ['/basics/#data-guides', en ? 'Data guides' : '데이터 길라잡이'], ['/market/investor-flows/', en ? 'Investor flows' : '투자자별 수급'],
    ['/market/sectors/', en ? 'Sectors and themes' : '업종·테마'], ['/about/', en ? 'About' : '소개'],
    ['/tools/', en ? 'Currency Tools' : '환율 도구']
  ];
  return `<header class="site-header editorial-header">
  <div class="editorial-utility"><div class="site-wrap editorial-utility-inner">
    <div class="header-actions editorial-actions">
      <button class="icon-btn search-trigger" type="button" data-search-trigger aria-label="${en ? 'Search' : '검색'}">${icon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>')}<span>${en ? 'Search' : '검색'}</span></button>
      <a class="language-pill" data-language-choice="${en ? 'ko' : 'en'}" href="${alternate}" aria-label="${en ? '한국어로 보기' : 'Read in English'}">${en ? 'KO' : 'EN'}</a>
      <button class="icon-btn" type="button" data-theme-toggle aria-label="${en ? 'Toggle color theme' : '라이트·다크모드 전환'}">◐</button>
      <details class="editorial-more">
        <summary aria-label="${en ? 'More options' : '더보기'}">${icon('<path d="M4 6h16M4 12h16M4 18h16"/>')}<span>${en ? 'More' : '더보기'}</span></summary>
        <div class="editorial-more-menu"><nav aria-label="${en ? 'More links' : '더보기 링크'}">
          ${tools.map(([href, text]) => {
            const state = pathname === base+href ? ' aria-current="page"' : '';
            return '<a href="'+base+href+'"'+state+'>'+text+'</a>';
          }).join('\n          ')}
        </nav><a class="editorial-library-link" data-library-open href="${home}#my-library" aria-haspopup="dialog">${en ? 'Saved' : '저장한 글'}</a></div>
      </details>
    </div>
  </div></div>
  <div class="site-wrap editorial-masthead">
    <a class="editorial-wordmark" href="${home}" aria-label="Snowshagal Market Research">
      <span class="editorial-brand-lockup"><img src="/assets/brand/snowshagal-owl.webp" alt="" width="232" height="256"><strong>Snowshagal</strong></span>
      <small><span class="editorial-tagline-desktop">${brand.tagline}</span><span class="editorial-tagline-mobile">${brand.mobileTagline}</span></small>
    </a>
  </div>
  <nav class="main-nav" aria-label="${en ? 'Main menu' : '주 메뉴'}"><div class="site-wrap editorial-nav-inner">
      ${nav(order, false)}
  </div></nav>
  <nav class="mobile-quick-nav" aria-label="${en ? 'Mobile navigation' : '모바일 주 메뉴'}">
      ${nav(mobileOrder, true)}
  </nav>
</header>`;
}
