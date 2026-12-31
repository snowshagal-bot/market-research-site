(function(){
  const reportSearchOnly = document.currentScript?.dataset?.reportSearch === 'true';
  const localeApi = window.MARKET_LOCALE;
  const html = document.documentElement;
  const body = document.body;
  const locale = (reportSearchOnly ? document.currentScript.dataset.lang : null)
    || localeApi?.siteLanguage(document) || (html.lang === 'en' ? 'en' : 'ko');
  const messages = localeApi?.copy?.[locale] || localeApi?.copy?.ko;
  let savedLanguage = '';
  try { savedLanguage = localStorage.getItem('site-language') || ''; } catch (_) {}
  const preferredHomepage = localeApi?.preferredHomepageRedirect(locale, location.pathname, location.search, savedLanguage) || '';
  if(!reportSearchOnly && preferredHomepage){
    location.replace(preferredHomepage);
    return;
  }
  const categories = messages.categories;
  // Card and preview copy: summary, else description, else nothing — the one
  // rule in assets/locale.js, which the server renders with too.
  const editorialBlurb = post => localeApi?.editorialBlurb?.(post) || '';
  const coreTypes = ['daily', 'weekly', 'research', 'note', 'basics'];
  const validTypes = ['all', ...coreTypes];
  const allPosts = (window.RESEARCH_POSTS || []).slice();
  const localizedPosts = localeApi?.localePosts(allPosts, locale) || allPosts.filter(post => (post.lang === 'en' ? 'en' : 'ko') === locale);
  const posts = localeApi?.sortPosts(localizedPosts) || localizedPosts.sort((a,b)=>{
    const da=String(a.reportDate||a.date||'');
    const db=String(b.reportDate||b.date||'');
    if(da!==db) return db.localeCompare(da);
    return String(b.registeredAt||'').localeCompare(String(a.registeredAt||''));
  });

  const themeBtn = document.querySelector('[data-theme-toggle]');
  const languageLinks = Array.from(document.querySelectorAll('[data-language-choice]'));
  const navLinks = Array.from(document.querySelectorAll('[data-nav-category]'));
  const listedTypes = [...coreTypes];
  const postPublicationDate = post => String(post.registeredDate || post.registeredAt || '').slice(0, 10);

  function esc(value){
    return String(value ?? '').replace(/[&<>"']/g,character=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[character]));
  }
  function reportDate(post){ return post.reportDate || post.date || ''; }
  function rootPath(path){ return `/${String(path || '').replace(/^\/+/, '')}`; }

  function cleanReportUrl(href){
    const str = String(href || '').trim();
    const match = str.match(/^([^?#]*)([?#].*)?$/);
    const pathPart = (match && match[1]) || '';
    const suffix = (match && match[2]) || '';
    const p = rootPath(pathPart);
    return /^\/reports\//i.test(p) ? `${p.replace(/\.html?$/i, '')}${suffix}` : `${p}${suffix}`;
  }
  function categoryInfo(type){ return categories[type] || { label: type || (locale === 'en' ? 'Report' : '리포트'), english: 'REPORT', description: '' }; }

  const TAG_REGISTRY = (window.TAG_REGISTRY && typeof window.TAG_REGISTRY === 'object')
    ? window.TAG_REGISTRY
    : {};

  function tagLabel(tagKey, loc) {
    const l = loc || locale;
    const entry = TAG_REGISTRY[tagKey];
    return entry ? (entry[l] || entry.ko || '') : '';
  }

  // Tag ids renamed after publishing (old id → current id). The archive's tag
  // address is `?tag=<id>`, so an old address opens the tag under its current
  // id. A tag that exists under the old id again takes that address back.
  const RENAMED_TAG_IDS = { allocation: 'dividends', 'bonus-issue-of-shares': 'bonus-issues', 'margin-call': 'forced-sale' };
  function currentTagId(id) {
    if (!id || TAG_REGISTRY[id] || !Object.hasOwn(RENAMED_TAG_IDS, id)) return id;
    const renamed = RENAMED_TAG_IDS[id];
    return TAG_REGISTRY[renamed] ? renamed : id;
  }

  function formatTags(tags, loc) {
    if (!Array.isArray(tags) || !tags.length) return '';
    return tags.map(t => tagLabel(t, loc)).filter(Boolean).join(' · ');
  }

  function formatReadingTime(mins, loc) {
    if (typeof mins !== 'number' || mins <= 0) return '';
    const l = loc || locale;
    if (l === 'en') {
      return `${mins} min read`;
    }
    return `약 ${mins}분`;
  }

  // Theme Management
  function systemTheme(){ return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
  function savedTheme(){
    try { return localStorage.getItem('site-theme') || 'system'; }
    catch (_) { return 'system'; }
  }
  function applyTheme(value){
    const actual = value === 'system' ? systemTheme() : value;
    html.dataset.theme = actual;
    html.dataset.themePreference = value;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const homeTheme = body.classList.contains('home-page');
    if(themeMeta) themeMeta.setAttribute('content', actual === 'dark' ? (homeTheme ? '#101722' : '#161816') : (homeTheme ? '#f7f4ec' : '#f5f0e6'));
    if(themeBtn){
      themeBtn.setAttribute('aria-label', actual === 'dark' ? messages.themeLight : messages.themeDark);
      themeBtn.textContent = actual === 'dark' ? '☀' : '◐';
    }
  }
  if (!reportSearchOnly) {
    applyTheme(savedTheme());
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{
    if(savedTheme() === 'system') applyTheme('system');
  });
  themeBtn?.addEventListener('click',()=>{
    const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('site-theme',next); } catch (_) {}
    applyTheme(next);
  });

  function scrollActiveMobileNavIntoView(){
    const quickNav = document.querySelector('.mobile-quick-nav');
    if (!quickNav) return;
    const activeItem = quickNav.querySelector('a.active, a[aria-current="page"]');
    if (activeItem) {
      const navRect = quickNav.getBoundingClientRect();
      const itemRect = activeItem.getBoundingClientRect();
      if (itemRect.left < navRect.left || itemRect.right > navRect.right) {
        quickNav.scrollLeft = Math.max(0, (activeItem.offsetLeft + activeItem.offsetWidth / 2) - (quickNav.clientWidth / 2));
      }
    }
  }

  languageLinks.forEach(link=>{
    const target = link.dataset.languageChoice;
    if(!localeApi?.validLanguages.includes(target)) return;
    link.href = localeApi.pageLanguagePath(location.pathname, target, location.search);
    link.addEventListener('click',()=>{
      try { localStorage.setItem('site-language', target); } catch (_) {}
    });
  });

    scrollActiveMobileNavIntoView();
  }

  /* ==========================================================================
     Global Search Dialog & Engine
     ========================================================================== */
  const SEARCH_UI_CSS = `
.search-edition {
  --search-paper: #faf7f0;
  --search-surface: #fffdf8;
  --search-tint: #f0ebe1;
  --search-ink: #172b41;
  --search-body: #333b43;
  --search-muted: #59616a;
  --search-accent: #785b32;
  --search-rule: #d9d2c5;
  position: fixed;
  inset: var(--search-visible-top, 0px) 0 auto;
  width: 100%;
  max-width: 100%;
  height: var(--search-visible-height, 100dvh);
  max-height: var(--search-visible-height, 100dvh);
  margin: 0;
  padding: min(8vh, 76px) 16px 16px;
  border: 0;
  background: transparent;
  display: none;
  justify-content: center;
  align-items: flex-start;
  box-sizing: border-box;
  z-index: 2147483647;
  color: var(--search-ink);
  font: 14px/1.4 system-ui, 'Noto Sans KR', sans-serif;
  letter-spacing: normal;
  color-scheme: light;
}
.search-edition[data-theme="dark"] {
  --search-paper: #121c28;
  --search-surface: #182431;
  --search-tint: #202e3d;
  --search-ink: #f2eee3;
  --search-body: #d1d7dd;
  --search-muted: #adb7bf;
  --search-accent: #d6bd91;
  --search-rule: #354452;
  color-scheme: dark;
}
.search-edition[open] { display: flex; }
.search-edition::backdrop { background: transparent; }
.search-edition *, .search-edition *::before { box-sizing: border-box; }
.search-edition [hidden] { display: none !important; }
.search-edition .search-dialog-backdrop { position: fixed; inset: 0; background: rgb(16 23 34 / 58%); }
.search-edition .search-dialog-content {
  position: relative;
  width: min(780px, 100%);
  max-height: 100%;
  min-width: 0;
  background: var(--search-paper);
  border: 1px solid var(--search-rule);
  border-top: 3px solid var(--search-accent);
  display: flex;
  flex-direction: column;
}
.search-edition .search-dialog-header {
  padding: 10px 16px;
  border-bottom: 1px solid var(--search-rule);
  display: flex;
  align-items: center;
  gap: 8px;
}
.search-edition .search-input-wrap {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  align-items: center;
  gap: 5px;
  padding: 0 0 0 9px;
  border: 1px solid var(--search-rule);
  background: var(--search-surface);
  border-radius: 0;
}
.search-edition .search-input-icon { flex: none; color: var(--search-muted); }
.search-edition .search-dialog-input {
  flex: 1 1 0;
  width: 100%;
  min-width: 0;
  min-height: 46px;
  margin: 0;
  padding: 0 4px;
  border: 0;
  border-radius: 0;
  background: transparent;
  font: inherit;
  font-size: 16px;
  color: var(--search-ink);
}
.search-edition .search-dialog-input::placeholder { color: var(--search-muted); }
.search-edition .search-dialog-input::-webkit-search-cancel-button { display: none; }
.search-edition :is(button,select) {
  font: inherit;
  color: var(--search-ink);
  min-height: 44px;
  min-width: 44px;
  cursor: pointer;
  border: 0;
  border-radius: 0;
  background: transparent;
}
.search-edition :is(.search-clear-btn,.search-dialog-close) { flex: 0 0 auto; padding: 0 8px; }
.search-edition .search-clear-btn { font-size: 22px; }
.search-edition .search-dialog-close { font-size: 12px; font-weight: 700; max-width: 83px; line-height: 1.15; }
.search-edition :is(button,a,select,input):focus-visible { outline: 2px solid var(--search-accent); outline-offset: -2px; }
.search-edition :is(button,a):hover { background: var(--search-tint); }
.search-edition-filters { display: flex; flex-wrap: wrap; padding: 0 16px; gap: 0 6px; border-bottom: 1px solid var(--search-rule); }
.search-edition-filters button { padding: 0 7px; font-size: 13px; border-bottom: 2px solid transparent; }
.search-edition-filters button[aria-pressed="true"] { color: var(--search-accent); font-weight: 750; border-color: currentColor; }
.search-edition-select { display: none; }
.search-edition-state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 16px;
  font-size: 12px;
  color: var(--search-muted);
}
.search-edition-state:has(span:empty) { display: none; }
.search-edition-state.status-empty { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); }
.search-edition-state span { padding: 6px 0; }
.search-edition-state button { color: var(--search-accent); text-decoration: underline; }
.search-edition .search-dialog-body { min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 0 16px 18px; }
.search-edition .search-results-list { margin: 0; }
.search-edition .search-result-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 44px;
  padding: 11px 3px;
  border-bottom: 1px solid var(--search-rule);
  border-radius: 0;
  text-decoration: none;
  color: var(--search-ink);
}
.search-edition .search-result-title {
  font: 600 clamp(16px, 2.4vw, 20px)/1.35 Georgia, 'Noto Serif KR', Batang, serif;
  overflow-wrap: anywhere;
}
.search-edition .search-result-summary {
  color: var(--search-body);
  font-size: 13px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.search-edition .search-result-summary:empty { display: none; }
.search-edition .search-result-meta { order: -1; display: flex; flex-wrap: wrap; gap: 4px 9px; color: var(--search-muted); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.search-edition .search-result-type { color: var(--search-accent); font-weight: 700; }
.search-edition .search-result-tags { color: var(--search-muted); font-size: 11.5px; overflow-wrap: anywhere; }
.search-edition .search-highlight { font-weight: 750; text-decoration: underline; text-underline-offset: 2px; }
.search-edition .search-quick-tags { padding-top: 15px; }
.search-edition .search-quick-title { display: block; margin: 0 0 5px; font-weight: 700; }
.search-edition .search-tag-cloud { display: flex; flex-wrap: wrap; gap: 0 10px; }
.search-edition .search-tag-chip { border-bottom: 1px solid var(--search-rule); padding: 0 5px; }
.search-edition .search-empty-state { padding: 22px 0; color: var(--search-muted); }
@media (max-width: 760px) {
  .search-edition { padding: 0; }
  .search-edition .search-dialog-content { width: 100%; height: 100%; border-inline: 0; border-bottom: 0; }
  .search-edition .search-dialog-header { padding: max(8px, env(safe-area-inset-top, 0px)) 10px 8px; gap: 4px; }
  .search-edition-filters { display: none; }
  .search-edition-select {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 8px;
    border-bottom: 1px solid var(--search-rule);
    padding: 0 10px;
    color: var(--search-muted);
    font-size: 12px;
  }
  .search-edition-select select { flex: 1; min-width: 0; padding: 0 5px; font-size: 16px; }
  .search-edition-state, .search-edition .search-dialog-body { padding-inline: 12px; }
  .search-edition .search-dialog-body { padding-bottom: max(12px, env(safe-area-inset-bottom, 0px)); flex: 1 1 auto; }
}
`;
  const en = locale === 'en';
  const searchCopy = en ? {
    search: 'Search Snowshagal', field: 'Search for a topic, title or ticker', close: 'Close search', exit: 'Close', clear: 'Clear search',
    published: 'Published', reportDate: 'Report date', filters: 'Content type', all: 'All', guides: 'Data Guides', glossary: 'Glossary', market: 'Market Data',
    tags: 'Suggested searches', loading: 'Searching…', more: 'Searching report text…', empty: 'No matching results.',
    error: 'Some results could not load.', retry: 'Try again', count: n => n+' results'
  } : {
    search: '통합 검색', field: '주제, 제목, 종목명 검색', close: '검색 닫기', exit: '닫기', clear: '검색어 지우기',
    published: '발행', reportDate: '기준일', filters: '콘텐츠 유형', all: '전체', guides: '데이터 길라잡이', glossary: '용어집', market: '시장 데이터',
    tags: '추천 검색어', loading: '검색 중…', more: '리포트 본문 검색 중…', empty: '검색 결과가 없습니다.',
    error: '일부 검색 결과를 불러오지 못했습니다.', retry: '다시 시도', count: n => '검색 결과 '+n+'개'
  };
  const glossaryHub = { id: 'glossary:hub', lang: locale, category: 'glossary', title: en ? 'Market Glossary' : '시장 용어 사전',
    url: (en ? '/en' : '')+'/basics/glossary/' };
  const searchTypes = ['all', 'note', 'research', 'basics', 'daily', 'weekly', 'guides', 'glossary', 'market'];
  const searchTypeLabel = type => searchCopy[type] || categoryInfo(type).label;
  const searchType = item => {
    const type = item.category || item.type;
    return type === 'basics' && /\/(?:en-)?basics-data-guide-/.test(cleanReportUrl(item.url || item.href)) ? 'guides' : type;
  };
  // Market search links point to the canonical public data pages, including
  // when an isolated preview has fewer market series than the public site.
  const marketEntries = [
    ['', '한국 증시 최근 마감', 'Latest Korea market close', '장 마감 지수 종가 market close'],
    ['archive/', '날짜별 마감 기록', 'Market Close Archive', '거래일 날짜 날짜별 trading day session history'],
    ['investor-flows/', '투자자별 수급', 'Investor Flows', '외국인 기관 개인 순매수 net buying'],
    ['sectors/', '업종·테마', 'Sectors & Themes', 'sector industry rankings 업종별 등락'],
    ['kospi/', '코스피', 'KOSPI', 'KOSPI 코스피 종합주가지수'],
    ['kosdaq/', '코스닥', 'KOSDAQ', 'KOSDAQ 코스닥'],
    ['usdkrw/', '원·달러 환율', 'USD/KRW Exchange Rate', 'USDKRW 원달러 환율 foreign exchange'],
    ['vkospi/', '코스피200 변동성지수', 'KOSPI 200 Volatility Index', 'VKOSPI 코스피 변동성 volatility'],
    ['deposits/', '투자자예탁금', 'Investor Deposits', '증시 대기 자금 cash deposits cash balances'],
    ['margin-loans/', '신용융자 잔고', 'Outstanding Margin Loans', '신용잔고 신용거래 margin debt credit'],
    ['forced-selling/', '반대매매 금액', 'Forced Selling', '미수 반대매매 강제청산 margin liquidation'],
    ['nasdaq/', '나스닥 종합지수', 'NASDAQ Composite', 'NASDAQ 나스닥'],
    ['sp500/', 'S&P 500', 'S&P 500', 'SP500 equity index'],
    ['sox/', '필라델피아 반도체지수', 'PHLX Semiconductor Index', 'SOX semiconductor 반도체'],
    ['vix/', '미국 변동성지수', 'Cboe Volatility Index', 'VIX volatility'],
    ['us10y/', '미국 국채 10년물', 'US 10-Year Treasury Yield', 'US10Y 미국채 금리 treasury yields'],
    ['dxy/', '달러 인덱스', 'US Dollar Index', 'DXY currency'],
    ['gold/', '금 선물', 'Gold', 'gold futures 귀금속'],
    ['bitcoin/', '비트코인', 'Bitcoin', 'BTC 암호화폐 cryptocurrency']
  ].map(([path, ko, english, subtitle]) => ({
    id: 'market:'+path, lang: locale, category:'market', title: en ? english : ko,
    subtitle, url:(en ? '/en' : '')+'/market/'+path
  }));
  const searchHost = reportSearchOnly ? document.getElementById('mrs-search-host') : null;
  const searchRoot = searchHost?.shadowRoot || document;
  if (searchHost) searchRoot.innerHTML = `
    <dialog id="search-dialog" class="search-dialog" aria-label="${searchCopy.search}">
      <div class="search-dialog-backdrop" data-search-close></div>
      <div class="search-dialog-content">
        <div class="search-dialog-header">
          <div class="search-input-wrap"><input id="global-search-input" type="search" class="search-dialog-input" autocomplete="off">
            <button id="search-clear-btn" class="search-clear-btn" type="button" hidden>×</button>
          </div>
          <button type="button" class="search-dialog-close" data-search-close>${searchCopy.close}</button>
        </div>
        <div class="search-dialog-body">
          <section class="search-quick-tags" id="search-quick-tags">
            <span class="search-quick-title">${searchCopy.tags}</span><div class="search-tag-cloud" id="search-tag-cloud"></div>
          </section>
          <div class="search-empty-state" id="search-empty-state" hidden></div>
          <div class="search-results-list" id="search-results-list"></div>
        </div>
      </div>
    </dialog>`;
  const searchTriggers = Array.from(document.querySelectorAll('[data-search-trigger]'));
  const searchDialog = searchRoot.getElementById('search-dialog');
  const globalSearchInput = searchRoot.getElementById('global-search-input');
  const searchClearBtn = searchRoot.getElementById('search-clear-btn');
  const searchResultsList = searchRoot.getElementById('search-results-list');
  window.READER_LIBRARY?.watch(searchResultsList, '.search-result-item');
  const searchEmptyState = searchRoot.getElementById('search-empty-state');
  const searchQuickTags = searchRoot.getElementById('search-quick-tags');
  const searchTagCloud = searchRoot.getElementById('search-tag-cloud');
  let lastActiveTrigger = null;
  let typeFilter = 'all';
  let searchUiMounted = false;
  let stopViewportSync = null;
  let searchStatus, searchRetry, filterSelect, filterButtons;

  function prepareSearchUI(){
    if (searchUiMounted) return;
    searchUiMounted = true;
    searchDialog.classList?.add('search-edition');
    searchDialog.setAttribute('aria-label', searchCopy.search);
    globalSearchInput?.setAttribute('aria-label', searchCopy.field);
    globalSearchInput?.setAttribute('placeholder', searchCopy.field);
    searchClearBtn?.setAttribute('aria-label', searchCopy.clear);
    const closeButton = searchDialog.querySelector('.search-dialog-close');
    if (closeButton) closeButton.textContent = searchCopy.exit;
    const header = searchDialog.querySelector('.search-dialog-header');
    if (!header?.insertAdjacentHTML) return;
    const buttonList = searchTypes.map(type => `<button type="button" data-search-type="${type}" aria-pressed="${type === 'all'}">${esc(searchTypeLabel(type))}</button>`).join('');
    const options = searchTypes.map(type => `<option value="${type}">${esc(searchTypeLabel(type))}</option>`).join('');
    header.insertAdjacentHTML('afterend', `
      <div class="search-edition-filters" role="group" aria-label="${searchCopy.filters}">${buttonList}</div>
      <label class="search-edition-select" for="search-type-select">${searchCopy.filters}<select id="search-type-select">${options}</select></label>
      <div class="search-edition-state"><span id="search-status" role="status" aria-atomic="true"></span><button type="button" id="search-retry" hidden>${searchCopy.retry}</button></div>`);
    searchDialog.insertAdjacentHTML('afterbegin', '<style>'+SEARCH_UI_CSS+'</style>');
    searchStatus = searchRoot.getElementById('search-status');
    searchRetry = searchRoot.getElementById('search-retry');
    filterSelect = searchRoot.getElementById('search-type-select');
    filterButtons = Array.from(searchDialog.querySelectorAll('[data-search-type]'));
    filterButtons.forEach(button => button.addEventListener('click', () => setSearchType(button.dataset.searchType)));
    filterSelect.addEventListener('change', () => setSearchType(filterSelect.value));
    const resultsScroller = searchResultsList?.closest?.('.search-dialog-body');
    resultsScroller?.addEventListener('scroll', () => {
      if (!snippetMoreAvailable) return;
      if (resultsScroller.scrollTop + resultsScroller.clientHeight < resultsScroller.scrollHeight - 600) return;
      snippetBudget += SEARCH_SNIPPET_BATCH;
      snippetMoreAvailable = false;
      performSearch(globalSearchInput?.value || '');
    }, { passive: true });
    searchRetry.addEventListener('click', () => {
      if (searchMetaState === 'fallback') searchMetaState = '';
      if (searchBodyState === 'failed') searchBodyState = '';
      for (const [bucket, slice] of shardSlices) if (slice === 'failed') shardSlices.delete(bucket);
      loadSearchMeta(() => {
        renderSearchTagCloud();
        runSearch(globalSearchInput?.value || '');
      });
      runSearch(globalSearchInput?.value || '');
    });
    searchEmptyState.textContent = searchCopy.empty;
  }

  function setSearchType(type){
    if (!searchTypes.includes(type)) return;
    typeFilter = type;
    if (filterSelect) filterSelect.value = type;
    filterButtons?.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.searchType === type)));
    performSearch(globalSearchInput?.value || '');
    searchResultsList?.closest('.search-dialog-body')?.scrollTo?.(0, 0);
  }

  function showSearchStatus(count, searched = false){
    if (!searchStatus) return;
    const loading = searchMetaState === 'loading' || searchBodyState === 'loading';
    const failed = searchMetaState === 'fallback' || searchBodyState === 'failed';
    const status = failed ? searchCopy.error : loading
      ? (count ? searchCopy.count(count)+' · '+searchCopy.more : searchCopy.loading)
      : count ? searchCopy.count(count) : searched ? searchCopy.empty : '';
    searchStatus.parentElement.classList.toggle('status-empty', !loading && !failed && searched && !count);
    if (searchStatus.textContent !== status) searchStatus.textContent = status;
    searchRetry.hidden = !failed;
  }


  /* Search index ------------------------------------------------------------
     Two tiers. The selected locale's metadata answers title, tag and summary
     queries immediately. Report bodies (~1.7–1.9MB per locale) are fetched only
     once someone actually types or picks a query: opening the dialog to browse
     the tags, or closing it again, costs no body download. The first non-empty
     query shows metadata results at once and starts the body download for this
     page's locale only; when it lands the search re-runs with whatever is in the
     box at that moment, so body-only matches join the list. A Korean reader
     never downloads English bodies, and the shard is fetched once per page.
  -------------------------------------------------------------------------- */
  const searchMetaSrc = part => `/data/search-index-meta-v2-${locale}${part ? '-' + part : ''}.js`;
  const SEARCH_BODY_SRC = `/data/search-index-body-${locale}.js`;
  // Chunked body index, built at deploy time by scripts/search-shards.mjs. A
  // query downloads the manifest once, then one small slice per query word, and
  // a report's body only to show its snippet. When the manifest is missing or
  // belongs to another edition the dialog uses SEARCH_BODY_SRC as before.
  const SEARCH_SHARD_MANIFEST_SRC = `/data/search-shards/manifest-${locale}.js`;
  const SEARCH_SNIPPET_BATCH = Number(window.SEARCH_SNIPPET_BATCH) || 8;
  let searchBodyMode = '';      // '' | 'probing' | 'shards' | 'legacy'
  let shardManifest = null;
  const shardIndexById = new Map();
  const shardSlices = new Map(); // bucket -> slice | 'loading' | 'failed'
  const shardBodyLoads = new Map(); // doc -> 'loading' | 'ready' | 'failed'
  const shardWordDocs = new Map();
  let snippetBudget = SEARCH_SNIPPET_BATCH;
  let snippetQuery = '';
  let snippetMoreAvailable = false;
  const searchFields = ['id', 'lang', 'category', 'title', 'subtitle', 'date', 'summary', 'tags', 'readingMinutes', 'url'];
  let searchMetaState = '';
  let searchBodyState = '';
  let metadataEntries;
  let metadataRevision;
  let metadataPending;

  function loadScriptOnce(src){
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(src));
      document.head.appendChild(script);
    });
  }

  // Without the index the dialog still searches post metadata.
  function searchMetaFallback(){
    return (window.RESEARCH_POSTS || []).map(post => ({
      ...post,
      category: post.type,
      date: post.reportDate || post.date,
      publicationDate: postPublicationDate(post),
      summary: post.summary || post.description || '',
      tags: post.tags || [],
      url: post.href ? cleanReportUrl(post.href) : ''
    }));
  }

  function loadSearchMeta(onReady){
    if (searchMetaState === 'ready' || searchMetaState === 'fallback') { onReady(); return; }
    if (searchMetaState === 'loading') return;
    searchMetaState = 'loading';
    metadataPending = (async () => {
        await loadScriptOnce(searchMetaSrc(0));
        const first = window.SEARCH_META_V2?.[locale + ':0'];
        if (!first || !Number.isInteger(first.total) || first.total < 1 || first.total > 512
          || !/^[a-f0-9]{8}-\d+$/.test(first.revision)) throw new Error('Search metadata unavailable');
        const parts = Array.from({ length: first.total }, (_, i) => i);
        await Promise.all(parts.slice(1).map(part => loadScriptOnce(searchMetaSrc(part))));
        const chunks = parts.map(part => window.SEARCH_META_V2?.[locale + ':' + part]);
        if (chunks.some((chunk, part) => !chunk || chunk.lang !== locale || chunk.part !== part
          || chunk.total !== first.total || chunk.revision !== first.revision || !Array.isArray(chunk.rows))) {
          throw new Error('Search metadata editions differ');
        }
        metadataEntries = chunks.flatMap(chunk => chunk.rows.map(row =>
          Object.fromEntries(row.flatMap((value, index) => value?.absent === true ? [] : [[searchFields[index], value]]))));
        metadataRevision = first.revision;
        searchMetaState = 'ready';
      })()
      .catch(async () => {
        if (!Array.isArray(window.RESEARCH_POSTS)) await loadScriptOnce('/data/posts.js').catch(() => {});
        searchMetaState = 'fallback';
      })
      .then(onReady);
  }

  // Same FNV-1a as scripts/search-shards.mjs searchShardBucket().
  function searchShardBucket(word){
    const key = word.length === 1 ? word : word.slice(0, 2);
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
    return (hash >>> 0) % shardManifest.buckets;
  }

  const shardKey = suffix => locale + ':' + shardManifest.revision + ':' + suffix;
  const shardSrc = (kind, suffix) => `/data/search-shards/v/${locale}/${encodeURIComponent(shardManifest.revision)}/${kind}/${suffix}.js`;

  function decodeShardDocs(text){
    let previous = 0;
    return String(text || '').split(',').filter(Boolean).map(gap => (previous += parseInt(gap, 36)));
  }

  // Ids of the reports whose lowercased body contains `word`, or null while
  // its slice is not in. Same answer as body.toLowerCase().includes(word).
  function shardDocsFor(word){
    if (shardWordDocs.has(word)) return shardWordDocs.get(word);
    const slice = shardSlices.get(searchShardBucket(word));
    if (!slice || typeof slice !== 'object') return null;
    const docs = new Set();
    if (word.length === 1) {
      if (Object.hasOwn(slice.c, word)) decodeShardDocs(slice.c[word]).forEach(doc => docs.add(doc));
    } else {
      let lo = 0;
      let hi = slice.t.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (slice.t[mid] < word) lo = mid + 1; else hi = mid;
      }
      for (let i = lo; i < slice.t.length && slice.t[i].startsWith(word); i++) {
        decodeShardDocs(slice.d[i]).forEach(doc => docs.add(doc));
      }
    }
    const ids = new Set([...docs].map(doc => shardManifest.ids[doc]));
    shardWordDocs.set(word, ids);
    return ids;
  }

  function rerunOpenSearch(){
    if (!searchDialogIsOpen()) return;
    runSearch(globalSearchInput?.value || '');
  }

  function loadShardSlices(words){
    for (const word of words) {
      const bucket = searchShardBucket(word);
      if (shardSlices.has(bucket)) continue;
      shardSlices.set(bucket, 'loading');
      loadScriptOnce(shardSrc('s', bucket))
        .then(() => {
          const slice = window.SEARCH_SHARD_DATA?.[shardKey(bucket)];
          const valid = slice && Array.isArray(slice.t) && Array.isArray(slice.d)
            && slice.t.length === slice.d.length && slice.c && typeof slice.c === 'object';
          shardSlices.set(bucket, valid ? slice : 'failed');
        })
        .catch(() => { shardSlices.set(bucket, 'failed'); })
        .then(rerunOpenSearch);
    }
  }

  function loadShardBody(doc){
    if (shardBodyLoads.has(doc)) return;
    shardBodyLoads.set(doc, 'loading');
    loadScriptOnce(shardSrc('b', doc))
      .then(() => { shardBodyLoads.set(doc, typeof window.SEARCH_SHARD_BODY?.[shardKey(doc)] === 'string' ? 'ready' : 'failed'); })
      .catch(() => { shardBodyLoads.set(doc, 'failed'); })
      .then(() => {
        if (!searchDialogIsOpen()) return;
        performSearch(globalSearchInput?.value || '');
      });
  }

  // The first query asks for the chunked index; without a usable one the
  // legacy body file is used, exactly as before.
  function probeSearchShards(){
    searchBodyMode = 'probing';
    Promise.all([loadScriptOnce(SEARCH_SHARD_MANIFEST_SRC), metadataPending])
      .then(() => {
        const manifest = window.SEARCH_SHARDS?.[locale];
        if (!manifest || manifest.v !== 1 || manifest.lang !== locale || !metadataRevision
          || manifest.revision !== metadataRevision || !Array.isArray(manifest.ids)
          || !Number.isInteger(manifest.buckets) || manifest.buckets < 1 || manifest.buckets > 65536) throw new Error('Search shards unavailable');
        shardManifest = manifest;
        manifest.ids.forEach((id, doc) => shardIndexById.set(id, doc));
        searchBodyMode = 'shards';
      })
      .catch(() => { searchBodyMode = 'legacy'; })
      .then(() => {
        searchBodyState = '';
        rerunOpenSearch();
      });
  }

  // Fetched for its own sake, not awaited: results are already on screen.
  function loadSearchBodies(onReady){
    if (searchBodyState) return;
    searchBodyState = 'loading';
    Promise.all([loadScriptOnce(SEARCH_BODY_SRC), metadataPending])
      .then(() => {
        searchBodyState = window.SEARCH_INDEX_BODY && metadataRevision
          && window.SEARCH_BODY_REVISION?.[locale] === metadataRevision ? 'ready' : 'failed';
      })
      .catch(() => { searchBodyState = 'failed'; })
      .then(onReady);
  }

  function searchDetails(){
    if (searchBodyMode === 'shards') return shardManifest;
    return searchBodyState === 'ready' ? window.SEARCH_DETAILS?.[locale] : null;
  }

  function searchEntries(){
    const entries = metadataEntries || searchMetaFallback();
    return entries.filter(entry => (entry.lang === 'en' ? 'en' : 'ko') === locale).concat(marketEntries, glossaryHub,
      searchDetails()?.glossary || []);
  }

  function publicationDate(entry){
    return searchDetails()?.published?.[entry.id] || entry.publicationDate;
  }

  function searchBodyText(entry){
    if (searchBodyMode === 'shards') {
      const doc = shardIndexById.get(entry.id);
      return (doc !== undefined && window.SEARCH_SHARD_BODY?.[shardKey(doc)]) || '';
    }
    return (searchBodyState === 'ready' && window.SEARCH_INDEX_BODY?.[entry.id]) || '';
  }

  function searchDialogIsOpen(){
    return Boolean(searchDialog && (searchDialog.open || searchDialog.hasAttribute?.('open')));
  }

  // Bodies are requested by the first non-empty query, never by opening the
  // dialog. When they arrive the search re-runs with the input's value at that
  // moment — never the query that started the download — and only while the
  // dialog is still open.
  function ensureSearchBodies(queryStr){
    const query = String(queryStr || '').trim().toLowerCase();
    if (!query) return;
    if (!searchBodyMode) probeSearchShards();
    if (searchBodyMode === 'shards') loadShardSlices(query.split(/\s+/).filter(Boolean));
    if (searchBodyMode !== 'legacy') return;
    loadSearchBodies(() => {
      if (!searchDialogIsOpen()) return;
      performSearch(globalSearchInput?.value || '');
    });
  }

  function runSearch(queryStr){
    ensureSearchBodies(queryStr);
    performSearch(queryStr);
  }

  function openSearchDialog(trigger, theme){
    if (!searchDialog || searchDialogIsOpen()) return;
    prepareSearchUI();
    searchDialog.setAttribute('data-theme', theme || html.dataset.theme || 'light');
    lastActiveTrigger = trigger || null;
    loadSearchMeta(() => {
      renderSearchTagCloud();
      runSearch(globalSearchInput?.value || '');
    });
    if (typeof searchDialog.showModal === 'function') {
      searchDialog.showModal();
    } else {
      searchDialog.setAttribute('open', '');
    }
    renderSearchTagCloud();
    globalSearchInput?.focus();
    const viewport = window.visualViewport;
    if (viewport) {
      const sync = () => {
        searchDialog.style.setProperty('--search-visible-height', viewport.height+'px');
        searchDialog.style.setProperty('--search-visible-top', viewport.offsetTop+'px');
      };
      sync();
      viewport.addEventListener('resize', sync);
      viewport.addEventListener('scroll', sync);
      stopViewportSync = () => {
        viewport.removeEventListener('resize', sync);
        viewport.removeEventListener('scroll', sync);
      };
    }
    showSearchStatus(searchResultsList?.children?.length || 0);
  }

  function closeSearchDialog(){
    if (!searchDialog) return;
    if (typeof searchDialog.close === 'function') {
      searchDialog.close();
    } else {
      searchDialog.removeAttribute('open');
    }
    stopViewportSync?.();
    stopViewportSync = null;
    if (lastActiveTrigger && typeof lastActiveTrigger.focus === 'function') {
      lastActiveTrigger.focus({ preventScroll: true });
    }
  }

  searchTriggers.forEach(btn => {
    btn.addEventListener('click', () => openSearchDialog(btn));
  });

  searchDialog?.querySelectorAll('[data-search-close]').forEach(btn => {
    btn.addEventListener('click', closeSearchDialog);
  });

  searchDialog?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeSearchDialog();
  });
  searchDialog?.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeSearchDialog();
  });

  function highlightMatches(text, queryWords){
    if (!text || !queryWords.length) return esc(text);
    const escapedWords = queryWords.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean);
    if (!escapedWords.length) return esc(text);
    const regex = new RegExp(`(${escapedWords.join('|')})`, 'gi');
    return String(text).split(regex).map((part, index) => index % 2
      ? '<span class="search-highlight">'+esc(part)+'</span>' : esc(part)).join('');
  }

  function extractBodySnippet(bodyText, queryWords, snippetLength = 140) {
    if (!bodyText || !queryWords.length) return '';
    const lowerBody = bodyText.toLowerCase();
    let firstIdx = -1;
    for (const w of queryWords) {
      const idx = lowerBody.indexOf(w.toLowerCase());
      if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) {
        firstIdx = idx;
      }
    }
    if (firstIdx === -1) {
      return bodyText.slice(0, snippetLength) + (bodyText.length > snippetLength ? '…' : '');
    }
    const start = Math.max(0, firstIdx - 50);
    const end = Math.min(bodyText.length, firstIdx + snippetLength - 50);
    let snippet = bodyText.slice(start, end).trim();
    if (start > 0) snippet = '…' + snippet;
    if (end < bodyText.length) snippet = snippet + '…';
    return snippet;
  }

  function renderSearchTagCloud(){
    if (!searchTagCloud) return;
    const targetPosts = searchEntries();
    const tagCountMap = {};
    targetPosts.forEach(p => {
      if (Array.isArray(p.tags)) {
        p.tags.forEach(tag => {
          if (tag) tagCountMap[tag] = (tagCountMap[tag] || 0) + 1;
        });
      }
    });
    let tags = Object.keys(tagCountMap).sort((a,b) => tagCountMap[b] - tagCountMap[a]);
    if (!tags.length) {
      // Suggested searches curated list
      tags = locale === 'en' ? ['KOSPI', 'FX', 'Rates', 'Semiconductor', 'Fed'] : ['KOSPI', '환율', '금리', '반도체', '수급', '연준'];
    }
    searchTagCloud.innerHTML = tags.slice(0, 8).map(tag => {
      return `<button type="button" class="search-tag-chip" data-search-tag="${esc(tag)}">${esc(tag)}</button>`;
    }).join('');

    searchTagCloud.querySelectorAll('[data-search-tag]').forEach(chip => {
      chip.addEventListener('click', () => {
        const tag = chip.dataset.searchTag;
        if (globalSearchInput) {
          globalSearchInput.value = tag;
          if (searchClearBtn) searchClearBtn.hidden = false;
          runSearch(tag);
          globalSearchInput.focus();
        }
      });
    });
  }

  function performSearch(queryStr){
    if (!searchResultsList) return;
    const query = (queryStr || '').trim().toLowerCase();
    if (searchClearBtn) searchClearBtn.hidden = !query;

    if (!query && typeFilter === 'all') {
      searchResultsList.innerHTML = '';
      if (searchQuickTags) searchQuickTags.hidden = false;
      if (searchEmptyState) searchEmptyState.hidden = true;
      showSearchStatus(0);
      return;
    }

    if (searchQuickTags) searchQuickTags.hidden = true;

    const indexData = searchEntries().filter(item => typeFilter === 'all' || searchType(item) === typeFilter);
    const queryWords = query.split(/\s+/).filter(Boolean);
    const shardMode = searchBodyMode === 'shards';
    if (searchBodyMode === 'probing') searchBodyState = 'loading';
    if (shardMode) {
      const slices = queryWords.map(word => shardSlices.get(searchShardBucket(word)));
      searchBodyState = slices.some(slice => slice === 'failed') ? 'failed'
        : slices.some(slice => !slice || slice === 'loading') ? 'loading' : 'ready';
    }
    if (query !== snippetQuery) {
      snippetQuery = query;
      snippetBudget = SEARCH_SNIPPET_BATCH;
    }

    const scored = [];
    indexData.forEach(item => {
      let score = queryWords.length ? 0 : 1;
      let titleMatched = false;
      let tagMatched = false;
      let summaryMatched = false;
      let bodyMatched = false;

      const title = (item.title || '').toLowerCase();
      const subtitle = (item.subtitle || '').toLowerCase();
      const summary = (item.summary || item.description || '').toLowerCase();
      const body = shardMode ? '' : searchBodyText(item).toLowerCase();
      const rawTags = Array.isArray(item.tags) ? item.tags : [];
      const localizedTagTerms = [];
      rawTags.forEach(t => {
        localizedTagTerms.push(String(t).toLowerCase());
        const entry = TAG_REGISTRY[t];
        if (entry?.ko) localizedTagTerms.push(entry.ko.toLowerCase());
        if (entry?.en) localizedTagTerms.push(entry.en.toLowerCase());
      });

      queryWords.forEach(word => {
        if (title.includes(word)) { score += 10; titleMatched = true; }
        if (localizedTagTerms.some(t => t.includes(word))) { score += 8; tagMatched = true; }
        if (subtitle.includes(word) || summary.includes(word)) { score += 5; summaryMatched = true; }
        if (shardMode ? shardDocsFor(word)?.has(item.id) : body.includes(word)) { score += 2; bodyMatched = true; }
      });

      if (/^\d{4}[-/.]\d{2}[-/.]\d{2}$/.test(query) && [item.date, publicationDate(item)].includes(query.replace(/[/.]/g,'-'))) score += 10;

      if (score > 0) {
        scored.push({
          item,
          score,
          isBodyOnlyMatch: bodyMatched && !titleMatched && !tagMatched && !summaryMatched
        });
      }
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const da = String(a.item.date || a.item.reportDate || '');
      const db = String(b.item.date || b.item.reportDate || '');
      return db.localeCompare(da);
    });

    showSearchStatus(scored.length, true);
    if (!scored.length) {
      searchResultsList.innerHTML = '';
      if (searchEmptyState) searchEmptyState.hidden = searchMetaState === 'loading' || searchBodyState === 'loading' || searchMetaState === 'fallback' || searchBodyState === 'failed';
      return;
    }

    if (searchEmptyState) searchEmptyState.hidden = true;
    // With the chunked index a body-only match fetches its report's body for
    // the snippet, the first SEARCH_SNIPPET_BATCH at once and more as the list
    // is scrolled; until it lands the result shows its summary.
    let bodyOnlyRank = 0;
    snippetMoreAvailable = false;
    searchResultsList.innerHTML = scored.map(({ item, isBodyOnlyMatch }) => {
      const label = searchTypeLabel(searchType(item));
      const highlightedTitle = highlightMatches(item.title, queryWords);
      let summaryContent = '';
      if (shardMode && searchBodyState === 'ready' && isBodyOnlyMatch && shardIndexById.has(item.id)) {
        if (bodyOnlyRank++ < snippetBudget) loadShardBody(shardIndexById.get(item.id));
        else snippetMoreAvailable = true;
      }
      const itemBody = searchBodyText(item);
      if (isBodyOnlyMatch && itemBody) {
        const rawSnippet = extractBodySnippet(itemBody, queryWords, 150);
        summaryContent = highlightMatches(rawSnippet, queryWords);
      } else {
        summaryContent = highlightMatches(item.summary || item.description, queryWords);
      }
      const path = cleanReportUrl(item.url || item.href);
      const targetUrl = item.category === 'market' ? 'https://snowshagal.com' + path : path;
      const published = publicationDate(item);
      const displayDate = published || item.date;
      const dateLabel = (published ? searchCopy.published : searchCopy.reportDate) + ' ' + displayDate;
      const dateDetail = published && item.date && item.date !== published
        ? dateLabel + ' · ' + searchCopy.reportDate + ' ' + item.date
        : dateLabel;
      const readingTimeStr = formatReadingTime(item.readingMinutes, locale);
      const tagsStr = formatTags(item.tags, locale);
      const tagsHtml = tagsStr ? `<div class="search-result-tags">${esc(tagsStr)}</div>` : '';

      return `
        <a class="search-result-item" href="${esc(targetUrl)}">
          <div class="search-result-title">${highlightedTitle}</div>
          <div class="search-result-summary">${summaryContent}</div>
          ${tagsHtml}
          <div class="search-result-meta">
            <span class="search-result-type">${esc(label)}</span>
            ${displayDate ? `<time datetime="${esc(displayDate)}" title="${esc(dateDetail)}" aria-label="${esc(dateDetail)}">${esc(dateLabel)}</time>` : ''}
            ${readingTimeStr ? `<span>${esc(readingTimeStr)}</span>` : ''}
          </div>
        </a>
      `;
    }).join('');
  }

  globalSearchInput?.addEventListener('input', (e) => {
    runSearch(e.target.value);
  });

  searchClearBtn?.addEventListener('click', () => {
    if (globalSearchInput) {
      globalSearchInput.value = '';
      performSearch('');
      globalSearchInput.focus();
    }
  });

  if (reportSearchOnly) {
    if (searchHost) searchHost.openSearch = openSearchDialog;
    return;
  }

  /* ==========================================================================
     Homepage Archive & Calendar View Engine
     ========================================================================== */
  const isHomepage = Boolean(document.getElementById('report-list'));
  if(!isHomepage) return;

  const list = document.getElementById('report-list');
  const calendarContainer = document.getElementById('calendar-container');
  const viewToggle = document.getElementById('archive-view-toggle');
  const viewToggleBtns = Array.from(document.querySelectorAll('.view-toggle-btn'));
  const filters = Array.from(document.querySelectorAll('[data-filter]'));
  const archiveOrderLabel = document.getElementById('archive-order-label');
  const filterYear = document.getElementById('filter-year');
  const filterMonth = document.getElementById('filter-month');
  const filterTag = document.getElementById('filter-tag');
  const filterResetBtn = document.getElementById('filter-reset-btn');

  const urlParams = new URLSearchParams(location.search);
  let activeCategory = validTypes.includes(urlParams.get('category')) ? urlParams.get('category') : 'all';
  let activeYear = urlParams.get('year') || 'all';
  let activeMonth = urlParams.get('month') || 'all';
  let activeTag = currentTagId(urlParams.get('tag')) || 'all';
  if (urlParams.get('tag') && activeTag !== urlParams.get('tag')) {
    // An old tag id: show the current one in the address bar too.
    const renamedUrl = new URL(location.href);
    renamedUrl.searchParams.set('tag', activeTag);
    history.replaceState(null, '', renamedUrl);
  }
  // The archive grows by a report a day, so only the first page is rendered
  // and the reader asks for more. Any change to the result set starts over.
  const ARCHIVE_PAGE = 20;
  let archiveShown = ARCHIVE_PAGE;
  let activeView = (activeCategory === 'daily' || activeCategory === 'weekly') && urlParams.get('view') === 'calendar' ? 'calendar' : 'list';
  let currentCalMonth = urlParams.get('calMonth') || '';
  let selectedCalDate = '';

  function updateUrlState(){
    const url = new URL(location.href);
    if (activeCategory === 'all') url.searchParams.delete('category');
    else url.searchParams.set('category', activeCategory);

    if (activeYear === 'all') url.searchParams.delete('year');
    else url.searchParams.set('year', activeYear);

    if (activeMonth === 'all') url.searchParams.delete('month');
    else url.searchParams.set('month', activeMonth);

    if (activeTag === 'all') url.searchParams.delete('tag');
    else url.searchParams.set('tag', activeTag);

    if ((activeCategory === 'daily' || activeCategory === 'weekly') && activeView === 'calendar') {
      url.searchParams.set('view', 'calendar');
      if (currentCalMonth) url.searchParams.set('calMonth', currentCalMonth);
      else url.searchParams.delete('calMonth');
    } else {
      url.searchParams.delete('view');
      url.searchParams.delete('calMonth');
    }

    history.replaceState(null, '', url);
    languageLinks.forEach(link => {
      const target = link.dataset.languageChoice;
      link.href = localeApi.pageLanguagePath(location.pathname, target, url.search);
    });
  }

  function populateFilterOptions(){
    if (!filterYear || !filterMonth || !filterTag) return;

    const years = new Set();
    const tags = new Set();

    localizedPosts.forEach(post => {
      const d = reportDate(post);
      if (d) {
        const y = d.slice(0, 4);
        if (y) years.add(y);
      }
      if (Array.isArray(post.tags)) {
        post.tags.forEach(t => t && tags.add(t));
      }
    });

    const yearOptions = ['<option value="all">' + (locale === 'en' ? 'All Years' : '연도 전체') + '</option>'];
    Array.from(years).sort().reverse().forEach(y => {
      yearOptions.push(`<option value="${esc(y)}"${y === activeYear ? ' selected' : ''}>${esc(y)}${locale === 'en' ? '' : '년'}</option>`);
    });
    filterYear.innerHTML = yearOptions.join('');

    const monthOptions = ['<option value="all">' + (locale === 'en' ? 'All Months' : '월 전체') + '</option>'];
    for (let m = 1; m <= 12; m++) {
      const mStr = String(m).padStart(2, '0');
      const label = locale === 'en' ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1] : `${m}월`;
      monthOptions.push(`<option value="${mStr}"${mStr === activeMonth ? ' selected' : ''}>${label}</option>`);
    }
    filterMonth.innerHTML = monthOptions.join('');

    if (tags.size === 0) {
      filterTag.hidden = true;
      const tagLabelEl = filterTag.closest('label');
      if (tagLabelEl) tagLabelEl.hidden = true;
    } else {
      filterTag.hidden = false;
      const tagLabelEl = filterTag.closest('label');
      if (tagLabelEl) tagLabelEl.hidden = false;
      const tagOptions = ['<option value="all">' + (locale === 'en' ? 'All Tags' : '태그 전체') + '</option>'];
      Array.from(tags).sort().forEach(t => {
        const label = tagLabel(t, locale);
        if (label) {
          tagOptions.push(`<option value="${esc(t)}"${t === activeTag ? ' selected' : ''}>${esc(label)}</option>`);
        }
      });
      filterTag.innerHTML = tagOptions.join('');
    }
  }

  function renderEdition() {
    const host = document.getElementById('home-edition');
    if (host && !host.firstElementChild && window.HOME_EDITORIAL) {
      host.innerHTML = window.HOME_EDITORIAL.renderEdition(posts, locale);
    }
    // Server-rendered or not, the carousel and the tabs start here.
    if (host && window.HOME_EDITORIAL) window.HOME_EDITORIAL.init?.(host);
  }

  function renderNavigation(){
    body.dataset.category = activeCategory;
    navLinks.forEach(link => {
      const current = link.dataset.navCategory === activeCategory;
      link.classList.toggle('active', current);
      if (current) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
    scrollActiveMobileNavIntoView();
  }

  function filterPosts(){
    return localizedPosts.filter(post => {
      if (activeCategory !== 'all' && post.type !== activeCategory) return false;
      const d = reportDate(post);
      if (activeYear !== 'all' && (!d || !d.startsWith(activeYear))) return false;
      if (activeMonth !== 'all' && (!d || d.slice(5, 7) !== activeMonth)) return false;
      if (activeTag !== 'all' && (!Array.isArray(post.tags) || !post.tags.includes(activeTag))) return false;
      return true;
    });
  }

  function renderCalendarView(categoryPosts){
    if (!calendarContainer) return;
    calendarContainer.hidden = false;
    list.hidden = true;

    if (!currentCalMonth) {
      const datesWithReports = categoryPosts.map(p => reportDate(p)).filter(Boolean).sort().reverse();
      currentCalMonth = datesWithReports.length ? datesWithReports[0].slice(0, 7) : new Date().toISOString().slice(0, 7);
    }

    const [yearNum, monthNum] = currentCalMonth.split('-').map(Number);
    const monthTitle = locale === 'en'
      ? `${['January','February','March','April','May','June','July','August','September','October','November','December'][monthNum - 1]} ${yearNum}`
      : `${yearNum}년 ${monthNum}월`;

    const reportsByDate = {};
    categoryPosts.forEach(post => {
      const d = reportDate(post);
      if (d && d.startsWith(currentCalMonth)) {
        if (!reportsByDate[d]) reportsByDate[d] = [];
        reportsByDate[d].push(post);
      }
    });

    const activeDates = Object.keys(reportsByDate).sort().reverse();
    if (!selectedCalDate || !selectedCalDate.startsWith(currentCalMonth)) {
      selectedCalDate = activeDates[0] || '';
    }

    const firstDayIndex = new Date(yearNum, monthNum - 1, 1).getDay();
    const mondayOffset = (firstDayIndex + 6) % 7;
    const totalDaysInMonth = new Date(yearNum, monthNum, 0).getDate();

    const weekdays = locale === 'en'
      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      : ['월', '화', '수', '목', '금', '토', '일'];

    let daysHtml = '';
    for (let i = 0; i < mondayOffset; i++) {
      daysHtml += '<div class="calendar-day empty" aria-hidden="true"></div>';
    }
    for (let day = 1; day <= totalDaysInMonth; day++) {
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${currentCalMonth}-${dayStr}`;
      const hasReport = Boolean(reportsByDate[dateStr]);
      const isSelected = dateStr === selectedCalDate;
      const classes = ['calendar-day'];
      if (hasReport) classes.push('has-report');
      else classes.push('disabled');
      if (isSelected) classes.push('is-selected');

      daysHtml += `
        <button type="button" class="${classes.join(' ')}" data-cal-date="${dateStr}" ${hasReport ? '' : 'disabled'} aria-label="${dateStr}">
          <span>${day}</span>
        </button>
      `;
    }

    let previewHtml = '';
    if (selectedCalDate && reportsByDate[selectedCalDate]) {
      const selectedList = reportsByDate[selectedCalDate];
      const previewHeading = locale === 'en' ? `Reports on ${selectedCalDate}` : `${selectedCalDate} 리포트`;
      previewHtml = `
        <div class="calendar-preview-wrap">
          <h4 class="calendar-preview-heading">${esc(previewHeading)}</h4>
          <div class="calendar-preview-list">
            ${selectedList.map(p => {
              const readingTimeStr = formatReadingTime(p.readingMinutes, locale);
              const tagsStr = formatTags(p.tags, locale);
              const tagsHtml = tagsStr ? `<div class="calendar-preview-tags">${esc(tagsStr)}</div>` : '';
              const blurb = editorialBlurb(p);
              const summaryHtml = blurb ? `<p class="calendar-preview-summary">${esc(blurb)}</p>` : '';
              return `
              <div class="calendar-preview-card">
                <h5 class="calendar-preview-title">${esc(p.title)}</h5>
                ${summaryHtml}
                ${tagsHtml}
                <div class="calendar-preview-meta">
                  <span>${esc(categoryInfo(p.type).label)} · ${esc(readingTimeStr)}</span>
                  <a class="calendar-preview-link" href="${esc(cleanReportUrl(p.href))}">${esc(messages.read)} <span aria-hidden="true">→</span></a>
                </div>
              </div>
            `;}).join('')}
          </div>
        </div>
      `;
    }

    calendarContainer.innerHTML = `
      <div class="calendar-card">
        <div class="calendar-header">
          <h3 class="calendar-title">${esc(monthTitle)}</h3>
          <div class="calendar-nav-group">
            <button type="button" class="calendar-nav-btn" id="cal-prev-btn" aria-label="${locale === 'en' ? 'Previous month' : '이전 달'}">‹</button>
            <button type="button" class="calendar-nav-btn" id="cal-next-btn" aria-label="${locale === 'en' ? 'Next month' : '다음 달'}">›</button>
          </div>
        </div>
        <div class="calendar-grid">
          ${weekdays.map(w => `<div class="calendar-weekday">${esc(w)}</div>`).join('')}
          ${daysHtml}
        </div>
        ${previewHtml}
      </div>
    `;

    document.getElementById('cal-prev-btn')?.addEventListener('click', () => {
      let prevM = monthNum - 1;
      let prevY = yearNum;
      if (prevM < 1) { prevM = 12; prevY--; }
      currentCalMonth = `${prevY}-${String(prevM).padStart(2, '0')}`;
      updateUrlState();
      renderCalendarView(categoryPosts);
    });

    document.getElementById('cal-next-btn')?.addEventListener('click', () => {
      let nextM = monthNum + 1;
      let nextY = yearNum;
      if (nextM > 12) { nextM = 1; nextY++; }
      currentCalMonth = `${nextY}-${String(nextM).padStart(2, '0')}`;
      updateUrlState();
      renderCalendarView(categoryPosts);
    });

    calendarContainer.querySelectorAll('.calendar-day.has-report').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedCalDate = btn.dataset.calDate;
        renderCalendarView(categoryPosts);
      });
    });
  }

  function renderArchive(){
    const isCalendarEligible = activeCategory === 'daily' || activeCategory === 'weekly';
    if (viewToggle) {
      viewToggle.hidden = !isCalendarEligible;
    }
    if (!isCalendarEligible) {
      activeView = 'list';
    }

    viewToggleBtns.forEach(btn => {
      const isCurrentView = btn.dataset.view === activeView;
      btn.classList.toggle('active', isCurrentView);
      btn.setAttribute('aria-pressed', String(isCurrentView));
    });

    const matched = filterPosts();
    const filtered=localeApi?.sortPosts(matched) || matched.slice().sort((a,b)=>{
      const byDate = String(b.reportDate||b.date||'').localeCompare(String(a.reportDate||a.date||''));
      return byDate || String(b.registeredAt||'').localeCompare(String(a.registeredAt||''));
    });

    if(archiveOrderLabel) archiveOrderLabel.textContent=messages.reportOrder;
    filters.forEach(button => {
      const selected = button.dataset.filter === activeCategory;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed',String(selected));
    });

    renderNavigation();

    if (activeView === 'calendar' && isCalendarEligible) {
      renderCalendarView(filtered);
      return;
    }

    if (calendarContainer) calendarContainer.hidden = true;
    list.hidden = false;

    if (!filtered.length) {
      const message = activeCategory === 'basics' ? messages.basicsEmpty : messages.empty;
      list.innerHTML = `<div class="empty">${esc(message)}</div>`;
      return;
    }

    const visible = filtered.slice(0, archiveShown);
    const remaining = filtered.length - visible.length;
    list.innerHTML = visible.map(post => {
      const info = categoryInfo(post.type);
      const subtitle=post.subtitle?`<div class="report-subtitle">${esc(post.subtitle)}</div>`:'';
      const readingTimeStr = formatReadingTime(post.readingMinutes, locale);
      const tagsStr = formatTags(post.tags, locale);
      const tagsHtml = tagsStr ? `<div class="report-tags">${esc(tagsStr)}</div>` : '';

      return `
        <a class="report-item" href="${esc(cleanReportUrl(post.href))}">
          <div>
            <span class="report-type ${esc(post.type)}">${esc(info.label)}</span>
            <span class="report-date">${esc(reportDate(post))} · ${esc(readingTimeStr)}</span>
          </div>
          <div>
            <div class="report-title">${esc(post.title)}</div>
            ${subtitle}
            ${tagsHtml}
          </div>
          <span class="report-arrow">
            <span class="report-read-label">${esc(messages.read)}</span>
            <span aria-hidden="true">→</span>
          </span>
        </a>
      `;
    }).join('') + (remaining > 0
      ? `<button type="button" class="archive-more" id="archive-more">${esc(messages.archiveMore)} <span>${remaining}</span></button>`
      : '');

    const moreButton = list.querySelector('#archive-more');
    moreButton?.addEventListener('click', () => {
      const revealedFrom = visible.length;
      archiveShown += ARCHIVE_PAGE;
      renderArchive();
      // Send the reader to the first row that just appeared rather than
      // leaving focus on a button that may no longer exist.
      list.querySelectorAll('.report-item')[revealedFrom]?.focus();
    });
  }

  filters.forEach(button => button.addEventListener('click', () => {
    activeCategory = button.dataset.filter;
    archiveShown = ARCHIVE_PAGE;
    if (activeCategory !== 'daily' && activeCategory !== 'weekly') {
      activeView = 'list';
    }
    updateUrlState();
    renderArchive();
  }));

  viewToggleBtns.forEach(btn => btn.addEventListener('click', () => {
    activeView = btn.dataset.view;
    updateUrlState();
    renderArchive();
  }));

  filterYear?.addEventListener('change', (e) => {
    activeYear = e.target.value;
    archiveShown = ARCHIVE_PAGE;
    updateUrlState();
    renderArchive();
  });
  filterMonth?.addEventListener('change', (e) => {
    activeMonth = e.target.value;
    archiveShown = ARCHIVE_PAGE;
    updateUrlState();
    renderArchive();
  });
  filterTag?.addEventListener('change', (e) => {
    activeTag = e.target.value;
    archiveShown = ARCHIVE_PAGE;
    updateUrlState();
    renderArchive();
  });
  filterResetBtn?.addEventListener('click', () => {
    activeYear = 'all';
    activeMonth = 'all';
    activeTag = 'all';
    archiveShown = ARCHIVE_PAGE;
    if (filterYear) filterYear.value = 'all';
    if (filterMonth) filterMonth.value = 'all';
    if (filterTag) filterTag.value = 'all';
    updateUrlState();
    renderArchive();
  });

  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(location.search);
    activeCategory = validTypes.includes(params.get('category')) ? params.get('category') : 'all';
    activeYear = params.get('year') || 'all';
    activeMonth = params.get('month') || 'all';
    activeTag = currentTagId(params.get('tag')) || 'all';
    archiveShown = ARCHIVE_PAGE;
    activeView = (activeCategory === 'daily' || activeCategory === 'weekly') && params.get('view') === 'calendar' ? 'calendar' : 'list';
    currentCalMonth = params.get('calMonth') || '';
    if (filterYear) filterYear.value = activeYear;
    if (filterMonth) filterMonth.value = activeMonth;
    if (filterTag) filterTag.value = activeTag;
    renderArchive();
  });

  /* Today strip -------------------------------------------------------------
     `/api/market/latest` is the single source of truth for both the numbers and
     the market date, so the strip shows the same session that /market/ renders.
     data/market-summary.js is used only when that request fails, and then its
     own `marketDate` is what gets displayed.

     A render is atomic: date, numbers and the one-liner are always painted from
     one session, so the strip can never show one date's numbers next to another
     date's report. The one-liner link resolves strictly by
     `reportDate === displayed marketDate`; with no such daily report it falls
     back to Market Close instead of opening a different day's report.

     With a live session the one-liner comes from D1 when an editor typed one
     there, and otherwise from that same day's daily report in this same
     locale. Neither a different date nor a different language can supply it,
     and with the API down the static record answers alone.

     Freshness is decided by the server, never by this browser's clock. The API
     sends the session that should already be published (x-market-expected-date,
     from functions/_trading-calendar.js). Only a `market_date` older than that
     turns TODAY into LAST VERIFIED CLOSE with a notice naming the missing
     session; weekends, holidays and the hours before the publish cutoff expect the
     previous trading session, so they stay on TODAY.

     USD/KRW, US 10Y and GOLD may show Global Latest instead of the snapshot
     figure (locale.js globalLatestOverlay: fresh by as_of and newer than the
     snapshot), each on its own. KOSPI and KOSDAQ are always the Market Close.
     When any figure is overlaid, every card carries its own basis line
     ("9/23 · 종가", "9/25 · 장중"), since the strip then holds more than one
     date. Global Latest is an enhancement: when it is missing, late or
     malformed the strip is exactly the Market Close strip.
  -------------------------------------------------------------------------- */
  const EXPECTED_MARKET_DATE_HEADER = 'x-market-expected-date';
  const KRX_SESSION_HEADER = 'x-krx-session';
  const MARKET_LATEST_ENDPOINT = '/api/market/latest';
  const GLOBAL_LATEST_ENDPOINT = '/api/market/global/latest';
  const GLOBAL_LATEST_SERVED_AT_HEADER = 'x-global-latest-served-at';
  // The strip never waits longer than this for Global Latest.
  const GLOBAL_LATEST_WAIT_MS = 2500;
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const TODAY_STRIP_ITEMS = [
    { label: { ko: '코스피', en: 'KOSPI' }, group: 'indices', key: 'KOSPI', format: 'index' },
    { label: { ko: '코스닥', en: 'KOSDAQ' }, group: 'indices', key: 'KOSDAQ', format: 'index' },
    { label: { ko: '원/달러', en: 'USD/KRW' }, group: 'rates_fx_volatility', key: 'USDKRW', format: 'won' },
    { label: { ko: '미국 10년물', en: 'US 10Y' }, group: 'rates_fx_volatility', key: 'US10Y', format: 'rate' },
    { label: { ko: '금', en: 'Gold' }, group: 'commodities_crypto', key: 'GOLD', format: 'usd' }
  ];

  function finiteNumber(value){ return typeof value === 'number' && Number.isFinite(value); }
  function isoDate(value){ return ISO_DATE.test(String(value || '')) ? String(value) : ''; }
  function decimal(value, digits){
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }
  function stripDateLabel(value){
    const date = isoDate(value);
    if (!date) return '';
    const [year, month, day] = date.split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' })
      .format(new Date(Date.UTC(year, month - 1, day))).toUpperCase();
  }

  // Build the strip from a published Market Close payload, with the Global
  // Latest figures `overlay` accepted over it. Returns null unless
  // every item resolves, so a changed contract falls back to the static file as
  // a whole instead of mixing two sources into one row. The one exception is a
  // contract 1.2.0 payload that itself declares a SOFT global indicator
  // (USD/KRW, US 10Y, GOLD) unavailable: that item reads "--" rather than
  // pulling an older session's value into today's strip. KOSPI and KOSDAQ are
  // HARD and never qualify.
  function declaredUnavailable(payload){
    if (payload?.meta?.schema_version !== '1.2.0') return new Set();
    const listed = payload?.section_status?.global_indicators?.unavailable;
    return new Set(Array.isArray(listed) ? listed.filter(code => code !== 'KOSPI' && code !== 'KOSDAQ') : []);
  }
  function stripFigures(spec, quote){
    if (!quote || !finiteNumber(quote.close)) return null;
    const movement = spec.format === 'index' || spec.format === 'usd' ? quote.change_pct : quote.change;
    if (!finiteNumber(movement)) return null;
    const size = Math.abs(movement);
    let value = '';
    let moved = '';
    if (spec.format === 'index') {
      value = decimal(quote.close, 2);
      moved = `${decimal(size, 2)}%`;
    } else if (spec.format === 'usd') {
      value = `$${decimal(quote.close, 2)}`;
      moved = `${decimal(size, 2)}%`;
    } else if (spec.format === 'won') {
      value = decimal(quote.close, 2);
      moved = locale === 'en' ? `₩${decimal(size, 1)}` : `${decimal(size, 1)}원`;
    } else {
      value = `${decimal(quote.close, 2)}%`;
      moved = `${Math.round(size * 100)}bp`;
    }
    // A move that rounds to zero at the shown precision is flat: no arrow and
    // no colour, so "▲ 0bp" never appears.
    if (!/[1-9]/.test(moved)) return { value, change: moved, direction: 'flat' };
    return { value, change: `${movement < 0 ? '▼' : '▲'} ${moved}`, direction: movement < 0 ? 'down' : 'up' };
  }
  // Each strip figure links to its daily history page (functions/_market-indicators.js: the slug is the code in lower case).
  function stripItemPath(key){ return `${locale === 'en' ? '/en' : ''}/market/${String(key).toLowerCase()}/`; }
  function publishedStripItems(payload, overlay){
    const soft = declaredUnavailable(payload);
    const latest = overlay?.items || {};
    const marketDate = isoDate(payload?.meta?.market_date);
    const overlaid = spec => (localeApi?.isGlobalLatestCode?.(spec.key) && latest[spec.key]) || null;
    // Each instrument keeps its own basis, even without a Global Latest overlay.
    const basis = (kind, source, code) => localeApi?.todayStripBasis?.(kind, source, locale, code) || '';
    const items = TODAY_STRIP_ITEMS.map(spec => {
      const quote = payload?.[spec.group]?.[spec.key];
      const snapshot = stripFigures(spec, quote);
      if (!snapshot && !soft.has(spec.key)) return null;
      const historyPath = stripItemPath(spec.key);
      const item = overlaid(spec);
      if (item) {
        const figures = stripFigures(spec, { close: item.value, change: item.change, change_pct: item.change_pct });
        if (figures) return { label: spec.label[locale], historyPath, ...figures, basis: basis('latest', item) };
      }
      if (!snapshot) return { label: spec.label[locale], historyPath, value: '--', change: '', direction: 'flat', basis: '' };
      const kind = localeApi?.isGlobalLatestCode?.(spec.key) ? 'snapshot' : 'krx';
      return { label: spec.label[locale], historyPath, ...snapshot, basis: basis(kind, kind === 'krx' ? { source_date: marketDate } : quote, spec.key) };
    }).filter(Boolean);
    return items.length === TODAY_STRIP_ITEMS.length ? items : null;
  }

  function staticStripItems(summary){
    if (!Array.isArray(summary?.items) || !summary.items.length) return null;
    return summary.items.map(item => ({
      label: item.label,
      value: item.value,
      change: typeof item.change === 'object' && item.change !== null
        ? (item.change[locale] || item.change.ko || item.change.en || '')
        : item.change,
      direction: item.direction === 'down' ? 'down' : 'up'
    }));
  }

  // One session in, one consistent strip out.
  function localeTakeaway(source){
    // Locales are independent: an empty Korean line is never filled with the
    // English one, or the other way round.
    return String(source?.[locale] || '').trim();
  }

  // One session in, one consistent strip out. The published record carries its
  // own one-liner, so a live session never borrows the static file's — that is
  // what would put an older sentence under today's numbers.
  // Only this locale's daily for exactly this session's date. `posts` is
  // already scoped to the locale, so a Korean home never reads an English
  // daily; and the date must match, so yesterday's report never speaks for
  // today's numbers.
  function dailyForDate(marketDate){
    if (!marketDate) return null;
    return posts.find(post => post.type === 'daily' && reportDate(post) === marketDate) || null;
  }
  function postTakeaway(post){
    return String(post?.takeaway || '').replace(/\s+/g, ' ').trim();
  }

  // `globalLatest` is { items, now } — the Global Latest items and the instant
  // to judge them at — or null.
  function todayStripSession(payload, expectedDate, krxSession, globalLatest){
    const summary = window.TODAY_MARKET_SUMMARY;
    const publishedDate = isoDate(payload?.meta?.market_date);
    if (publishedDate) {
      const overlay = globalLatest && localeApi?.globalLatestOverlay
        ? localeApi.globalLatestOverlay(globalLatest.items, payload, globalLatest.now)
        : null;
      const items = publishedStripItems(payload, overlay);
      if (items) {
        const daily = dailyForDate(publishedDate);
        // What the editor typed into /admin/market/ wins, because it exists
        // only when someone chose to override. Otherwise the same session's
        // daily supplies the line by itself, which is the everyday path.
        const override = localeTakeaway(payload?.takeaway);
        const availability = localeApi?.marketCloseAvailability?.(publishedDate, expectedDate, locale) || { stale: false };
        // Whether the KRX trades today is a separate fact from freshness: a
        // holiday after a published close is closed, not stale.
        const krx = localeApi?.krxSessionDisplay?.(krxSession, locale, { latestDate: publishedDate }) || null;
        // A row at the session's own close leaves its basis to the heading
        // ("TODAY · DEC 24 · 종가"). A closed or stale heading is worded
        // differently, so there every row keeps its own line.
        const basis = (!krx && !availability.stale && localeApi?.shareStripBasis?.(items, publishedDate, locale)) || { items, shared: '' };
        return { marketDate: publishedDate, items: basis.items, sharedBasis: basis.shared, takeaway: override || postTakeaway(daily), daily, live: true, availability, krx };
      }
    }
    // Emergency fallback only, and then the whole static record is used: its
    // date, its numbers and its one-liner together, never mixed with the API.
    const staticItems = staticStripItems(summary);
    if (!staticItems) return null;
    const staticDate = isoDate(summary?.marketDate);
    return {
      marketDate: staticDate,
      items: staticItems,
      // The static record's own line and nothing else. With the API down
      // there is no live session to match a daily against, so pulling one
      // in would be the mixing this fallback exists to avoid.
      takeaway: localeTakeaway(summary?.takeaway),
      daily: dailyForDate(staticDate),
      live: false,
      availability: { stale: false }
    };
  }

  function paintTodayStrip(session){
    if (!session) return;
    const tagEl = document.getElementById('today-strip-tag');
    const dateEl = document.getElementById('today-strip-date');
    const noticeEl = document.getElementById('today-strip-notice');
    const transparencyEl = document.getElementById('today-strip-transparency');
    const gridEl = document.getElementById('today-market-grid');
    const availability = session.availability || { stale: false };
    const dateLabel = availability.stale
      ? availability.dateLabel
      : stripDateLabel(session.marketDate) || window.TODAY_MARKET_SUMMARY?.dateDisplay?.[locale] || '';
    // On a closed KRX day the eyebrow names the closure and then the close on
    // screen: "KRX 휴장 · 추석 전날 | 최근 종가 · SEP 23", or the stale label
    // and date when that close is also behind the expected session.
    const krx = session.krx || null;
    const eyebrowEl = document.getElementById('today-strip-heading');
    if (eyebrowEl) {
      if (krx) eyebrowEl.setAttribute('data-session', 'closed');
      else eyebrowEl.removeAttribute('data-session');
    }
    if (krx) {
      if (tagEl) tagEl.textContent = krx.label;
      if (dateEl) dateEl.textContent = availability.stale
        ? `${availability.tag} · ${availability.dateLabel}`
        : `${krx.lastCloseLabel} · ${stripDateLabel(session.marketDate)}`;
    } else {
      if (tagEl) tagEl.textContent = availability.stale ? availability.tag : 'TODAY';
      if (dateEl && dateLabel) dateEl.textContent = dateLabel;
    }
    // The basis the heading speaks for follows the date ("TODAY · DEC 24 · 종가").
    const basisEl = document.getElementById('today-strip-basis');
    if (basisEl) {
      const shared = session.sharedBasis || '';
      basisEl.textContent = shared;
      basisEl.hidden = !shared;
    }
    if (noticeEl) {
      noticeEl.textContent = availability.stale ? availability.notice : '';
      noticeEl.hidden = !availability.stale || !availability.notice;
    }
    if (transparencyEl) {
      const tNotice = availability.transparencyNotice;
      if (tNotice) {
        transparencyEl.innerHTML = (
          `<div class="market-transparency-card">` +
            `<h3 class="market-transparency-title">${esc(tNotice.title)}</h3>` +
            `<div class="market-transparency-body">${tNotice.body.map(line => `<p>${esc(line)}</p>`).join('')}</div>` +
          `</div>`
        );
        transparencyEl.hidden = false;
      } else {
        transparencyEl.innerHTML = '';
        transparencyEl.hidden = true;
      }
    }
    if (gridEl) {
      gridEl.innerHTML = session.items.map(item => (
        `<div class="today-item" role="listitem"><a class="today-item-link" href="${esc(item.historyPath)}"><span class="today-label">${esc(item.label)}</span><span class="today-value">${esc(item.value)}</span><span class="today-change ${item.direction}">${esc(item.change)}</span>${item.basis ? `<span class="today-basis">${esc(item.basis)}</span>` : ''}</a></div>`
      )).join('');
      gridEl.removeAttribute('aria-busy');
    }
    paintTodayTakeaway(session);
  }

  // The one-liner belongs to the session on screen or it is not shown at all.
  function paintTodayTakeaway(session){
    const marketDate = session?.marketDate || '';
    const rowEl = document.querySelector('.today-takeaway-row');
    const labelEl = document.getElementById('today-takeaway-label');
    const textEl = document.getElementById('today-takeaway-text');
    const linkEl = document.getElementById('today-takeaway-link');
    // The one-liner belongs to the session on screen, so it needs no date
    // comparison: it either came with these numbers or there is none.
    const text = session?.takeaway || '';
    // The daily for this same session; with none, Market Close. A daily
    // published later under this date is picked up on the next load, and it
    // brings its one-liner with it.
    const daily = session?.daily || null;
    // Rewrite the href on every paint, the hidden one included. Leaving the
    // previous session's href in place would keep a link to another day's
    // report one CSS rule away from being clickable.
    if (linkEl) linkEl.href = daily ? cleanReportUrl(daily.href) : (locale === 'en' ? '/en/market/' : '/market/');
    if (!text) {
      if (rowEl) rowEl.hidden = true;
      // Clear it as well as hide it, for the same reason the href is always
      // rewritten: a hidden row holding another session's sentence is one
      // stylesheet away from showing it.
      if (textEl) textEl.textContent = '';
      return;
    }
    if (rowEl) rowEl.hidden = false;
    if (labelEl) labelEl.textContent = messages.takeawayLabel;
    if (textEl) textEl.textContent = text;
  }

  function fetchPublishedMarketClose(){
    if (typeof fetch !== 'function') return Promise.resolve(null);
    return fetch(MARKET_LATEST_ENDPOINT, { headers: { Accept: 'application/json' } })
      .then(response => (response.ok
        ? response.json().then(payload => ({
          payload,
          expectedDate: response.headers?.get?.(EXPECTED_MARKET_DATE_HEADER) || '',
          krxSession: localeApi?.parseKrxSessionHeader?.(response.headers?.get?.(KRX_SESSION_HEADER)) || null
        }))
        : null))
      .catch(() => null);
  }

  // { items, servedAt } from /api/market/global/latest, or null on any failure
  // or when it takes longer than GLOBAL_LATEST_WAIT_MS: the strip is then the
  // Market Close strip alone.
  function fetchGlobalLatest(){
    if (typeof fetch !== 'function' || !localeApi?.globalLatestOverlay) return Promise.resolve(null);
    let timer = null;
    let pending;
    try {
      pending = fetch(GLOBAL_LATEST_ENDPOINT, { headers: { Accept: 'application/json' } });
    } catch (_) {
      return Promise.resolve(null);
    }
    const request = Promise.resolve(pending)
      .then(response => (response.ok
        ? response.json().then(body => ({
          items: Array.isArray(body?.items) ? body.items : [],
          servedAt: response.headers?.get?.(GLOBAL_LATEST_SERVED_AT_HEADER) || ''
        }))
        : null))
      .catch(() => null);
    if (typeof setTimeout !== 'function') return request;
    const deadline = new Promise(resolve => { timer = setTimeout(() => resolve(null), GLOBAL_LATEST_WAIT_MS); });
    return Promise.race([request, deadline]).then(result => {
      clearTimeout(timer);
      return result;
    });
  }

  // What the server already rendered into this page (functions/_home-initial.js):
  // the published session behind the TODAY strip and the active notice, taken
  // from the same handlers as /api/market/latest and /api/announcements. A
  // source missing here was not rendered, and is fetched exactly as before.
  function readHomeBootstrap(){
    const node = document.getElementById('home-initial-data');
    if (!node) return null;
    try {
      const data = JSON.parse(node.textContent || '');
      return data && typeof data === 'object' ? data : null;
    } catch (_) {
      return null;
    }
  }
  const HOME_BOOTSTRAP = readHomeBootstrap();

  // Without a server-rendered session the markup ships a neutral placeholder, so
  // there is exactly one paint and it happens after the request settles.
  // Painting the static file first would put a past session on screen for a
  // frame whenever the network was slow, which is the opposite of
  // market-summary.js being a failure-only fallback. With one, the same session
  // is painted again from the bootstrap and the page makes no second request.
  // The server's Global Latest judgement travels in the bootstrap too: its
  // items and the instant it judged them at, so the same figures are chosen
  // again here and nothing is requested. Without a bootstrap both sources are
  // fetched together and the strip is painted once, when both have settled.
  function renderTodayMarket(){
    if (!document.querySelector('.today-strip')) return;
    const initial = HOME_BOOTSTRAP?.market;
    let source;
    if (initial && initial.payload) {
      const latest = HOME_BOOTSTRAP.globalLatest;
      source = Promise.resolve({
        payload: initial.payload,
        expectedDate: String(initial.expectedDate || ''),
        krxSession: localeApi?.normalizeKrxSession?.(initial.krxSession) || null,
        globalLatest: latest && Array.isArray(latest.items) ? { items: latest.items, now: latest.judgedAt } : null
      });
    } else {
      source = Promise.all([fetchPublishedMarketClose(), fetchGlobalLatest()]).then(([market, latest]) => (market
        ? { ...market, globalLatest: latest ? { items: latest.items, now: localeApi?.globalLatestNow?.(latest.servedAt, Date.now()) } : null }
        : null));
    }
    return source.then(result => {
      const session = todayStripSession(result?.payload, result?.expectedDate, result?.krxSession, result?.globalLatest);
      paintTodayStrip(session);
      return session;
    });
  }

  function formatAnnouncementDate(isoString, isEn) {
    if (!isoString) return '—';
    const date = new Date(isoString);
    if (!Number.isFinite(date.getTime())) return '—';
    const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
    const y = kst.getUTCFullYear();
    const d = String(kst.getUTCDate()).padStart(2, '0');
    if (isEn) {
      const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
      const m = months[kst.getUTCMonth()];
      return `${m} ${d}, ${y}`;
    }
    const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
    return `${y}.${m}.${d}`;
  }

  function initHomeNotice() {
    const section = document.getElementById('home-notice');
    if (!section) return;

    function bindNotice(notice) {
      if (!notice) return;
      const date = formatAnnouncementDate(notice.exposureStartAt || notice.createdAt, locale === 'en');
      const fields = {
        'hero-notice-date': date,
        'hero-notice-title': notice.title || '',
        'notice-dialog-date': date,
        'notice-dialog-title': notice.title || '',
        'notice-dialog-content': notice.content || ''
      };
      for (const [id, text] of Object.entries(fields)) {
        const element = document.getElementById(id);
        if (element) element.textContent = text;
      }
      section.hidden = false;
    }

    if (HOME_BOOTSTRAP && Object.prototype.hasOwnProperty.call(HOME_BOOTSTRAP, 'announcement')) {
      bindNotice(HOME_BOOTSTRAP.announcement);
    } else {
      fetch('/api/announcements', { headers: { Accept: 'application/json' } })
        .then(response => response.ok ? response.json() : null)
        .then(data => bindNotice(data?.items?.[0]))
        .catch(() => {});
    }

    // Dialog setup
    const noticeDialog = document.getElementById('notice-dialog');
    let triggerEl = null;

    function openNoticeDialog() {
      if (!noticeDialog) return;
      triggerEl = document.activeElement;
      if (typeof noticeDialog.showModal === 'function') {
        noticeDialog.showModal();
      } else {
        noticeDialog.setAttribute('open', 'true');
      }
      const closeBtn = noticeDialog.querySelector('.notice-dialog-close');
      closeBtn?.focus();
    }

    function closeNoticeDialog() {
      if (!noticeDialog) return;
      if (typeof noticeDialog.close === 'function') {
        noticeDialog.close();
      } else {
        noticeDialog.removeAttribute('open');
      }
      if (triggerEl && typeof triggerEl.focus === 'function') {
        triggerEl.focus();
      }
    }

    if (noticeDialog) {
      const actionBtn = document.getElementById('hero-notice-action-btn');
      actionBtn?.addEventListener('click', openNoticeDialog);

      noticeDialog.querySelectorAll('[data-notice-close]').forEach(el => {
        el.addEventListener('click', (e) => {
          e.preventDefault();
          closeNoticeDialog();
        });
      });

      noticeDialog.addEventListener('click', (e) => {
        const rect = noticeDialog.getBoundingClientRect();
        const isInDialog = (rect.top <= e.clientY && e.clientY <= rect.top + rect.height &&
          rect.left <= e.clientX && e.clientX <= rect.left + rect.width);
        if (!isInDialog) {
          closeNoticeDialog();
        }
      });

      noticeDialog.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeNoticeDialog();
        }
      });
    }

  }

  // The header "더보기" menu is a <details>: close it on a tap outside it or on
  // Escape, so it doesn't stay open over the page on phones.
  function initMoreMenu(){
    const menus = () => document.querySelectorAll('details.editorial-more[open]');
    document.addEventListener('click', event => {
      menus().forEach(menu => { if (!menu.contains(event.target)) menu.open = false; });
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      menus().forEach(menu => {
        menu.open = false;
        if (menu.contains(document.activeElement)) menu.querySelector('summary')?.focus();
      });
    });
  }

  initMoreMenu();
  populateFilterOptions();
  initHomeNotice();
  renderTodayMarket();
  renderEdition();
  renderArchive();
})();
