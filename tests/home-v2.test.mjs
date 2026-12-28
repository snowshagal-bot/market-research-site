import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('homepage presents market context, editorial reports and the archive in reading order', async () => {
  for (const file of ['index.html', 'en/index.html']) {
    const html = await read(file);
    const order = ['class="site-header editorial-header"', 'class="today-strip"', 'id="home-edition"', 'class="section archive-section"', '<footer'].map(token => html.indexOf(token));
    assert.ok(order.every(i => i >= 0), file);
    assert.deepEqual(order, [...order].sort((a, b) => a-b));
    assert.match(html, /<strong>Snowshagal<\/strong>/);
    assert.doesNotMatch(html, /Login|data-carousel|class="brand-hero"/);
    for (const asset of ['editorial-shell.css', 'home-v2.css', 'locale.js', 'site.js']) assert.ok(html.match(new RegExp(asset+'\\?v=[a-f0-9]{10}')), asset);
    assert.match(html, /src="\/data\/market-summary\.js"/);
  }
});

test('homepage removes the retired decorative image preloads', async () => {
  for (const file of ['index.html', 'en/index.html']) {
    assert.doesNotMatch(await read(file), /snowshagal-research-desk(?:-mobile)?\.webp/);
  }
});

test('official Snowshagal owl branding replaces decorative sparkles without changing functional upload marks', async () => {
  const [home, englishHome, market, englishMarket, about, englishAbout, marketScript, marketStyles, adminMarket] = await Promise.all([
    read('index.html'),
    read('en/index.html'),
    read('market/index.html'),
    read('en/market/index.html'),
    read('about/index.html'),
    read('en/about/index.html'),
    read('assets/market-close.js'),
    read('assets/market-close.css'),
    read('admin/market/index.html')
  ]);

  for (const source of [home, englishHome, market, englishMarket, about, englishAbout]) {
    assert.match(source, /src="\/assets\/brand\/snowshagal-owl\.webp"/);
    assert.doesNotMatch(source, /class="brand-mark"|>✦</);
  }

  assert.match(marketScript, /class="market-state-owl" src="\/assets\/brand\/snowshagal-owl\.webp"/);
  assert.doesNotMatch(marketScript, /✦/);
  assert.match(marketStyles, /market-note::after\{content:""[\s\S]*?snowshagal-owl\.webp/);
  assert.doesNotMatch(marketStyles, /content:"✦"/);
  assert.match(adminMarket, /market-json-drop[\s\S]*?>✦<\/span>/);

  const [logoAsset, owlAsset] = await Promise.all([
    stat(new URL('../assets/brand/snowshagal-logo.webp', import.meta.url)),
    stat(new URL('../assets/brand/snowshagal-owl.webp', import.meta.url))
  ]);
  assert.ok(logoAsset.size > 0);
  assert.ok(owlAsset.size > 0);
});

test('desktop and mobile navigation match the approved labels across public hubs', async () => {
  for (const en of [false, true]) {
    const desktop = en ? ['Market','Insights','Research','Basics','Daily &amp; Weekly'] : ['마켓','인사이트','리서치','입문','데일리·위클리'];
    const mobile = en ? ['Home','Market','Insights','Basics'] : ['홈','마켓','인사이트','입문'];
    for (const file of ['index.html', 'market/index.html', 'about/index.html', 'research/index.html']) {
      const source = await read((en ? 'en/' : '')+file);
      for (const [selector, expected] of [['main-nav', desktop], ['mobile-quick-nav', mobile]]) {
        const nav = new RegExp('<nav class="'+selector+'"[^>]*>([\\s\\S]*?)<\\/nav>').exec(source)[1];
        assert.deepEqual([...nav.matchAll(/<span>([^<]+)<\/span><\/a>/g)].map(m => m[1]), expected, file);
      }
    }
  }
});

test('basics is added without replacing notes across public and admin controls', async () => {
  const [html, admin, adminScript, middleware, shell] = await Promise.all([
    read('index.html'),
    read('admin/index.html'),
    read('assets/admin.js'),
    read('functions/_middleware.js'),
    read('assets/report-shell.js')
  ]);
  for (const source of [html, admin, shell]) {
    assert.match(source, /basics/);
    assert.match(source, /시장 입문/);
    assert.match(source, /note/);
    assert.match(source, /투자 인사이트/);
  }
  assert.ok(adminScript.includes('market\\s*basics'));
  assert.ok(adminScript.includes('investing\\s*basics'));
  assert.match(middleware, /active = 'basics'/);
});

test('editorial covers stay legible, and the homepage waits for no animation to display its lead', async () => {
  const [styles, front, renderer] = await Promise.all([read('assets/editorial-shell.css'), read('assets/home-front.css'), read('assets/home-editorial.js')]);
  assert.match(styles, /\.edition-cover\s*\{[^}]*object-fit:\s*contain/);
  // Three columns become one below 1100px.
  assert.match(front, /@media \(max-width: 1099px\)\s*\{\s*\.home-front\s*\{[^}]*display:\s*block/);
  // Just above that, the longer English data-band names size their own columns
  // instead of spilling past six equal ones.
  assert.match(front, /@media \(max-width: 1240px\) and \(min-width: 1100px\) \{[^@]*:lang\(en\) \.front-data-inner \{ grid-template-columns: auto repeat\(6, auto\);/);
  assert.match(renderer, /fetchpriority="high"/);
  // The featured carousel moves only when the reader moves it: no timer of any kind.
  assert.doesNotMatch(renderer, /setInterval|setTimeout|autoplay|data-slide/);
});

test('homepage leaves a mount for the live edition and retains the archive', async () => {
  for (const file of ['index.html', 'en/index.html']) {
    const html = await read(file);
    assert.match(html, /id="home-edition"><\/div>/);
    assert.match(html, /id="report-list"/);
    assert.doesNotMatch(html, /class="intro-copy"|INDEPENDENT ARCHIVE|data-carousel/);
  }
});

test('homepage archive is one full-width list in report-date order, with no side index', async () => {
  const [html, enHtml, script, styles, shell, posts] = await Promise.all([
    read('index.html'),
    read('en/index.html'),
    read('assets/site.js'),
    read('assets/home-v2.css'),
    read('assets/editorial-shell.css'),
    read('data/posts.json').then(JSON.parse)
  ]);
  // The category index beside the list repeated the front page's own
  // category index, so the list has the width to itself.
  for (const page of [html, enHtml]) {
    assert.match(page, /class="archive-layout"/);
    assert.doesNotMatch(page, /archive-index|archive-about|editorial-mission/);
  }
  assert.doesNotMatch(script, /archiveIndex|archive-index/);
  assert.doesNotMatch(styles + shell, /archive-index|archive-about|editorial-mission/);
  assert.match(script, /const subtitle=post\.subtitle\?/);
  assert.match(script, /const filtered=localeApi\?\.sortPosts\(matched\)/);
  assert.doesNotMatch(script, /sortPostsByRegistration\(matched\)/);
  assert.match(script, /archiveOrderLabel\.textContent=messages\.reportOrder/);
  assert.match(html, /id="archive-order-label">리포트 기준일 최신순/);
  assert.match(styles, /\.archive-layout\s*\{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\);/);

  const allowedTypes = new Set(['daily', 'weekly', 'research', 'basics', 'note']);
  assert.ok(Array.isArray(posts));
  assert.ok(posts.every(post => allowedTypes.has(post.type)));
});

test('existing post metadata supports an optional coverImage without snapshotting production state', async () => {
  const posts = JSON.parse(await read('data/posts.json'));
  assert.ok(Array.isArray(posts));
  assert.ok(posts.every(post => typeof post.href === 'string'));
  assert.ok(posts.every(post => !Object.hasOwn(post, 'coverImage') || typeof post.coverImage === 'string'));
});

test('homepage post metadata bypasses stale browser caches now and on later publishes', async () => {
  const [home, englishHome, admin, headers] = await Promise.all([
    read('index.html'),
    read('en/index.html'),
    read('admin/index.html'),
    read('_headers')
  ]);
  assert.match(home, /src="\/data\/posts\.js"/);
  assert.match(englishHome, /src="\/data\/posts\.js"/);
  assert.match(admin, /src="\/data\/posts\.js"/);
  assert.match(headers, /\/data\/posts\.js\s+Cache-Control: no-cache, must-revalidate/);
  assert.match(headers, /\/data\/posts\.json\s+Cache-Control: no-cache, must-revalidate/);
});

test('admin exposes an optional validated cover input', async () => {
  const [html, script] = await Promise.all([read('admin/index.html'), read('assets/admin.js')]);
  assert.match(html, /id="cover-file"/);
  assert.match(html, /image\/jpeg,image\/png,image\/webp/);
  assert.match(script, /4 \* 1024 \* 1024/);
  assert.match(script, /form\.append\('cover'/);
});

test('the mobile bar leaves safe space and does not compete with dialogs', async () => {
  const css = await read('assets/editorial-shell.css');
  assert.match(css, /body\.editorial-shell-page\s*\{[^}]*padding-bottom:[^}]*safe-area-inset-bottom/);
  assert.match(css, /\.editorial-header \.mobile-quick-nav\s*\{[^}]*position:\s*fixed/);
  assert.match(css, /body:has\(dialog\[open\]\) \.editorial-header \.mobile-quick-nav\s*\{ display: none/);
  // Five tabs (Home, Market, Insights, Basics, More) share the bar, each on one line.
  assert.match(css, /\.editorial-header \.mobile-quick-nav :is\(a, summary\)\s*\{[^}]*min-height:\s*58px/);
  assert.match(css, /\.editorial-header \.mobile-quick-nav\s*\{[^}]*grid-template-columns:\s*repeat\(5,/);
  assert.match(css, /\.editorial-header \.mobile-quick-nav :is\(a, summary\)\s*\{[^}]*white-space:\s*nowrap/);
  // The second header row is for tablets. On a phone the bar never wraps, in
  // either language, so the buttons stay beside the brand.
  const folds = [...css.matchAll(/@media ([^{]+)\{[^{}]*\.editorial-bar \{ flex-wrap: wrap;/g)].map(m => m[1].trim());
  assert.deepEqual(folds, ['(min-width: 761px) and (max-width: 1000px)', '(min-width: 761px) and (max-width: 1100px)']);
  assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\n  \.editorial-bar \{ flex-wrap: nowrap;/);
  const notFound = await read('404.html');
  const bar = /<nav class="mobile-quick-nav"[^>]*>([\s\S]*?)<\/nav>/.exec(notFound)[1];
  assert.deepEqual([...bar.slice(0, bar.indexOf('<details')).matchAll(/href="([^"]+)"/g)].map(m => m[1]), ['/', '/market/', '/notes/', '/basics/']);
});

test('homepage presents TODAY market summary strip ahead of the editorial edition', async () => {
  const [home, enHome, homeCss, siteJs, marketData] = await Promise.all([
    read('index.html'),
    read('en/index.html'),
    read('assets/home-v2.css'),
    read('assets/site.js'),
    read('data/market-summary.js')
  ]);

  // 1. Structure in both pages
  for (const page of [home, enHome]) {
    assert.match(page, /<section class="today-strip" aria-labelledby="today-strip-heading">/);
    assert.match(page, /class="today-strip-head"/);
    assert.match(page, /class="today-strip-eyebrow"/);
    assert.match(page, /class="today-strip-tag" id="today-strip-tag">TODAY<\/span>/);
    assert.match(page, /class="today-strip-market-link"/);
    assert.match(page, /class="today-strip-scroll-wrap"/);
    assert.match(page, /id="today-market-grid"/);
    assert.match(page, /class="today-takeaway-row" id="today-takeaway-row" hidden>/);
    // Reading order: heading, today's takeaway, the figures, the way into Market, the source note.
    const order = ['class="today-strip-head"', 'class="today-takeaway-row"', 'id="today-market-grid"', 'class="today-strip-market-link"', 'class="market-source-link"'].map(part => page.indexOf(part));
    assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), order.join(' '));
    // The heading has a place for the basis its date speaks for; empty until a session is painted.
    assert.match(page, /id="today-strip-date">—<\/span>\s*<span class="today-strip-basis" id="today-strip-basis" hidden><\/span>/);
    assert.match(page, /id="today-takeaway-link"/);
    assert.match(page, /id="today-takeaway-text"/);
  }

  // 2. Korean specifics
  assert.match(home, /href="\/market\/"/);
  assert.match(home, /class="today-takeaway-label" id="today-takeaway-label">오늘의 한 줄<\/span>/);
  assert.match(home, /id="today-takeaway-link" href="\/market\/">/);

  // 3. English specifics
  assert.match(enHome, /href="\/en\/market\/"/);
  assert.match(enHome, /class="today-takeaway-label" id="today-takeaway-label">Today's takeaway<\/span>/);
  assert.match(enHome, /id="today-takeaway-link" href="\/en\/market\/">/);

  // 4. 5 core indices in markup and data
  for (const [sym, ko, en] of [['KOSPI', '코스피', 'KOSPI'], ['KOSDAQ', '코스닥', 'KOSDAQ'], ['USD/KRW', '원/달러', 'USD/KRW'], ['US 10Y', '미국 10년물', 'US 10Y'], ['GOLD', '금', 'Gold']]) {
    assert.ok(home.includes('<span class="today-label">'+ko+'</span>'), ko);
    assert.ok(enHome.includes('<span class="today-label">'+en+'</span>'), en);
    assert.match(marketData, new RegExp(`label:\\s*"${sym.replace('/', '\\/')}"`));
  }

  // 5. CSS Desktop & Mobile swipe
  assert.match(homeCss, /\.today-strip\s*\{/);
  assert.match(homeCss, /\.today-strip-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(5,\s*1fr\)/);
  assert.match(homeCss, /\.today-strip-grid\s*\{[\s\S]*?overflow-x:\s*auto/);
  assert.match(homeCss, /\.today-strip-grid\s*\{[\s\S]*?scroll-snap-type:\s*x proximity/);
  assert.match(homeCss, /\.today-strip-scroll-wrap\s*\{[\s\S]*?mask-image:\s*linear-gradient/);

  // 6. JS dynamic renderer
  assert.match(siteJs, /function renderTodayMarket\(\)/);
  assert.match(siteJs, /renderTodayMarket\(\);/);

  // 7. Neutral first paint: the markup carries no past trading session at all.
  //    Values arrive only after /api/market/latest settles.
  for (const page of [home, enHome]) {
    assert.match(page, /id="today-strip-date">\u2014<\/span>/);
    assert.match(page, /id="today-market-grid" role="list" aria-busy="true"/);
    assert.equal((page.match(/<span class="today-value">\u2014<\/span>/g) || []).length, 5);
    assert.equal((page.match(/<span class="today-change pending">\u2014<\/span>/g) || []).length, 5);
    assert.match(page, /id="today-takeaway-text"><\/span>/);
    assert.doesNotMatch(page, /class="today-change (?:up|down)"/);
    assert.doesNotMatch(page, /today-takeaway-link" href="\/reports\//);
  }
  // The values the fallback file holds must not be pre-rendered anywhere.
  const summary = JSON.parse(marketData.slice(marketData.indexOf('{'), marketData.lastIndexOf('}') + 1)
    .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":'));
  for (const item of summary.items) {
    assert.doesNotMatch(home, new RegExp(item.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.doesNotMatch(enHome, new RegExp(item.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.doesNotMatch(home, new RegExp(summary.takeaway.ko.slice(0, 12)));
  assert.doesNotMatch(enHome, new RegExp(summary.takeaway.en.slice(0, 20)));
  assert.doesNotMatch(home, new RegExp(summary.dateDisplay.ko));
  assert.doesNotMatch(enHome, new RegExp(summary.dateDisplay.en));
});

// 2026-11-12: the English "Investment Insights" / "Market Basics" broke onto
// two lines at every desktop width, and the Korean labels broke mid-word
// between 961 and ~1090px. The rule lives in brand.css because it is the one
// header stylesheet every public page loads.
test('header navigation labels stay on one line, on every page with the header', async () => {
  const brand = await read('assets/brand.css');
  assert.match(brand, /\.header-row \.main-nav a \{\s*white-space: nowrap;\s*\}/);
  // English tightens in steps; Korean tightens where it used to break.
  const englishSteps = [...brand.matchAll(/@media \(max-width: (\d+px)\)[^{]*\{([\s\S]*?)\n\}/g)]
    .filter(([, , block]) => block.includes(':lang(en) .header-row .main-nav {'))
    .map(([, width]) => width);
  assert.deepEqual(englishSteps, ['1180px', '1080px', '960px', '860px']);
  assert.match(brand, /@media \(max-width: 1100px\) and \(min-width: 961px\) \{\s*\.header-row \.main-nav \{\s*gap: 6px;\s*font-size: 13px;/);
  // Pages without ui-polish.css get its 761–960px header compaction from brand.css.
  assert.match(brand, /:is\(\.calendar-page, \.disclosures-page, \.market-close-page\) \.brand-copy small \{\s*display: none;/);
  for (const page of ['index.html', 'en/index.html', 'daily/index.html', 'calendar/index.html', 'en/calendar/index.html',
    'disclosures/index.html', 'en/disclosures/index.html', 'market/index.html', 'en/market/index.html', 'about/index.html']) {
    assert.match(await read(page), /<link rel="stylesheet" href="\/assets\/brand\.css\?v=[a-z0-9]+">/, page);
  }
});

test('archive read labels remain on one line in the home and category report rows', async () => {
  const [site, home, category] = await Promise.all([
    read('assets/site.css'), read('assets/home-v2.css'), read('assets/category-landing.css')
  ]);
  assert.match(site, /\.report-item\{[^}]*grid-template-columns:130px minmax\(0,1fr\) max-content/);
  for (const stylesheet of [site, home, category]) {
    assert.match(stylesheet, /\.report-read-label\s*\{[^}]*white-space:\s*nowrap/);
  }
});
