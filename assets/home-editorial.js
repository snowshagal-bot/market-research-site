(function (root) {
  // Home front page: featured reports (a carousel the reader turns by hand),
  // latest reports by category, the market data band, the latest Weekly and
  // the category index. The middleware renders it into the first HTML and
  // site.js renders the same markup when that did not happen, so everything
  // here is a pure function of the published posts. init() adds the behaviour.
  const tabOrder = ['research', 'note', 'basics', 'daily'];
  const findOrder = ['note', 'research', 'basics', 'daily', 'weekly'];
  const paths = { note: 'notes', research: 'research', basics: 'basics', daily: 'daily', weekly: 'weekly' };
  const FEATURED_NOTES = 4;
  const FEATURED_TOTAL = 5;
  const LATEST_PER_TAB = 5;
  const DEFAULT_TAB = 'basics';
  // A report the owner keeps first among the featured for a while, named by
  // the Korean post id (its English edition carries that id as its
  // translationGroup). Before `until` it leads the carousel in both
  // languages; from `until` on the ordinary rule below returns by itself.
  // An entry past its date does nothing and can be removed at any time.
  const PINNED_FEATURED = [
    // Research NO.19, the 2026 year-end review: Dec 31 to Jan 6 (KST).
    { id: '2026-12-31-research-1gxd92r', until: '2027-01-07T00:00:00+09:00' }
  ];
  const copy = {
    en: {
      note: 'Investment Insights', research: 'Research', basics: 'Market Basics', daily: 'Daily', weekly: 'Weekly',
      short: { research: 'Research', note: 'Insights', basics: 'Basics', daily: 'Daily' },
      featured: 'Featured reports', latest: 'Latest', tabs: 'Category', read: 'Read the report',
      previous: 'Previous report', next: 'Next report', minutes: n => n+' min read',
      all: (label, count) => 'All '+count+' '+label, count: n => String(n),
      data: 'Market data', dataNote: 'Check the numbers',
      weeklyHeading: 'Latest Weekly', find: 'Find a report', findMore: 'Search by date or tag',
      guides: 'Data Guides', glossary: 'Glossary'
    },
    ko: {
      note: '투자 인사이트', research: '리서치', basics: '시장 입문', daily: '데일리', weekly: '위클리',
      short: { research: '리서치', note: '인사이트', basics: '입문', daily: '데일리' },
      featured: '대표 리포트', latest: '최신 글', tabs: '분류', read: '리포트 읽기',
      previous: '이전 리포트', next: '다음 리포트', minutes: n => n+'분 읽기',
      all: (label, count) => label+' '+count+'편 모두 보기', count: n => n+'편',
      data: '마켓 데이터', dataNote: '숫자로 확인하기',
      weeklyHeading: '최신 위클리', find: '전체 글 찾기', findMore: '날짜·태그로 찾기',
      guides: '데이터 길라잡이', glossary: '용어집'
    }
  };
  // The six market data screens, in the order of the header's Market menu
  // (scripts/editorial-header.mjs marketMenu; a test keeps the two the same).
  const marketMenu = [
    { key: 'summary', path: '/market/', ko: ['마켓 요약', '지수·환율·금리'], en: ['Market overview', 'Indices, FX, rates'], icon: 'M3 3v18h18M7 15l4-4 3 2 5-6' },
    { key: 'flows', path: '/market/investor-flows/', ko: ['투자자별 수급', '외국인·기관·개인'], en: ['Investor flows', 'Foreign, institutions, retail'], icon: 'M4 8h13m-3-3 3 3-3 3M20 16H7m3-3-3 3 3 3' },
    { key: 'archive', path: '/market/archive/', ko: ['마감 기록', '날짜별 장 마감'], en: ['Close archive', 'Market close by date'], icon: 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4M9 15l2 2 4-4' },
    { key: 'sectors', path: '/market/sectors/', ko: ['업종·테마', '오른 업종, 내린 업종'], en: ['Sectors & themes', 'What rose, what fell'], icon: 'M4 4h9v9H4zM15 4h5v5h-5zM15 11h5v9h-5zM4 15h9v5H4z' },
    { key: 'filings', path: '/disclosures/', ko: ['공시', '주요 공시 모음'], en: ['Disclosures', 'Key company filings'], icon: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5' },
    { key: 'calendar', path: '/calendar/', ko: ['경제 캘린더', '지표·실적·만기 일정'], en: ['Economic calendar', 'Data, earnings, expiries'], icon: 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01' }
  ];
  const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const base = lang => lang === 'en' ? '/en' : '';
  const href = post => '/' + root.MARKET_LOCALE.normalizeReportPath(post.href).replace(/\.html?$/i, '');
  const publication = post => post.registeredAt || post.registeredDate || post.date || post.reportDate || '';
  const svg = (d, size) => '<svg viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const arrow = ' <span aria-hidden="true">→</span>';
  const head = (id, label, extra) => '<div class="front-head"><h2 id="'+id+'">'+esc(label)+'</h2>'+(extra || '')+'</div>';

  function editionPosts(input, lang) {
    const api = root.MARKET_LOCALE;
    const seen = new Set();
    return api.localePosts(input, lang)
      .filter(post => api.normalizeReportPath(post.href).startsWith('reports/'))
      .sort((a, b) => String(publication(b)).localeCompare(String(publication(a))))
      .filter(post => {
        const path = href(post);
        if (seen.has(path)) return false;
        seen.add(path);
        return true;
      });
  }

  // Show the edition date the report page and the archive show, not the upload day.
  const editionDate = post => {
    const date = String(post.reportDate || post.date || post.registeredDate || publication(post)).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  };
  const reading = (post, text) => typeof post.readingMinutes === 'number' && post.readingMinutes > 0 ? text.minutes(post.readingMinutes) : '';

  function metadata(post, text, withType) {
    const date = editionDate(post);
    const minutes = reading(post, text);
    return '<div class="edition-meta">'+(withType && text[post.type] ? '<b>'+text[post.type]+'</b>' : '')
      +(date ? '<time datetime="'+date+'">'+date+'</time>' : '')+(minutes ? '<span>'+minutes+'</span>' : '')+'</div>';
  }

  // Lists are narrow: month and day are enough next to a title.
  function shortDate(post, lang) {
    const date = editionDate(post);
    if (!date) return '';
    const month = Number(date.slice(5, 7));
    const day = Number(date.slice(8, 10));
    return '<time datetime="'+date+'">'+(lang === 'en' ? EN_MONTHS[month - 1]+' '+day : date.slice(5, 7)+'.'+date.slice(8, 10))+'</time>';
  }

  function cover(post, first) {
    if (!post.coverImage) return '';
    const original = '/'+String(post.coverImage).replace(/^\/+/, '');
    const thumb = /-450\.webp$/i.test(post.coverThumbnail || '') ? '/'+String(post.coverThumbnail).replace(/^\/+/, '') : '';
    const srcset = thumb ? ' srcset="'+esc(thumb)+' 450w, '+esc(original)+' 900w" sizes="(max-width: 760px) calc(100vw - 62px), 232px"' : '';
    return '<img class="edition-cover" src="'+esc(original)+'"'+srcset+' alt="" width="900" height="1350" draggable="false"'
      +(first ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"')+'>';
  }

  // A two-sentence title reads one sentence to a line. Titles arrive as one
  // string, so they are divided at a sentence end; an abbreviation is not one.
  const ABBREVIATION = /(?:\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|No|vs|Inc|Co|St)|U\.S|U\.K)\.$/;
  function titleParts(title) {
    const parts = [];
    let current = '';
    for (const word of String(title ?? '').trim().split(/\s+/)) {
      current += (current ? ' ' : '') + word;
      if (/[.?!]["”’]?$/.test(word) && !ABBREVIATION.test(current)) { parts.push(current); current = ''; }
    }
    if (current) parts.push(current);
    return parts.length === 2 ? parts : [String(title ?? '').trim()];
  }

  // Featured: the newest Investment Insights and one Research report. When a
  // language has too few of one, the other fills the row. A pinned report
  // still in its days comes first; the row stays five, losing its oldest.
  function featuredPosts(posts, now) {
    const notes = posts.filter(post => post.type === 'note');
    const research = posts.filter(post => post.type === 'research');
    const picked = [...notes.slice(0, FEATURED_NOTES), ...research.slice(0, FEATURED_TOTAL - FEATURED_NOTES)];
    for (const post of [...notes.slice(FEATURED_NOTES), ...research.slice(FEATURED_TOTAL - FEATURED_NOTES)]) {
      if (picked.length >= FEATURED_TOTAL) break;
      picked.push(post);
    }
    const ordinary = posts.filter(post => picked.includes(post));
    const time = new Date(now ?? Date.now()).getTime();
    const pins = PINNED_FEATURED.filter(pin => time < Date.parse(pin.until));
    const pinned = posts.find(post => pins.some(pin => post.id === pin.id || post.translationGroup === pin.id));
    return pinned ? [pinned, ...ordinary.filter(post => post !== pinned)].slice(0, FEATURED_TOTAL) : ordinary;
  }

  function slide(post, index, total, text) {
    const link = esc(href(post));
    const snippet = root.MARKET_LOCALE.editorialBlurb(post);
    return '<article class="front-slide" aria-label="'+(index + 1)+' / '+total+'">'
      +metadata(post, text, true)
      +'<h3><a href="'+link+'">'+titleParts(post.title).map(part => '<span>'+esc(part)+' </span>').join('')+'</a></h3>'
      +'<div class="front-slide-body">'
      +(post.coverImage ? '<a class="front-figure" href="'+link+'" tabindex="-1" aria-hidden="true">'+cover(post, index === 0)+'</a>' : '')
      +'<div class="front-slide-text">'+(snippet ? '<p class="edition-lead-summary">'+esc(snippet)+'</p>' : '')
      +'<a class="edition-read" href="'+link+'">'+text.read+arrow+'</a></div></div></article>';
  }

  function featuredSection(featured, text) {
    if (!featured.length) return '';
    const many = featured.length > 1;
    const controls = many ? '<span class="front-count" data-front-count>1 / '+featured.length+'</span><div class="front-arrows">'
      +'<button type="button" data-front-prev aria-label="'+text.previous+'" disabled>'+svg('M15 5l-7 7 7 7', 16)+'</button>'
      +'<button type="button" data-front-next aria-label="'+text.next+'">'+svg('M9 5l7 7-7 7', 16)+'</button></div>' : '';
    const index = many ? '<div class="front-index">'+featured.map((post, i) => '<button type="button" data-front-go="'+i+'"'+(i === 0 ? ' aria-current="true"' : '')+' aria-label="'+esc(post.title)+'" title="'+esc(post.title)+'"><i>'+String(i + 1).padStart(2, '0')+'</i></button>').join('')+'</div>'
      +'<div class="front-dots" aria-hidden="true">'+featured.map((_, i) => '<i'+(i === 0 ? ' class="on"' : '')+'></i>').join('')+'</div>' : '';
    return '<section class="front-lead" aria-labelledby="front-lead-title">'+head('front-lead-title', text.featured, controls)
      +'<div class="front-track" data-front-track>'+featured.map((post, i) => slide(post, i, featured.length, text)).join('')+'</div>'+index+'</section>';
  }

  function latestSection(groups, counts, lang, text, category) {
    const shown = groups.filter(([, items]) => items.length);
    if (!shown.length) return '';
    const selected = (shown.find(([type]) => type === DEFAULT_TAB) || shown[0])[0];
    const tabs = shown.map(([type]) => '<button type="button" role="tab" id="front-tab-'+type+'" aria-controls="front-panel-'+type+'" data-front-tab="'+type+'" aria-selected="'+(type === selected)+'"'+(type === selected ? '' : ' tabindex="-1"')+'>'+text.short[type]+'</button>').join('');
    const panels = shown.map(([type, items]) => '<div class="front-panel" role="tabpanel" id="front-panel-'+type+'" aria-labelledby="front-tab-'+type+'"'+(type === selected ? '' : ' hidden')+'><ul>'
      +items.map(post => {
        const facts = [shortDate(post, lang), reading(post, text)].filter(Boolean).join(' · ');
        return '<li><a class="edition-list-link" href="'+esc(href(post))+'"><b>'+esc(post.title)+'</b>'+(facts ? '<small>'+facts+'</small>' : '')+'</a></li>';
      }).join('')
      +'</ul><a class="front-more" href="'+category(type)+'">'+text.all(text.short[type], counts[type])+arrow+'</a></div>').join('');
    return '<section class="front-latest" aria-labelledby="front-latest-title">'+head('front-latest-title', text.latest)
      +'<div class="front-tabs" role="tablist" aria-label="'+text.tabs+'">'+tabs+'</div>'+panels+'</section>';
  }

  function dataSection(lang, text) {
    return '<section class="front-data" aria-labelledby="front-data-title"><div class="front-data-inner">'
      +'<h2 id="front-data-title">'+text.data+'<small>'+text.dataNote+'</small></h2>'
      +marketMenu.map(item => '<a href="'+base(lang)+item.path+'">'+svg(item.icon, 22)+'<span><b>'+esc(item[lang][0])+'</b><em>'+esc(item[lang][1])+'</em></span></a>').join('')
      +'</div></section>';
  }

  function weeklySection(post, counts, text, category) {
    if (!post) return '';
    const snippet = root.MARKET_LOCALE.editorialBlurb(post);
    return '<section class="front-weekly" aria-labelledby="front-weekly-title">'
      +head('front-weekly-title', text.weeklyHeading, '<a class="front-more" href="'+category('weekly')+'">'+text.all(text.weekly, counts.weekly)+arrow+'</a>')
      +'<h3><a class="edition-list-link" href="'+esc(href(post))+'">'+esc(post.title)+'</a></h3>'
      +(snippet ? '<p>'+esc(snippet)+'</p>' : '')+metadata(post, text, true)+'</section>';
  }

  function findSection(counts, lang, text, category) {
    return '<section class="front-find" aria-labelledby="front-find-title">'
      +head('front-find-title', text.find, '<a class="front-more" href="#archive-heading">'+text.findMore+arrow+'</a>')
      +'<ul>'+findOrder.filter(type => counts[type]).map(type => '<li><a href="'+category(type)+'">'+text[type]+' <em>'+text.count(counts[type])+'</em></a></li>').join('')
      +'<li><a href="'+base(lang)+'/basics/glossary/">'+text.glossary+' <em aria-hidden="true">→</em></a></li>'
      +'<li><a href="'+category('basics')+'#data-guides">'+text.guides+' <em aria-hidden="true">→</em></a></li>'
      +'</ul></section>';
  }

  function renderGuides(posts, lang) {
    const guides = editionPosts(posts, lang).filter(post => post.type === 'basics' && /\/(?:en-)?basics-data-guide-/.test(href(post)));
    return guides.length ? '<ul class="edition-list guide-list">'+guides.map(post => '<li><a class="edition-list-link" href="'+esc(href(post))+'">'+metadata(post, copy[lang], true)+'<strong>'+esc(post.title)+'</strong></a></li>').join('')+'</ul>' : '';
  }

  // `now` only decides whether a pinned report is still in its days; the
  // server passes its request time, the browser its own clock.
  function renderEdition(input, lang, now) {
    const text = copy[lang];
    const posts = editionPosts(input, lang);
    if (!posts.length) return '';
    const category = type => base(lang)+'/'+paths[type]+'/';
    const counts = {};
    for (const post of posts) counts[post.type] = (counts[post.type] || 0) + 1;
    // A report appears once on the home page: featured ones leave the lists.
    const featured = featuredPosts(posts, now);
    const used = new Set(featured);
    const groups = tabOrder.map(type => [type, posts.filter(post => post.type === type && !used.has(post)).slice(0, LATEST_PER_TAB)]);
    const weekly = posts.find(post => post.type === 'weekly');
    return featuredSection(featured, text)
      +latestSection(groups, counts, lang, text, category)
      +dataSection(lang, text)
      +'<div class="front-below">'+weeklySection(weekly, counts, text, category)+findSection(counts, lang, text, category)+'</div>';
  }

  /* ------------------------------------------------------------ behaviour */

  // The carousel only ever moves when the reader moves it: arrows, the
  // numbered index, a swipe or a mouse drag. It never advances by itself.
  function initCarousel(section) {
    const track = section.querySelector('[data-front-track]');
    const slides = Array.from(track?.children || []);
    if (slides.length < 2) return;
    const previous = section.querySelector('[data-front-prev]');
    const next = section.querySelector('[data-front-next]');
    const count = section.querySelector('[data-front-count]');
    const index = Array.from(section.querySelectorAll('[data-front-go]'));
    const dots = Array.from(section.querySelectorAll('.front-dots i'));
    const step = () => slides[1].offsetLeft - slides[0].offsetLeft || track.clientWidth;
    const current = () => Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / step())));
    const go = target => {
      const n = Math.max(0, Math.min(slides.length - 1, target));
      track.scrollTo({ left: slides[n].offsetLeft - slides[0].offsetLeft, behavior: root.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    const sync = () => {
      const i = current();
      const end = track.scrollLeft >= track.scrollWidth - track.clientWidth - 4;
      if (count) count.textContent = (i + 1)+' / '+slides.length;
      index.forEach((button, n) => { if (n === i) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
      dots.forEach((dot, n) => dot.classList.toggle('on', n === i));
      if (previous) previous.disabled = track.scrollLeft <= 4;
      if (next) next.disabled = end;
    };
    let frame = 0;
    track.addEventListener('scroll', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(sync); }, { passive: true });
    previous?.addEventListener('click', () => go(current() - 1));
    next?.addEventListener('click', () => go(current() + 1));
    index.forEach(button => button.addEventListener('click', () => go(Number(button.dataset.frontGo))));
    // Keyboard focus that lands in an off-screen slide brings it into view.
    slides.forEach((item, n) => item.addEventListener('focusin', () => { if (current() !== n) go(n); }));
    // Mouse drag; touch uses the browser's own scrolling.
    let down = false, moved = false, startX = 0, startLeft = 0;
    track.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      down = true; moved = false; startX = event.clientX; startLeft = track.scrollLeft;
    });
    root.addEventListener('pointermove', event => {
      if (!down) return;
      const dx = event.clientX - startX;
      if (Math.abs(dx) > 5) { moved = true; track.classList.add('dragging'); }
      if (moved) track.scrollLeft = startLeft - dx;
    });
    root.addEventListener('pointerup', () => {
      if (!down) return;
      down = false;
      if (moved) { track.classList.remove('dragging'); go(current()); }
    });
    track.addEventListener('click', event => { if (moved) { event.preventDefault(); moved = false; } }, true);
    track.addEventListener('dragstart', event => event.preventDefault());
    root.addEventListener('resize', sync);
    sync();
  }

  // Featured titles keep one box: two lines on wide screens, three on phones.
  // The line height stays, the type steps down, so the picture and summary
  // start at the same place whatever the title length. What still does not
  // fit ends in an ellipsis.
  const STEPS = [1, .93, .86, .79];
  function fitTitles(section) {
    const titles = section.querySelectorAll('.front-slide h3');
    if (!titles.length || typeof root.matchMedia !== 'function') return;
    const phone = root.matchMedia('(max-width: 760px)').matches;
    const max = phone ? 3 : 2;
    titles.forEach(title => {
      const style = getComputedStyle(title);
      const size = parseFloat(style.getPropertyValue('--t0'));
      const lineHeight = parseFloat(style.getPropertyValue('--tlh'));
      if (!size || !lineHeight) return;
      const spans = Array.from(title.querySelectorAll('span'));
      const lines = () => Math.round(title.scrollHeight / lineHeight);
      title.className = ''; title.style.maxWidth = ''; title.style.height = 'auto'; title.style.maxHeight = 'none';
      let done = false;
      // 1) Wide screens: one sentence to a line, at the two larger sizes only.
      if (!phone && spans.length === 2) {
        title.className = 'by-line';
        for (let step = 0; step < 2 && !done; step++) {
          title.style.setProperty('--ts', (size * STEPS[step])+'px');
          done = spans.every(span => span.offsetWidth <= title.clientWidth);
        }
        if (!done) title.className = '';
      }
      // 2) Running text: step the type down until it fits the box.
      for (let step = 0; step < STEPS.length && !done; step++) {
        title.style.setProperty('--ts', (size * STEPS[step])+'px');
        done = lines() <= max;
      }
      const used = Math.min(max, lines());
      // 3) Still too long: cut it.
      if (!done) title.className = 'clamp';
      // A wide-screen title that ends on one line is narrowed into two even lines.
      if (!phone && used === 1 && title.className === '') {
        const range = document.createRange();
        range.selectNodeContents(title);
        const width = range.getBoundingClientRect().width;
        if (width > title.clientWidth * .5) {
          title.style.maxWidth = Math.ceil(width * .62)+'px';
          if (lines() > 2) title.style.maxWidth = Math.ceil(width * .78)+'px';
        }
      }
      title.style.height = ''; title.style.maxHeight = '';
      // Phones: title and summary share five lines, so every card is the same height.
      title.closest('.front-slide').style.setProperty('--sl', String(Math.max(2, 5 - used)));
    });
  }

  function initTabs(section) {
    const tabs = Array.from(section.querySelectorAll('[role="tab"]'));
    const select = (tab, focus) => {
      tabs.forEach(item => {
        const on = item === tab;
        item.setAttribute('aria-selected', String(on));
        if (on) item.removeAttribute('tabindex'); else item.setAttribute('tabindex', '-1');
        const panel = section.querySelector('#'+item.getAttribute('aria-controls'));
        if (panel) panel.hidden = !on;
      });
      if (focus) tab.focus();
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => select(tab));
      tab.addEventListener('keydown', event => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        select(tabs[(i + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length], true);
      });
    });
  }

  function init(host) {
    if (!host || host.dataset.frontReady || typeof document === 'undefined') return;
    const lead = host.querySelector('.front-lead');
    const latest = host.querySelector('.front-latest');
    if (!lead && !latest) return;
    host.dataset.frontReady = 'true';
    if (latest) initTabs(latest);
    if (!lead) return;
    initCarousel(lead);
    let frame = 0;
    const refit = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => fitTitles(lead)); };
    fitTitles(lead);
    root.addEventListener('resize', refit);
    // The headline face arrives after first paint; measure again once it has.
    if (document.fonts?.ready) document.fonts.ready.then(() => fitTitles(lead));
    document.fonts?.addEventListener?.('loadingdone', refit);
  }

  root.HOME_EDITORIAL = { renderEdition, renderGuides, init, titleParts, marketMenu };
})(typeof window !== 'undefined' ? window : globalThis);
