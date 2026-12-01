import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

async function marketRuntime(lang = 'ko') {
  const script = await read('assets/market-close.js');
  const document = {
    documentElement: { dataset: { siteLang: lang } },
    body: { dataset: {} },
    readyState: 'loading',
    addEventListener() {},
    getElementById() { return null; }
  };
  const window = {};
  const context = vm.createContext({ window, document, location: { hostname: 'localhost' }, Intl, Date, Set, console });
  if (lang === 'en') vm.runInContext(await read('assets/market-company-data.js'), context);
  vm.runInContext(await read('assets/market-ui.js'), context);
  vm.runInContext(script, context);
  return window.MARKET_CLOSE;
}

test('authoritative Market Close contract copies remain internally consistent', async () => {
  const [contract, schemaText, exampleText] = await Promise.all([
    read('contracts/market_close/MARKET_DATA_CONTRACT.md'),
    read('contracts/market_close/market_close.schema.json'),
    read('contracts/market_close/market_close.example.json')
  ]);
  const schema = JSON.parse(schemaText);
  const example = JSON.parse(exampleText);
  assert.equal(example.meta.schema_version, '1.1.0');
  assert.equal(example.meta.status, 'final');
  assert.equal(example.validation.passed, true);
  assert.deepEqual(example.validation.errors, []);
  assert.deepEqual(schema.properties.meta.properties.schema_version.enum, ['1.0.1', '1.1.0', '1.2.0']);
  assert.equal(example.krx_groups.sectors.length, 46);
  assert.equal(example.krx_groups.themes.length, 39);
  assert.match(contract, /schema_version/);
});

test('KO and EN Market pages use only the public latest API at runtime', async () => {
  const [ko, en] = await Promise.all([read('market/index.html'), read('en/market/index.html')]);
  for (const page of [ko, en]) {
    assert.match(page, /data-market-source="\/api\/market\/latest"/);
    assert.doesNotMatch(page, /data-market-source="[^\"]*example\.json"/);
    assert.match(page, /data-market-preview-fixture="\/contracts\/market_close\/market_close\.example\.json"/);
    assert.match(page, /src="\/assets\/market-close\.js/);
    assert.match(page, /href="\/assets\/market-close\.css/);
    assert.match(page, /href="\/about\/">소개<\/a>|href="\/en\/about\/">About<\/a>/);
    assert.doesNotMatch(page, /LME|chart\.js|highcharts|plotly/i);
  }
  assert.match(ko, /href="\/market\/" aria-current="page">[\s\S]*?<span>마켓<\/span><\/a>/);
  assert.match(en, /href="\/en\/market\/" aria-current="page">[\s\S]*?<span>Market<\/span><\/a>/);
});

test('Market renderer distinguishes loading, empty, and retryable error states', async () => {
  const [ko, en, script] = await Promise.all([read('market/index.html'), read('en/market/index.html'), read('assets/market-close.js')]);
  assert.match(ko, /id="market-close-root"/);
  assert.match(ko, /class="mk-head"/);
  assert.match(ko, /id="market-dashboard-view"/);
  assert.match(en, /id="market-close-root"/);
  assert.match(en, /class="mk-head"/);
  assert.match(en, /id="market-dashboard-view"/);
  assert.match(script, /response\.status === 404/);
  assert.match(script, /function renderEmpty/);
  assert.match(script, /class="market-retry"/);
  assert.match(script, /data-market-action="retry"/);
  assert.match(script, /pages\\\.dev/);
  assert.match(script, /localhost\|127\\\.0\\\.0\\\.1/);
  assert.match(script, /market-preview-notice/);
  assert.doesNotMatch(script, /snowshagal\.com.*example\.json/);
});

test('Market pages deliver substantive initial HTML for search engines and avoid soft 404 thin-page states', async () => {
  const [ko, en] = await Promise.all([read('market/index.html'), read('en/market/index.html')]);

  // KO Substantive Content Checks
  assert.match(ko, /<h1[^>]*>오늘 한국 증시 마감<\/h1>/);
  assert.match(ko, /한국 증시 마감 기록/);
  assert.match(ko, /코스피·코스닥 종가와 투자자 수급/);
  assert.match(ko, /15:30 KST 마감 기준/);
  assert.match(ko, /<span>01<\/span>\s*주요 지수/);
  assert.match(ko, /<span>02<\/span>\s*금리 · 환율 · 변동성/);
  assert.match(ko, /<span>04<\/span>\s*Snowshagal Market Close 제공 데이터 안내/);
  assert.match(ko, /<span>05<\/span>\s*시장 리서치 &amp; 심층 리포트 둘러보기/);
  assert.match(ko, /href="\/daily\/"/);
  assert.match(ko, /href="\/weekly\/"/);
  assert.match(ko, /href="\/research\/"/);
  assert.match(ko, /숫자 너머의 의미를 해석합니다\./);

  // EN Substantive Content Checks
  assert.match(en, /<h1[^>]*>Korea Market Close Today<\/h1>/);
  assert.match(en, /Korea market close archive/);
  assert.match(en, /KOSPI and KOSDAQ closes, investor flows/);
  assert.match(en, /15:30 KST official close/);
  assert.match(en, /<span>01<\/span>\s*Major Indices/);
  assert.match(en, /<span>02<\/span>\s*Rates · FX · Volatility/);
  assert.match(en, /<span>04<\/span>\s*Snowshagal Market Close Coverage &amp; Methodology/);
  assert.match(en, /<span>05<\/span>\s*Featured Research &amp; Daily Market Reports/);
  assert.match(en, /href="\/en\/daily\/"/);
  assert.match(en, /href="\/en\/weekly\/"/);
  assert.match(en, /href="\/en\/research\/"/);
  assert.match(en, /We interpret the meaning beyond the numbers\./);

  // Avoid thin/empty-loading sole content in <main>
  const koMain = ko.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || '';
  const enMain = en.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || '';
  const stripTags = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const koText = stripTags(koMain);
  const enText = stripTags(enMain);
  assert.ok(koText.length >= 300, `KO meaningful main text should be non-trivial: ${koText.length} chars`);
  assert.ok(enText.length >= 300, `EN meaningful main text should be non-trivial: ${enText.length} chars`);
  assert.doesNotMatch(koMain, /^\s*<section class="market-loading"[\s\S]*?<\/section>\s*$/);
  assert.doesNotMatch(enMain, /^\s*<section class="market-loading"[\s\S]*?<\/section>\s*$/);
});

test('Market renderer covers every contract section without inventing an intraday chart', async () => {
  const script = await read('assets/market-close.js');
  for (const token of ['indices', 'rates_fx_volatility', 'commodities_crypto', 'krx_investor_trading', 'recent_5d_flows', 'market_breadth', 'program_basis', 'market_internals', 'short_selling', 'market_cap_top10']) {
    assert.match(script, new RegExp(token));
  }
  assert.match(script, /ratioPct/);
  assert.match(script, /value \* 1e9/);
  assert.match(script, /data_state === 'intraday'/);
  assert.match(script, /const FIXING_CODES = \['USDKRW', 'JPYKRW', 'CNYKRW', 'EURKRW'\]/);
  assert.doesNotMatch(script, /LME|canvas|getContext|chart\.js|highcharts|plotly/i);
});

test('KRX flow values keep the Contract KRW billion unit', async () => {
  const [ko, en] = await Promise.all([marketRuntime('ko'), marketRuntime('en')]);
  assert.equal(ko.format.flow(-3676), '−3.68조원');
  assert.equal(ko.format.flow(242), '+2,420억원');
  assert.equal(ko.format.flow(25), '+250억원');
  assert.equal(ko.format.flow(-118), '−1,180억원');
  assert.equal(en.format.flow(-3676), 'KRW −3.68tn');
  assert.equal(en.format.flow(242), 'KRW +242bn');
  assert.equal(en.format.flow(25), 'KRW +25bn');
});

test('FX shows its 15:30 fixing only, and US10Y basis-point changes render without mixing value bases', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  for (const lang of ['ko', 'en']) {
    const runtime = await marketRuntime(lang);
    const target = { innerHTML: '' };
    runtime.render(data, target);
    const row = code => target.innerHTML.slice(target.innerHTML.indexOf(`data-code="${code}"`), target.innerHTML.indexOf('</tr>', target.innerHTML.indexOf(`data-code="${code}"`)));
    // Hana Bank's posted rate is the figure and its basis; the record's other reading
    // (`current`, read at capture without a time of its own) is not shown as "현재".
    // The move is the record's own here; the API normalizes it (tests/market-krw-pairs.test.mjs).
    assert.match(row('USDKRW'), lang === 'ko' ? /하나은행 고시[\s\S]*1,372\.50원[\s\S]*▼ 7\.95/ : /Hana Bank rate[\s\S]*₩1,372\.50[\s\S]*▼ 7\.95/);
    assert.match(row('JPYKRW'), lang === 'ko' ? /하나은행 고시[\s\S]*860\.64원[\s\S]*▼ 7\.99/ : /Hana Bank rate[\s\S]*₩860\.64[\s\S]*▼ 7\.99/);
    for (const code of ['USDKRW', 'JPYKRW']) {
      assert.doesNotMatch(row(code), lang === 'ko' ? /현재|장중|mk-fixing/ : /Latest|Intraday|mk-fixing/, `${lang} ${code}`);
    }
    assert.doesNotMatch(target.innerHTML, /1,372\.65|858\.40/);
    assert.match(target.innerHTML, /4\.672%[\s\S]*▲ 0\.8bp/);
    assert.doesNotMatch(target.innerHTML, /4\.6bp[\s\S]{0,40}\(-0\.97%\)/);
  }
});

test('program net buys carry an explicit sign like the investor flow tables', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  data.program_basis.program_trading['차익'].net_buy_won = 27664238323;
  data.program_basis.program_trading['비차익'].net_buy_won = -1186100200573;
  data.program_basis.program_trading['전체'].net_buy_won = 0;
  // The total is the stat's value; arbitrage and non-arbitrage are its sub-line.
  for (const [lang, rows] of [
    ['ko', ['<span><a class="mk-term" href="/basics/glossary/#term-프로그램-매매">프로그램 순매수</a></span><strong class="neutral">0원</strong>', '<small>차익 +277억원 · 비차익 −1.19조원</small>']],
    ['en', ['<span><a class="mk-term" href="/en/basics/glossary/#term-program-trading">Program net buy</a></span><strong class="neutral">KRW 0</strong>', '<small>Arbitrage KRW +27.7bn · Non-arbitrage KRW −1.19tn</small>']]
  ]) {
    const runtime = await marketRuntime(lang);
    const target = { innerHTML: '' };
    runtime.render(data, target);
    const program = target.innerHTML.slice(target.innerHTML.indexOf('class="mk-stats"'), target.innerHTML.indexOf('class="mk-details"'));
    for (const row of rows) assert.ok(program.includes(row), `${lang}: ${row}`);
    assert.doesNotMatch(program, /-\d/, `${lang}: no ASCII hyphen as a minus sign`);
  }
});

test('the English page shows the basis, sources and short-ratio scope in English', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  data.program_basis.basis.future_name = '선물(2612)';
  data.indices.KOSPI.source = 'Npay 지수 실시간 · 정규장 스냅샷 15:31~15:39 · 최신 2개 동일';
  data.rates_fx_volatility.USDKRW.source = '네이버 금융 하나은행 15:30 회차별 매매기준율 + Yahoo 현재가 · KRW=X';
  for (const [state, label] of [['백워데이션', 'Backwardation'], ['콘탱고', 'Contango'], ['중립', 'Flat']]) {
    data.program_basis.basis.market_state = state;
    const en = await marketRuntime('en');
    const target = { innerHTML: '' };
    en.render(data, target);
    const html = target.innerHTML;
    assert.match(html, new RegExp(`<span class="state-chip">${label}</span>`));
    assert.match(html, /<span>Futures \(2612\)<\/span>/);
    assert.match(html, /Sources: KRX, Naver Pay index quotes, Naver Finance daily index, .*Hana Bank posted rate \(Naver Finance\)/);
    assert.match(html, /Value ratio is against KRX\+NXT combined regular-session turnover\./);
    const stats = html.slice(html.indexOf('class="mk-stats"'), html.indexOf('class="mk-details"'));
    assert.ok(stats.includes('Basis'), 'the basis stat is in the stats card');
    assert.doesNotMatch(stats, /[ㄱ-ㆎ가-힣]/);
    assert.doesNotMatch(html.slice(html.indexOf('market-data-note')), /[ㄱ-ㆎ가-힣]/);
  }
  const ko = await marketRuntime('ko');
  const target = { innerHTML: '' };
  ko.render(data, target);
  assert.match(target.innerHTML, /<span>선물\(2612\)<\/span>/);
  assert.match(target.innerHTML, /<span class="state-chip">중립<\/span>/);
  assert.match(target.innerHTML, /데이터 출처: KRX 한국거래소, Npay 지수 실시간/);
  assert.match(target.innerHTML, /거래대금 비중은 KRX\+NXT 합산 정규시장 거래대금 대비입니다\./);
  // No scope note when the summary does not say it includes NXT.
  for (const key of ['KOSPI', 'KOSDAQ']) delete data.short_selling.market_summary[key].coverage_scope;
  const plain = { innerHTML: '' };
  ko.render(data, plain);
  assert.doesNotMatch(plain.innerHTML, /KRX\+NXT 합산 정규시장 거래대금 대비/);
});

test('existing brands are preserved only for verified security identities', async () => {
  const en = await marketRuntime('en');
  for (const [ticker, name, label] of [
    ['068270', '셀트리온', 'Celltrion'], ['012450', '한화에어로스페이스', 'Hanwha Aerospace'],
    ['034020', '두산에너빌리티', 'Doosan Enerbility'], ['042660', '한화오션', 'Hanwha Ocean'],
    ['055550', '신한지주', 'Shinhan Financial Group'], ['329180', 'HD현대중공업', 'HD Hyundai Heavy Industries']
  ]) {
    assert.equal(en.companyName({ ticker, name }), label);
    assert.equal(en.companyName({ ticker, name: '다른기업' }), ticker);
  }
});

test('flow concentration renders TOP1 and TOP5 together', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  const runtime = await marketRuntime('en');
  const target = { innerHTML: '' };
  runtime.render(data, target);
  assert.match(target.innerHTML, /TOP1 20\.6% · TOP5 38\.4%/);
  assert.match(target.innerHTML, /TOP1 31\.2% · TOP5 72\.5%/);
});

test('flow concentration without a regular-session value shows an explicit unavailable note', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  data.market_internals.concentration = {};
  for (const [lang, note] of [['ko', /정규장 기준 값 없음/], ['en', /No regular-session value/]]) {
    const runtime = await marketRuntime(lang);
    const target = { innerHTML: '' };
    runtime.render(data, target);
    assert.match(target.innerHTML, note);
    assert.doesNotMatch(target.innerHTML, /TOP1 --/);
  }
});

test('unavailable regular-session short-selling and investor subfields never render as zero', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  for (const market of ['KOSPI', 'KOSDAQ']) {
    const summary = data.short_selling.market_summary[market];
    Object.assign(summary, { total_volume: null, total_value_won: null, short_volume_ratio: null, short_value_ratio: null });
    for (const investor of Object.values(data.krx_investor_trading.markets[market].investors)) Object.assign(investor, { sell: null, buy: null });
  }
  for (const row of data.short_selling.top5_by_value) Object.assign(row, { total_volume: null, total_value_won: null, short_volume_ratio: null, short_value_ratio: null });
  data.short_selling.top5_by_ratio = [];
  for (const [lang, note] of [['ko', /정규장 기준 값 없음/], ['en', /No regular-session value/]]) {
    const runtime = await marketRuntime(lang);
    const target = { innerHTML: '' };
    runtime.render(data, target);
    // The short-selling stats and their top-5 lists sit in the stats card, before the top-10 card.
    const shortSection = target.innerHTML.slice(target.innerHTML.indexOf('class="mk-stats"'), target.innerHTML.indexOf('mk-top-card'));
    assert.ok(shortSection.length > 0);
    assert.match(shortSection, note);
    assert.doesNotMatch(shortSection, /(^|[^\d.])0(\.0)?%/);
    assert.match(shortSection, /--/);
  }
});

test('English company resolver covers every fixture ticker and never leaks Korean company names', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  const en = await marketRuntime('en');
  const expected = new Map([
    ['005930', 'Samsung Electronics'], ['000660', 'SK hynix'], ['005935', 'Samsung Electronics Pref.'], ['402340', 'SK Square'],
    ['009150', 'Samsung Electro-Mechanics'], ['005380', 'Hyundai Motor'], ['373220', 'LG Energy Solution'], ['207940', 'Samsung Biologics'],
    ['028260', 'Samsung C&T'], ['105560', 'KB Financial Group'], ['042700', 'Hanmi Semiconductor'], ['047810', 'Korea Aerospace Industries'],
    ['095570', 'AJ Networks'], ['095340', 'ISC'], ['013890', 'Zinus'], ['035420', 'NAVER'],
    ['012750', 'S-1 CORPORATION'], ['032830', 'Samsung Life Insurance co., Ltd'], ['056190', 'SFA'], ['330590', 'LOTTE REIT Co., Ltd.']
  ]);
  const companies = [
    ...data.market_cap_top10,
    ...data.short_selling.top5_by_value,
    ...data.short_selling.top5_by_ratio,
    ...Object.values(data.market_internals.concentration).flatMap(side => Object.values(side))
  ];
  for (const item of companies) {
    const ticker = item.ticker || item.top_ticker;
    assert.equal(en.companyName(item), expected.get(ticker), `missing English company name for ${ticker}`);
    assert.doesNotMatch(en.companyName(item), /[\u3131-\u318e\uac00-\ud7a3]/);
  }
  assert.equal(en.companyName({ ticker: '123456', name: '미등록회사' }), '123456');
  assert.equal(en.companyName({ ticker: '097955', name: 'CJ제일제당 우' }), '097955');
  assert.equal(en.companyName({ ticker: '123456', name: 'KRX Example ETF' }), 'KRX Example ETF');
  assert.equal(en.companyName({ ticker: '381970', name: '케이카' }), '381970');
  assert.equal(en.companyName({ ticker: '381970', name: 'KG모빌리티플랫폼' }), 'KG Mobility Platform Co., Ltd.');
  assert.equal(en.companyName({ ticker: '0175C0', name: '유캐스트' }), 'EUCAST Co., LTD');
});

test('Market layout explicitly supports dark mode and compact mobile widths, without the retired mountain hero', async () => {
  const [css, koPage, enPage] = await Promise.all([
    read('assets/market-close.css'),
    read('market/index.html'),
    read('en/market/index.html')
  ]);
  assert.match(css, /html\[data-theme="dark"\] \.market-close-page/);
  assert.match(css, /@media\(max-width:430px\)/);
  assert.match(css, /@media\(max-width:360px\)/);
  assert.match(css, /body\.market-close-page:has\(\.market-loading\)>\.footer\{visibility:hidden\}/);
  // The mountain hero was retired in the redesign; its rules and files are gone.
  assert.doesNotMatch(css, /market-mountain|market-close-mountain/);
  for (const page of [koPage, enPage]) {
    // No page draws the mountain hero since the redesign, so the shell must not spend a request preloading it.
    assert.doesNotMatch(page, /market-close-mountain/);
  }
  for (const name of ['market-close-mountain.webp', 'market-close-mountain-mobile.webp', 'market-close-mountain.png']) {
    await assert.rejects(stat(new URL(`../assets/${name}`, import.meta.url)), { code: 'ENOENT' });
  }
});

test('locale switch preserves Market routes and date query parameters', async () => {
  const localeScript = await read('assets/locale.js');
  const window = {};
  const context = vm.createContext({ window, Intl, Date, Set, URLSearchParams });
  vm.runInContext(localeScript, context);
  const localeApi = window.MARKET_LOCALE;

  assert.equal(localeApi.pageLanguagePath('/market/', 'en', ''), '/en/market/');
  assert.equal(localeApi.pageLanguagePath('/en/market/', 'ko', ''), '/market/');
  assert.equal(localeApi.pageLanguagePath('/market/', 'en', '?date=2026-08-27'), '/en/market/?date=2026-08-27');
  assert.equal(localeApi.pageLanguagePath('/en/market/', 'ko', '?date=2026-08-27'), '/market/?date=2026-08-27');
  // Session pages and the archive switch language at the same address.
  assert.equal(localeApi.pageLanguagePath('/market/2026-10-28/', 'en', ''), '/en/market/2026-10-28/');
  assert.equal(localeApi.pageLanguagePath('/en/market/2026-10-28/', 'ko', ''), '/market/2026-10-28/');
  assert.equal(localeApi.pageLanguagePath('/market/archive/', 'en', ''), '/en/market/archive/');
  assert.equal(localeApi.pageLanguagePath('/en/market/archive/', 'ko', ''), '/market/archive/');
  assert.equal(localeApi.pageLanguagePath('/market/sectors/', 'en', ''), '/en/market/sectors/');
  assert.equal(localeApi.pageLanguagePath('/basics/glossary/', 'en', ''), '/en/basics/glossary/');
  assert.equal(localeApi.pageLanguagePath('/en/basics/glossary/', 'ko', ''), '/basics/glossary/');
});

test('Market History UI renders navigation strip, previous/next trading days, and calendar drawer', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  const runtime = await marketRuntime('ko');
  runtime.state.dates = ['2026-08-28', '2026-08-27', '2026-08-26'];
  runtime.state.latestDate = '2026-08-28';
  runtime.state.earliestDate = '2026-08-26';

  const target = { innerHTML: '', addEventListener() {} };
  runtime.render(data, target);

  assert.match(target.innerHTML, /class="mk-datebar market-history-strip"/);
  assert.match(target.innerHTML, /data-market-action="today"/);
  assert.match(target.innerHTML, /data-market-action="toggle-calendar"/);
  assert.match(target.innerHTML, /class="market-calendar-drawer"/);
  assert.match(target.innerHTML, /class="market-calendar-panel"/);
  assert.match(target.innerHTML, /class="market-cal-weekday"/);
  assert.match(target.innerHTML, /data-target-date="2026-08-27"/);
});

test('findExactDaily strictly matches post.reportDate and locale with zero fallback to latest daily', async () => {
  const script = await read('assets/market-close.js');
  const mockPosts = [
    { type: 'daily', reportDate: '2026-08-28', lang: 'ko', href: 'reports/daily-0828.html', title: '8/28 Daily KO' },
    { type: 'daily', reportDate: '2026-08-28', lang: 'en', href: 'reports/en/daily-0828.html', title: '8/28 Daily EN' },
    { type: 'daily', reportDate: '2026-08-26', lang: 'ko', href: 'reports/daily-0826.html', title: '8/26 Daily KO' }
  ];

  const window = { RESEARCH_POSTS: mockPosts };
  const document = {
    documentElement: { dataset: { siteLang: 'ko' } },
    body: { dataset: {} },
    readyState: 'loading',
    addEventListener() {},
    getElementById() { return null; }
  };
  const context = vm.createContext({ window, document, location: { hostname: 'localhost' }, Intl, Date, Set, console });
  vm.runInContext(script, context);
  const runtime = window.MARKET_CLOSE;

  // 1. Exact match on 2026-08-28
  const daily0828 = runtime.findExactDaily('2026-08-28');
  assert.ok(daily0828);
  assert.equal(daily0828.reportDate, '2026-08-28');
  assert.equal(daily0828.lang, 'ko');

  // 2. Exact match on 2026-08-26
  const daily0826 = runtime.findExactDaily('2026-08-26');
  assert.ok(daily0826);
  assert.equal(daily0826.reportDate, '2026-08-26');

  // 3. No match on 2026-08-27 -> MUST be null, NEVER fallback to 0828
  const daily0827 = runtime.findExactDaily('2026-08-27');
  assert.equal(daily0827, null, 'Must NOT fallback to latest daily when date is missing');

  // 4. Render CTA behavior on historical date with vs without Daily
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  runtime.state.latestDate = '2026-08-28';

  // Render on 2026-08-26 (historical date with matching daily)
  const d26 = JSON.parse(JSON.stringify(data));
  d26.meta.market_date = '2026-08-26';
  const targetWithDaily = { innerHTML: '', addEventListener() {} };
  runtime.render(d26, targetWithDaily);
  assert.match(targetWithDaily.innerHTML, /이날의 데일리 리포트 보기/);
  assert.match(targetWithDaily.innerHTML, /href="https:\/\/snowshagal\.com\/reports\/daily-0826"/);

  // Render on 2026-08-27 (historical date without matching daily)
  const d27 = JSON.parse(JSON.stringify(data));
  d27.meta.market_date = '2026-08-27';
  const targetWithoutDaily = { innerHTML: '', addEventListener() {} };
  runtime.render(d27, targetWithoutDaily);
  assert.match(targetWithoutDaily.innerHTML, /이날 발행된 데일리 리포트가 없습니다\./);
  assert.doesNotMatch(targetWithoutDaily.innerHTML, /reports\/daily-0828\.html/);
});

test('public pages keep mobile navigation elements outside the masthead', async () => {
  function extractDivContent(html, pattern) {
    const match = html.match(pattern);
    if (!match) return null;
    const startIdx = match.index + match[0].length;
    let depth = 1;
    let cursor = startIdx;
    while (depth > 0 && cursor < html.length) {
      const nextOpen = html.indexOf('<div', cursor);
      const nextClose = html.indexOf('</div>', cursor);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        cursor = nextOpen + 4;
      } else {
        depth--;
        if (depth === 0) return html.slice(startIdx, nextClose);
        cursor = nextClose + 6;
      }
    }
    return null;
  }

  const pages = [
    'index.html',
    'en/index.html',
    'about/index.html',
    'en/about/index.html',
    'market/index.html',
    'en/market/index.html'
  ];

  for (const pagePath of pages) {
    const html = await read(pagePath);
    const headerRow = extractDivContent(html, /<div[^>]*class="[^"]*editorial-masthead[^"]*"[^>]*>/);
    assert.ok(headerRow, `editorial-masthead not found in ${pagePath}`);
    assert.doesNotMatch(
      headerRow,
      /class="[^"]*mobile-quick-nav[^"]*"/,
      `mobile-quick-nav is improperly nested inside editorial-masthead in ${pagePath}`
    );
    assert.doesNotMatch(
      headerRow,
      /class="[^"]*mobile-nav[^"]*"/,
      `mobile-nav is improperly nested inside editorial-masthead in ${pagePath}`
    );
  }
});

test('retry click triggers init/load exactly once without duplicate calls', async () => {
  const script = await read('assets/market-close.js');
  let fetchCount = 0;
  const mockFetch = async (url) => {
    // The session's KOFIA yields and market funds and the trend lines are optional reads beside each load, not part of the init sequence.
    if (!url.includes('/api/market/rates/') && !url.includes('/api/market/funds/') && !url.includes('/api/market/trend')) fetchCount++;
    if (url.includes('/api/market/dates')) {
      return { ok: true, json: async () => ({ dates: ['2026-08-28'], latest: '2026-08-28', earliest: '2026-08-28' }) };
    }
    return { ok: true, json: async () => JSON.parse(await read('contracts/market_close/market_close.example.json')) };
  };

  let rootClickListener = null;
  const rootElement = {
    id: 'market-close-root',
    innerHTML: '',
    addEventListener(event, handler) {
      if (event === 'click') rootClickListener = handler;
    },
    removeEventListener() {}
  };

  const document = {
    documentElement: { dataset: { siteLang: 'ko' } },
    body: { dataset: {} },
    readyState: 'complete',
    getElementById(id) {
      if (id === 'market-close-root') return rootElement;
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener() {}
  };

  const windowListeners = new Map();
  const window = {
    addEventListener(type, listener) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      if (windowListeners.has(type)) windowListeners.get(type).delete(listener);
    }
  };

  const context = vm.createContext({
    window,
    document,
    location: { pathname: '/market/', search: '', hostname: 'localhost' },
    fetch: mockFetch,
    Intl,
    Date,
    Set,
    URLSearchParams,
    console
  });
  vm.runInContext(script, context);
  const runtime = window.MARKET_CLOSE;
  await runtime.init();

  assert.ok(rootClickListener, 'click listener should be bound to root');
  const initialFetches = fetchCount;

  // Simulate clicking retry
  const retryEvent = {
    target: {
      closest(sel) {
        if (sel === '[data-market-action]') return { dataset: { marketAction: 'retry' } };
        return null;
      }
    }
  };

  await rootClickListener(retryEvent);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(fetchCount - initialFetches, 2, 'Retry click should trigger exactly 1 init sequence (dates + latest)');
});

test('repeated retries do not accumulate popstate listeners and popstate triggers load exactly once', async () => {
  const script = await read('assets/market-close.js');
  let fetchCount = 0;
  const mockFetch = async (url) => {
    // The session's KOFIA yields and market funds and the trend lines are optional reads beside each load, not part of the init sequence.
    if (!url.includes('/api/market/rates/') && !url.includes('/api/market/funds/') && !url.includes('/api/market/trend')) fetchCount++;
    if (url.includes('/api/market/dates')) {
      return { ok: true, json: async () => ({ dates: ['2026-08-28'], latest: '2026-08-28', earliest: '2026-08-28' }) };
    }
    return { ok: true, json: async () => JSON.parse(await read('contracts/market_close/market_close.example.json')) };
  };

  let rootClickListener = null;
  const rootElement = {
    id: 'market-close-root',
    innerHTML: '',
    addEventListener(event, handler) {
      if (event === 'click') rootClickListener = handler;
    },
    removeEventListener() {}
  };

  const document = {
    documentElement: { dataset: { siteLang: 'ko' } },
    body: { dataset: {} },
    readyState: 'complete',
    getElementById(id) {
      if (id === 'market-close-root') return rootElement;
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener() {}
  };

  const windowListeners = new Map();
  const window = {
    addEventListener(type, listener) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      if (windowListeners.has(type)) windowListeners.get(type).delete(listener);
    }
  };

  const location = { pathname: '/market/', search: '', hostname: 'localhost' };
  const context = vm.createContext({
    window,
    document,
    location,
    fetch: mockFetch,
    Intl,
    Date,
    Set,
    URLSearchParams,
    console
  });
  vm.runInContext(script, context);
  const runtime = window.MARKET_CLOSE;

  // Call init 5 times (simulating 5 repeated retries)
  for (let i = 0; i < 5; i++) {
    await runtime.init();
  }

  // Exactly 1 popstate listener registered
  const popstateListeners = windowListeners.get('popstate') || new Set();
  assert.equal(popstateListeners.size, 1, 'Exactly one popstate listener must remain registered');

  // Trigger popstate event once
  const fetchesBeforePopstate = fetchCount;
  location.search = '?date=2026-08-27';
  for (const listener of popstateListeners) {
    listener();
  }
  await new Promise(r => setImmediate(r));

  // Exactly 1 loadAndRender triggered (1 fetch for /api/market/date?date=2026-08-27)
  assert.equal(fetchCount - fetchesBeforePopstate, 1, 'Popstate must trigger exactly 1 load call without duplicate execution');
});

test('URL state parsing prioritizes date over view and handles invalid combinations', async () => {
  const script = await read('assets/market-close.js');

  function parseFor(search) {
    const window = {};
    const context = vm.createContext({
      window,
      document: { documentElement: { dataset: { siteLang: 'ko' } }, body: { dataset: {} }, readyState: 'loading', addEventListener() {}, getElementById() { return null; } },
      location: { search, pathname: '/market/' },
      Intl, Date, Set, URLSearchParams, console
    });
    vm.runInContext(script, context);
    const res = window.MARKET_CLOSE.parseUrlState();
    return { mode: res.mode, date: res.date, view: res.view };
  }

  assert.deepEqual(parseFor(''), { mode: 'today', date: null, view: null });
  assert.deepEqual(parseFor('?view=1w'), { mode: '1w', date: null, view: '1w' });
  assert.deepEqual(parseFor('?view=1m'), { mode: '1m', date: null, view: '1m' });
  assert.deepEqual(parseFor('?date=2026-08-27'), { mode: 'history', date: '2026-08-27', view: null });
  assert.deepEqual(parseFor('?date=2026-08-27&view=1w'), { mode: 'history', date: '2026-08-27', view: null });
  assert.deepEqual(parseFor('?view=invalid'), { mode: 'today', date: null, view: null });
});

test('locale.js preserves date and view queries across language transitions', async () => {
  const script = await read('assets/locale.js');
  const window = {};
  const context = vm.createContext({ window, Intl, Date, Set, URLSearchParams, console });
  vm.runInContext(script, context);
  const localeApi = window.MARKET_LOCALE;

  // 1W query preservation
  assert.equal(localeApi.pageLanguagePath('/market/', 'en', '?view=1w'), '/en/market/?view=1w');
  assert.equal(localeApi.pageLanguagePath('/en/market/', 'ko', '?view=1w'), '/market/?view=1w');

  // 1M query preservation
  assert.equal(localeApi.pageLanguagePath('/market/', 'en', '?view=1m'), '/en/market/?view=1m');
  assert.equal(localeApi.pageLanguagePath('/en/market/', 'ko', '?view=1m'), '/market/?view=1m');

  // Date query preservation
  assert.equal(localeApi.pageLanguagePath('/market/', 'en', '?date=2026-08-27'), '/en/market/?date=2026-08-27');
  assert.equal(localeApi.pageLanguagePath('/en/market/', 'ko', '?date=2026-08-27'), '/market/?date=2026-08-27');

  // Base market without queries
  assert.equal(localeApi.pageLanguagePath('/market/', 'en', ''), '/en/market/');
  assert.equal(localeApi.pageLanguagePath('/en/market/', 'ko', ''), '/market/');
});

test('renderRangeView formats complete vs incomplete windows, instruments, rates, flows and breadth', async () => {
  const script = await read('assets/market-close.js');

  const partialPayload = {
    aggregation_version: '1.0.0',
    period: '1w',
    window: {
      start_date: '2026-08-25',
      end_date: '2026-08-28',
      dates: ['2026-08-25', '2026-08-26', '2026-08-27', '2026-08-28'],
      sessions_used: 4,
      required_sessions: 5,
      complete: false
    },
    instruments: {
      indices: {
        KOSPI: { baseline_value: 6696.96, end_value: 6788.88, return_pct: 1.37, period_high: 6996.12, period_low: 6408.82, observations: 4, complete: false }
      },
      rates_fx_volatility: {
        SOX: { baseline_value: 11500, end_value: 11882.17, return_pct: 3.32, observations: 4, complete: false },
        US10Y: { baseline_value: 4.60, end_value: 4.72, change_bp: 12.0, return_pct: 2.61, observations: 4, complete: false },
        USDKRW: { baseline_value: 1370.0, end_value: 1380.0, change: 10.0, return_pct: 0.73, observations: 4, complete: false }
      },
      commodities_crypto: {
        WTI: { baseline_value: 75.0, end_value: 77.25, return_pct: 3.0, observations: 4, complete: false }
      }
    },
    flows: {
      unit: 'KRW billion',
      sessions_used: 4,
      markets: {
        KOSPI: {
          외국인: { net_buy: -5551, observations: 4, complete: false },
          기관: { net_buy: 1200, observations: 4, complete: false },
          개인: { net_buy: 4351, observations: 4, complete: false }
        }
      }
    },
    breadth: {
      KOSPI: {
        avg_rise_ratio: 0.603,
        avg_fall_ratio: 0.352,
        avg_rise_count: 548,
        avg_fall_count: 320,
        advancer_dominant_sessions: 3,
        decliner_dominant_sessions: 1,
        neutral_sessions: 0,
        observations: 4,
        complete: false
      }
    },
    krx_groups: {
      sessions_with_data: 0,
      sessions_used: 4,
      coverage_complete: false,
      sectors: [],
      themes: []
    }
  };

  for (const lang of ['ko', 'en']) {
    const window = {};
    const context = vm.createContext({
      window,
      document: { documentElement: { dataset: { siteLang: lang } }, body: { dataset: {} }, readyState: 'loading', addEventListener() {}, getElementById() { return null; } },
      location: { search: '?view=1w', pathname: '/market/' },
      Intl, Date, Set, URLSearchParams, console
    });
    vm.runInContext(script, context);
    const runtime = window.MARKET_CLOSE;

    const target = { innerHTML: '', addEventListener() {} };
    runtime.renderRangeView(partialPayload, '1w', target);
    const html = target.innerHTML;

    // Window partial status
    assert.match(html, lang === 'ko' ? /현재 누적 · 4 \/ 5 거래일/ : /Partial · 4 \/ 5 sessions/);
    assert.match(html, lang === 'ko' ? /최근 5거래일/ : /Last 5 Sessions/);

    // KOSPI index & SOX
    assert.match(html, /6,696\.96/);
    assert.match(html, /6,788\.88/);
    assert.match(html, /\+1\.37%/);
    assert.match(html, /11,882\.17/);

    // Rates US10Y bp
    assert.match(html, /\+12\.0bp/);
    assert.match(html, /4\.600%[\s\S]*→[\s\S]*4\.720%/);

    // FX USDKRW
    assert.match(html, /\+10\.00/);

    // Money flows
    assert.match(html, lang === 'ko' ? /−5\.55조원/ : /KRW −5\.55tn/);

    // Breadth
    assert.match(html, /60\.3%/);
    assert.match(html, /35\.2%/);
    assert.match(html, lang === 'ko' ? /3일/ : /3 sessions/);

    // Groups incomplete empty state
    assert.match(html, /market-group-empty/);
    assert.match(html, lang === 'ko' ? /업종 · 테마 기간 데이터 축적 중/ : /Sector & theme history is building/);
  }
});

test('renderRangeFlows suppresses numeric sum when observations are less than sessions_used', async () => {
  const script = await read('assets/market-close.js');
  const window = {};
  const context = vm.createContext({
    window,
    document: { documentElement: { dataset: { siteLang: 'ko' } }, body: { dataset: {} }, readyState: 'loading', addEventListener() {}, getElementById() { return null; } },
    location: { search: '?view=1w', pathname: '/market/' },
    Intl, Date, Set, URLSearchParams, console
  });
  vm.runInContext(script, context);
  const runtime = window.MARKET_CLOSE;

  const payload = {
    aggregation_version: '1.0.0',
    period: '1w',
    window: { start_date: '2026-08-25', end_date: '2026-08-28', dates: ['2026-08-25', '2026-08-26', '2026-08-27', '2026-08-28'], sessions_used: 4, required_sessions: 5, complete: false },
    instruments: { indices: {}, rates_fx_volatility: {}, commodities_crypto: {} },
    flows: {
      unit: 'KRW billion',
      sessions_used: 4,
      markets: {
        KOSPI: {
          외국인: { net_buy: -5551, observations: 4, complete: false },
          기관: { net_buy: 1200, observations: 3, complete: false },
          개인: { net_buy: 4351, observations: 4, complete: false }
        }
      }
    },
    breadth: {},
    krx_groups: { sessions_with_data: 0, sessions_used: 4, coverage_complete: false, sectors: [], themes: [] }
  };

  const target = { innerHTML: '', addEventListener() {} };
  runtime.renderRangeView(payload, '1w', target);
  const html = target.innerHTML;

  assert.match(html, /−5\.55조원/, 'foreign with 4/4 observations in 4-session window is rendered');
  assert.match(html, /<td>--<\/td>/, 'institution with 3/4 observations in 4-session window is hidden as --');
});

test('history strip active states and aria-current reflect calendar open and history mode', async () => {
  const script = await read('assets/market-close.js');
  const window = {};
  const context = vm.createContext({
    window,
    document: { documentElement: { dataset: { siteLang: 'ko' } }, body: { dataset: {} }, readyState: 'loading', addEventListener() {}, getElementById() { return null; } },
    location: { search: '?view=1w', pathname: '/market/' },
    Intl, Date, Set, URLSearchParams, console
  });
  vm.runInContext(script, context);
  const runtime = window.MARKET_CLOSE;

  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));

  // 1. In 1W mode, calendar closed
  runtime.state.mode = '1w';
  runtime.state.calendarOpen = false;
  const target1 = { innerHTML: '', addEventListener() {} };
  runtime.renderRangeView({ aggregation_version: '1.0.0', period: '1w', window: { sessions_used: 4, required_sessions: 5 }, instruments: { indices: {}, rates_fx_volatility: {}, commodities_crypto: {} }, flows: { markets: {} }, breadth: {}, krx_groups: { coverage_complete: false } }, '1w', target1);
  // The period buttons name their real length: 5 and 20 trading sessions.
  assert.match(target1.innerHTML, /class="market-mode-btn active" type="button" data-market-action="view-1w" aria-current="page">5거래일</);
  assert.match(target1.innerHTML, /data-market-action="view-1m" >20거래일</);
  // Beside "전체 기록", the indicator list of the archive.
  assert.match(target1.innerHTML, /<a class="mk-archive-link" href="\/market\/archive\/">전체 기록 [\s\S]*?<a class="mk-archive-link mk-indicator-link" href="\/market\/archive\/#indicators">지표별 기록 /);
  assert.doesNotMatch(target1.innerHTML, /class="market-mode-btn active" type="button" data-market-action="toggle-calendar"/);

  // 2. In 1W mode, calendar OPEN -> 1W inactive, the calendar button active and expanded
  runtime.state.mode = '1w';
  runtime.state.calendarOpen = true;
  const target2 = { innerHTML: '', addEventListener() {} };
  runtime.renderRangeView({ aggregation_version: '1.0.0', period: '1w', window: { sessions_used: 4, required_sessions: 5 }, instruments: { indices: {}, rates_fx_volatility: {}, commodities_crypto: {} }, flows: { markets: {} }, breadth: {}, krx_groups: { coverage_complete: false } }, '1w', target2);
  assert.doesNotMatch(target2.innerHTML, /class="market-mode-btn active" type="button" data-market-action="view-1w"/);
  assert.match(target2.innerHTML, /class="market-calendar-toggle mk-date-btn mk-date-btn-quiet active" type="button" data-market-action="toggle-calendar" aria-label="[^"]+" aria-expanded="true"/);

  // 3. A selected date (HISTORY) -> no view button is current; the date button names the day
  runtime.state.mode = 'history';
  runtime.state.currentDate = '2026-08-27';
  runtime.state.calendarOpen = false;
  const target3 = { innerHTML: '', addEventListener() {} };
  runtime.render(data, target3);
  assert.doesNotMatch(target3.innerHTML, /class="market-mode-btn active"/);
  assert.doesNotMatch(target3.innerHTML, /data-market-action="(?:today|view-1w|view-1m)" aria-current="page"/);
  assert.match(target3.innerHTML, /data-market-action="toggle-calendar" aria-label="[^"]+" aria-expanded="false"><svg[\s\S]*?<span class="market-current-date">2026년 8월 27일 목<\/span>/);
});

test('renderRangeView with complete coverage renders strongest and weakest sector/theme rankings', async () => {
  const script = await read('assets/market-close.js');

  const completePayload = {
    aggregation_version: '1.0.0',
    period: '1w',
    window: {
      start_date: '2026-08-24',
      end_date: '2026-08-28',
      dates: ['2026-08-24', '2026-08-25', '2026-08-26', '2026-08-27', '2026-08-28'],
      sessions_used: 5,
      required_sessions: 5,
      complete: true
    },
    instruments: { indices: {}, rates_fx_volatility: {}, commodities_crypto: {} },
    flows: { markets: {} },
    breadth: {},
    krx_groups: {
      sessions_with_data: 5,
      sessions_used: 5,
      coverage_complete: true,
      sectors: [
        { index_code: 'KGS01', name: '화학', market: 'KOSPI', return_pct: 4.5, complete: true },
        { index_code: 'KGS02', name: '반도체', market: 'KOSPI', return_pct: 3.2, complete: true },
        { index_code: 'KGS03', name: '건설', market: 'KOSPI', return_pct: -2.8, complete: true },
        { index_code: 'KGS04', name: '불완전업종', market: 'KOSPI', return_pct: 5.0, complete: false } // must be excluded
      ],
      themes: [
        { index_code: 'KT01', name: '2차전지', return_pct: 6.1, complete: true },
        { index_code: 'KT02', name: '바이오', return_pct: -3.5, complete: true }
      ]
    }
  };

  const window = {};
  const context = vm.createContext({
    window,
    document: { documentElement: { dataset: { siteLang: 'ko' } }, body: { dataset: {} }, readyState: 'loading', addEventListener() {}, getElementById() { return null; } },
    location: { search: '?view=1w', pathname: '/market/' },
    Intl, Date, Set, URLSearchParams, console
  });
  vm.runInContext(script, context);
  const runtime = window.MARKET_CLOSE;

  const target = { innerHTML: '', addEventListener() {} };
  runtime.renderRangeView(completePayload, '1w', target);
  const html = target.innerHTML;

  assert.match(html, /5거래일 기준/);
  assert.match(html, /range-groups-grid/);
  assert.match(html, /화학/);
  assert.match(html, /\+4\.50%/);
  assert.match(html, /건설/);
  assert.match(html, /−2\.80%/);
  assert.match(html, /2차전지/);
  assert.doesNotMatch(html, /불완전업종/, 'Incomplete sector must not be included in ranking');
});

test('toggle-calendar click dynamically switches active state from 1W to HISTORY and back on close', async () => {
  const script = await read('assets/market-close.js');

  class ClassList {
    constructor() { this.classes = new Set(); }
    toggle(cls, force) {
      if (force === undefined) {
        if (this.classes.has(cls)) this.classes.delete(cls);
        else this.classes.add(cls);
      } else if (force) {
        this.classes.add(cls);
      } else {
        this.classes.delete(cls);
      }
    }
    contains(cls) { return this.classes.has(cls); }
  }

  const modeButtons = [
    { dataset: { marketAction: 'today' }, classList: new ClassList(), setAttribute() {} },
    { dataset: { marketAction: 'view-1w' }, classList: new ClassList(), setAttribute() {} },
    { dataset: { marketAction: 'view-1m' }, classList: new ClassList(), setAttribute() {} },
    { dataset: { marketAction: 'toggle-calendar' }, classList: new ClassList(), setAttribute() {} }
  ];

  let rootClickListener = null;
  const drawerEl = { hidden: true, innerHTML: '' };
  const toggleBtn = { classList: new ClassList(), setAttribute() {} };
  const rootElement = {
    id: 'market-close-root',
    innerHTML: '',
    addEventListener(event, handler) {
      if (event === 'click') rootClickListener = handler;
    }
  };

  const document = {
    documentElement: { dataset: { siteLang: 'ko' } },
    body: { dataset: {} },
    readyState: 'complete',
    getElementById(id) {
      if (id === 'market-close-root') return rootElement;
      if (id === 'market-calendar-drawer') return drawerEl;
      return null;
    },
    querySelector(sel) {
      if (sel === '.market-calendar-toggle') return toggleBtn;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.market-history-modes .market-mode-btn') return modeButtons;
      return [];
    },
    addEventListener() {}
  };

  const window = {};
  const context = vm.createContext({
    window,
    document,
    location: { pathname: '/market/', search: '?view=1w', hostname: 'localhost' },
    fetch: async () => ({ ok: true, json: async () => ({ dates: ['2026-08-28'] }) }),
    Intl, Date, Set, URLSearchParams, console
  });
  vm.runInContext(script, context);
  const runtime = window.MARKET_CLOSE;

  // Initialize in 1W mode
  runtime.state.mode = '1w';
  runtime.state.calendarOpen = false;
  runtime.renderRangeView({ aggregation_version: '1.0.0', period: '1w', window: { sessions_used: 4, required_sessions: 5 }, instruments: { indices: {}, rates_fx_volatility: {}, commodities_crypto: {} }, flows: { markets: {} }, breadth: {}, krx_groups: { coverage_complete: false } }, '1w', rootElement);
  modeButtons[1].classList.toggle('active', true);

  // 1. Simulate clicking toggle-calendar
  const clickToggleEvent = {
    target: {
      closest(sel) {
        if (sel === '[data-market-action]') return { dataset: { marketAction: 'toggle-calendar' } };
        return null;
      }
    }
  };

  await rootClickListener(clickToggleEvent);

  // Check state & classes after open
  assert.equal(runtime.state.calendarOpen, true, 'calendar must be open');
  assert.equal(modeButtons[1].classList.contains('active'), false, '1W must be inactive when calendar is open');
  assert.equal(toggleBtn.classList.contains('active'), true, 'the date button must be active when calendar is open');

  // 2. Click toggle-calendar again to close
  await rootClickListener(clickToggleEvent);

  assert.equal(runtime.state.calendarOpen, false, 'calendar must be closed');
  assert.equal(modeButtons[1].classList.contains('active'), true, '1W must be restored to active when calendar is closed');
  assert.equal(toggleBtn.classList.contains('active'), false, 'the date button must be inactive when calendar is closed');
});

test('Market hero renders the update timestamp notice across TODAY, 1W, 1M, and HISTORY in KO and EN', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  const [koRuntime, enRuntime, css] = await Promise.all([
    marketRuntime('ko'),
    marketRuntime('en'),
    read('assets/market-close.css')
  ]);

  // 1. KO TODAY
  const koTodayTarget = { innerHTML: '', addEventListener() {} };
  koRuntime.render(data, koTodayTarget);
  assert.match(
    koTodayTarget.innerHTML,
    /<p class="mk-meta"><span class="market-update">데이터 업데이트 · 매 거래일 16:05 KST<\/span><span class="market-overseas">해외 시장은 각 시장의 최신 거래일 기준<\/span><\/p>/
  );
  assert.match(koTodayTarget.innerHTML, /<h1 id="market-close-heading">8월 28일 한국 증시 마감<\/h1>/);
  assert.match(koTodayTarget.innerHTML, /<p><b>8월 28일 마감<\/b> <span>정규장 15:30 KST 기준<\/span><\/p>/);

  // 2. EN TODAY
  const enTodayTarget = { innerHTML: '', addEventListener() {} };
  enRuntime.render(data, enTodayTarget);
  assert.match(
    enTodayTarget.innerHTML,
    /<p class="mk-meta"><span class="market-update">Data updates · Every trading day at 16:05 KST<\/span><span class="market-overseas">Overseas markets use each market’s latest trading session\.<\/span><\/p>/
  );
  assert.match(enTodayTarget.innerHTML, /<h1 id="market-close-heading">Korea Market Close · Aug 28<\/h1>/);
  assert.match(enTodayTarget.innerHTML, /<p><b>Close of Aug 28<\/b> <span>Regular session, 15:30 KST<\/span><\/p>/);

  // 3. KO & EN HISTORY
  koRuntime.state.mode = 'history';
  koRuntime.state.latestDate = '2026-08-28';
  koRuntime.state.currentDate = '2026-08-27';
  const koHistoryTarget = { innerHTML: '', addEventListener() {} };
  koRuntime.render(data, koHistoryTarget);
  assert.match(koHistoryTarget.innerHTML, /<span class="market-update">데이터 업데이트 · 매 거래일 16:05 KST<\/span>/);

  enRuntime.state.mode = 'history';
  enRuntime.state.latestDate = '2026-08-28';
  enRuntime.state.currentDate = '2026-08-27';
  const enHistoryTarget = { innerHTML: '', addEventListener() {} };
  enRuntime.render(data, enHistoryTarget);
  assert.match(enHistoryTarget.innerHTML, /<span class="market-update">Data updates · Every trading day at 16:05 KST<\/span>/);

  // 4. KO & EN 1W
  const rangePayload1w = {
    aggregation_version: '1.0.0',
    period: '1w',
    window: { start_date: '2026-08-25', end_date: '2026-08-28', sessions_used: 4, required_sessions: 5, complete: false },
    instruments: { indices: {}, rates_fx_volatility: {}, commodities_crypto: {} },
    flows: { markets: {} },
    breadth: {},
    krx_groups: { coverage_complete: false }
  };
  const ko1wTarget = { innerHTML: '', addEventListener() {} };
  koRuntime.renderRangeView(rangePayload1w, '1w', ko1wTarget);
  assert.match(
    ko1wTarget.innerHTML,
    /<p class="mk-lead">2026\.08\.25 — 2026\.08\.28 · 현재 누적 · 4 \/ 5 거래일<\/p>\s*<p class="mk-meta"><span class="market-update">데이터 업데이트 · 매 거래일 16:05 KST<\/span>/
  );

  const en1wTarget = { innerHTML: '', addEventListener() {} };
  enRuntime.renderRangeView(rangePayload1w, '1w', en1wTarget);
  assert.match(
    en1wTarget.innerHTML,
    /<p class="mk-lead">Aug 25, 2026 — Aug 28, 2026 · Partial · 4 \/ 5 sessions<\/p>\s*<p class="mk-meta"><span class="market-update">Data updates · Every trading day at 16:05 KST<\/span>/
  );

  // 5. KO & EN 1M
  const rangePayload1m = {
    aggregation_version: '1.0.0',
    period: '1m',
    window: { start_date: '2026-08-01', end_date: '2026-08-28', sessions_used: 20, required_sessions: 20, complete: true },
    instruments: { indices: {}, rates_fx_volatility: {}, commodities_crypto: {} },
    flows: { markets: {} },
    breadth: {},
    krx_groups: { coverage_complete: false }
  };
  const ko1mTarget = { innerHTML: '', addEventListener() {} };
  koRuntime.renderRangeView(rangePayload1m, '1m', ko1mTarget);
  assert.match(
    ko1mTarget.innerHTML,
    /<p class="mk-lead">2026\.08\.01 — 2026\.08\.28 · 20거래일 기준<\/p>\s*<p class="mk-meta"><span class="market-update">데이터 업데이트 · 매 거래일 16:05 KST<\/span>/
  );

  const en1mTarget = { innerHTML: '', addEventListener() {} };
  enRuntime.renderRangeView(rangePayload1m, '1m', en1mTarget);
  assert.match(
    en1mTarget.innerHTML,
    /<p class="mk-lead">Aug 01, 2026 — Aug 28, 2026 · 20-session window<\/p>\s*<p class="mk-meta"><span class="market-update">Data updates · Every trading day at 16:05 KST<\/span>/
  );

  // 6. CSS invariants: the date pages keep their hero lines; the dashboard's meta line has its own rule.
  assert.match(css, /\.market-date,\s*\.market-update,\s*\.market-overseas/);
  assert.match(css, /\.market-update\{margin-top:2px;font-size:11px;line-height:1\.4\}/);
  assert.match(css, /\.mk-meta span\{margin:0;font-size:12px;line-height:1\.5;color:var\(--muted\)\}/);
});

test('Hydration failure fallback: /api/market/latest errors preserve static content, H1, links, and show non-blocking notice', async () => {
  const [koHtml, enHtml, script, fixtureText] = await Promise.all([
    read('market/index.html'),
    read('en/market/index.html'),
    read('assets/market-close.js'),
    read('contracts/market_close/market_close.example.json')
  ]);
  const fixtureData = JSON.parse(fixtureText);

  const stripTags = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  function createMockEnv(htmlContent, lang, fetchHandler) {
    const mainMatch = htmlContent.match(/<main id="market-close-root">([\s\S]*?)<\/main>/i);
    let mainInnerHtml = mainMatch ? mainMatch[1] : '';
    const listeners = new Map();

    const dashboardViewMock = {
      id: 'market-dashboard-view',
      classList: {
        classes: new Set(['market-wrap', 'market-dashboard']),
        add(cls) { this.classes.add(cls); },
        remove(cls) { this.classes.delete(cls); },
        contains(cls) { return this.classes.has(cls); }
      },
      insertAdjacentHTML(position, text) {
        if (position === 'beforebegin') {
          mainInnerHtml = mainInnerHtml.replace(/<div id="market-dashboard-view"/i, text + '\n<div id="market-dashboard-view"');
        }
      }
    };

    const rootEl = {
      id: 'market-close-root',
      get innerHTML() { return mainInnerHtml; },
      set innerHTML(val) { mainInnerHtml = val; },
      querySelector(sel) {
        if (sel === '#market-dashboard-view') {
          return mainInnerHtml.includes('id="market-dashboard-view"') ? dashboardViewMock : null;
        }
        if (sel === '.market-section') {
          return mainInnerHtml.includes('class="market-section"') ? {} : null;
        }
        if (sel === '#market-fallback-notice') {
          return mainInnerHtml.includes('id="market-fallback-notice"') ? {} : null;
        }
        if (sel === '#market-close-heading') {
          return mainInnerHtml.includes('id="market-close-heading"') ? {} : null;
        }
        return null;
      },
      querySelectorAll() { return []; },
      insertAdjacentHTML(position, text) {
        if (position === 'afterbegin') mainInnerHtml = text + mainInnerHtml;
        else if (position === 'beforebegin') mainInnerHtml = text + mainInnerHtml;
        else if (position === 'beforeend') mainInnerHtml = mainInnerHtml + text;
        else if (position === 'afterend') mainInnerHtml = mainInnerHtml + text;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        if (listeners.has(type)) listeners.get(type).delete(fn);
      }
    };

    const document = {
      documentElement: { dataset: { siteLang: lang } },
      body: { dataset: { marketSource: '/api/market/latest' } },
      readyState: 'complete',
      getElementById(id) {
        if (id === 'market-close-root') return rootEl;
        if (id === 'market-dashboard-view') return rootEl.querySelector('#market-dashboard-view');
        return null;
      },
      querySelector(sel) { return rootEl.querySelector(sel); },
      querySelectorAll() { return []; },
      addEventListener() {}
    };

    const window = {
      addEventListener() {},
      removeEventListener() {}
    };

    const location = { pathname: lang === 'ko' ? '/market/' : '/en/market/', search: '', hostname: 'snowshagal.com' };
    const context = vm.createContext({
      window,
      document,
      location,
      fetch: fetchHandler,
      Intl,
      Date,
      Set,
      URLSearchParams,
      console: { ...console, error() {} }
    });
    vm.runInContext(script, context);
    return { runtime: window.MARKET_CLOSE, rootEl };
  }

  // 1. Error scenarios to test
  const failureScenarios = [
    { name: 'Network Error (fetch rejects)', mock: () => Promise.reject(new Error('NetworkError: Failed to fetch')) },
    { name: 'Request Timeout (fetch AbortError)', mock: () => Promise.reject(new Error('AbortError: The operation was aborted due to timeout')) },
    { name: 'HTTP 500 Server Error', mock: () => Promise.resolve({ ok: false, status: 500, statusText: 'Internal Server Error' }) },
    { name: 'HTTP 503 Service Unavailable', mock: () => Promise.resolve({ ok: false, status: 503, statusText: 'Service Unavailable' }) },
    { name: 'HTTP 404 Not Found', mock: () => Promise.resolve({ ok: false, status: 404, statusText: 'Not Found' }) }
  ];

  for (const scenario of failureScenarios) {
    for (const [lang, htmlContent] of [['ko', koHtml], ['en', enHtml]]) {
      const { runtime, rootEl } = createMockEnv(htmlContent, lang, scenario.mock);

      await runtime.loadAndRender('today');
      // The script's own init() also loads TODAY and may supersede this call; let it finish.
      await new Promise(resolve => setTimeout(resolve, 0));

      const renderedHtml = rootEl.innerHTML;
      const textOnly = stripTags(renderedHtml);

      // Regression checks required by user:
      // A. The static page H1 is strictly preserved
      assert.match(renderedHtml, lang === 'ko' ? /<h1 id="market-close-heading">오늘 한국 증시 마감<\/h1>/ : /<h1 id="market-close-heading">Korea Market Close Today<\/h1>/, `[${lang}|${scenario.name}] the static H1 must be preserved`);
      // B. "Could not load the market close" must NEVER be rendered as H1
      assert.doesNotMatch(renderedHtml, /<h1[^>]*>[\s\S]*?Could not load[\s\S]*?<\/h1>/i, `[${lang}|${scenario.name}] Could not load must not be H1`);
      assert.doesNotMatch(renderedHtml, /<h1[^>]*>[\s\S]*?불러오지 못했습니다[\s\S]*?<\/h1>/i, `[${lang}|${scenario.name}] 불러오지 못했습니다 must not be H1`);
      // C. <main> is NOT an error-only state
      assert.doesNotMatch(renderedHtml, /^\s*<section class="market-state"[\s\S]*?<\/section>\s*$/, `[${lang}|${scenario.name}] Main must not be error-only state`);
      // D. Substantive content is maintained (sections 01, 02, 04, 05)
      assert.match(renderedHtml, lang === 'ko' ? /주요 지수/ : /Major Indices/, `[${lang}|${scenario.name}] Major Indices section must remain`);
      assert.match(renderedHtml, lang === 'ko' ? /금리 · 환율 · 변동성/ : /Rates · FX · Volatility/, `[${lang}|${scenario.name}] Rates/FX section must remain`);
      // E. Discovery links /daily/, /weekly/, /research/ maintained
      assert.match(renderedHtml, new RegExp(`href="${lang === 'ko' ? '' : '/en'}/daily/"`), `[${lang}|${scenario.name}] /daily/ link must remain`);
      assert.match(renderedHtml, new RegExp(`href="${lang === 'ko' ? '' : '/en'}/weekly/"`), `[${lang}|${scenario.name}] /weekly/ link must remain`);
      assert.match(renderedHtml, new RegExp(`href="${lang === 'ko' ? '' : '/en'}/research/"`), `[${lang}|${scenario.name}] /research/ link must remain`);
      // F. Non-blocking notice is rendered
      assert.match(renderedHtml, /id="market-fallback-notice"/, `[${lang}|${scenario.name}] Fallback notice must be present`);
      assert.match(renderedHtml, /data-market-action="retry"/, `[${lang}|${scenario.name}] Retry button must be present`);
      const expectedNoticeText = lang === 'ko'
        ? '실시간 시장 데이터를 일시적으로 불러올 수 없습니다. 기본 시장 개요를 표시합니다.'
        : 'Live market data is temporarily unavailable. Showing the latest available market overview.';
      assert.match(renderedHtml, new RegExp(expectedNoticeText), `[${lang}|${scenario.name}] Expected notice text must be present`);
      // G. Meaningful text remains >= 300
      assert.ok(textOnly.length >= 300, `[${lang}|${scenario.name}] Substantive text length (${textOnly.length}) must be >= 300`);
    }
  }

  // 2. Success scenario: hydrates interactive UI properly
  for (const [lang, htmlContent] of [['ko', koHtml], ['en', enHtml]]) {
    const { runtime, rootEl } = createMockEnv(htmlContent, lang, () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(fixtureData)
    }));

    await runtime.loadAndRender('today');
    // The script's own init() also loads TODAY and may supersede this call; let it finish.
    await new Promise(resolve => setTimeout(resolve, 0));
    const renderedHtml = rootEl.innerHTML;

    // The session's own heading, its index cards and quote boards replace the static overview.
    assert.match(renderedHtml, lang === 'ko' ? /<h1 id="market-close-heading">8월 28일 한국 증시 마감<\/h1>/ : /<h1 id="market-close-heading">Korea Market Close · Aug 28<\/h1>/);
    assert.match(renderedHtml, /class="mk-card mk-index" data-code="KOSPI"/);
    assert.match(renderedHtml, /class="mk-boards" data-active-board="world"/);
    // Fallback notice should NOT be present on success
    assert.doesNotMatch(renderedHtml, /id="market-fallback-notice"/);
  }
});


/* ------------------------------------------- readability pass (2026-11-21) */

async function marketRuntimeWithLocale(lang = 'ko') {
  const [locale, script] = await Promise.all([read('assets/locale.js'), read('assets/market-close.js')]);
  const document = {
    documentElement: { dataset: { siteLang: lang } },
    body: { dataset: {} },
    readyState: 'loading',
    addEventListener() {},
    getElementById() { return null; }
  };
  const window = {};
  const context = vm.createContext({ window, document, location: { hostname: 'localhost' }, Intl, Date, Set, console });
  vm.runInContext(locale, context);
  vm.runInContext(script, context);
  return window.MARKET_CLOSE;
}

function rangePayload() {
  const item = (start, end) => ({ baseline_value: start, end_value: end, return_pct: (end / start - 1) * 100, period_high: end, period_low: start, observations: 5, complete: true });
  const group = (code, name, market, pct) => ({ index_code: code, name, market, baseline_value: 100, end_value: 100 + pct, return_pct: pct, observations: 5, complete: true });
  return {
    aggregation_version: '1.0.0', period: '1w',
    window: { start_date: '2026-11-16', end_date: '2026-11-20', dates: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'], sessions_used: 5, required_sessions: 5, complete: true },
    instruments: {
      indices: { KOSPI: item(5290.53, 4869.96), KOSDAQ: item(699.66, 645.68), NASDAQ: item(25366.09, 23879.2), DOW: item(50100, 49097.06), SP500: item(7592.4, 7175.83) },
      rates_fx_volatility: { SOX: item(10506.67, 9419.72), VIX: item(18.7, 28.44), DXY: item(103.41, 103.75) },
      commodities_crypto: { GOLD: item(3886.3, 3561), BITCOIN: item(65305.06, 61865.44) }
    },
    flows: { unit: 'KRW billion', sessions_used: 5, markets: {} },
    breadth: {},
    krx_groups: {
      sessions_with_data: 5, sessions_used: 5, coverage_complete: true,
      sectors: [group('KGS20P', '전기·가스', 'KOSPI', 3.1), group('KGS09P', '전기전자', 'KOSPI', -8.2), group('QGS33P', '제약', 'KOSDAQ', 1.2)],
      themes: [group('XGT17P', 'KRX 코리아 소버린 AI 지수', null, -9.4), group('KGD02P', '코스피 고배당 50', null, 0.4)]
    }
  };
}

test('1W/1M: Korean instrument names on the Korean page, and the Dow Jones row is there', async () => {
  const runtime = await marketRuntimeWithLocale('ko');
  const target = { innerHTML: '' };
  runtime.renderRangeView(rangePayload(), '1w', target);
  const names = [...target.innerHTML.matchAll(/<div class="range-item-name">\s*<strong>(.*?)<\/strong>/g)].map(m => m[1].replace(/<[^>]+>/g, ''));
  assert.match(target.innerHTML, /<strong><a class="instrument-history-link" href="\/market\/dow\/">다우존스<\/a><\/strong>/);
  assert.deepEqual(names.slice(0, 6), ['코스피', '코스닥', '나스닥 종합', '다우존스', 'S&amp;P 500', '필라델피아 반도체']);
  for (const code of ['SP500', 'DXY', 'BITCOIN', 'GOLD']) assert.ok(!names.includes(code), `raw code ${code}`);
  assert.ok(names.includes('달러인덱스') && names.includes('비트코인') && names.includes('금 선물'));
  const en = await marketRuntimeWithLocale('en');
  const enTarget = { innerHTML: '' };
  en.renderRangeView(rangePayload(), '1w', enTarget);
  assert.match(enTarget.innerHTML, /<strong><a class="instrument-history-link" href="\/en\/market\/dow\/">Dow Jones<\/a><\/strong>/);
});

test('1W/1M: each row draws the period line from the value before the window, and only when it ends on a value', async () => {
  const runtime = await marketRuntimeWithLocale('ko');
  const row = (code, extra = {}) => ({ baseline_value: 100, end_value: 103, return_pct: 3, change: 3, observations: 3, complete: true, series: [101, 99, 103], ...extra });
  const payload = rangePayload();
  payload.instruments.indices.KOSPI = row('KOSPI');
  payload.instruments.indices.KOSDAQ = row('KOSDAQ', { series: [101, 99, null], end_value: null });
  payload.instruments.indices.NASDAQ = row('NASDAQ', { series: undefined });
  const target = { innerHTML: '' };
  runtime.renderRangeView(payload, '1w', target);
  const rowOf = name => {
    const start = target.innerHTML.indexOf(`href="/market/${name}/"`);
    return target.innerHTML.slice(start, target.innerHTML.indexOf('class="range-item-row"', start + 1));
  };
  // baseline 100, then 101, 99, 103: four points; the line ends on the last session.
  const kospi = rowOf('kospi');
  assert.match(kospi, /<div class="range-item-trend"><svg class="mk-spark"/);
  assert.equal((kospi.match(/<polyline class="mk-spark-line" points="([^"]+)"/)[1].split(' ')).length, 4);
  // No value for the last session, or no series (an older cached answer): no line.
  assert.doesNotMatch(rowOf('kosdaq'), /range-item-trend/);
  assert.doesNotMatch(rowOf('nasdaq'), /range-item-trend/);
});

test('1W/1M: KRX sector and theme rankings use English names on the English page', async () => {
  const en = await marketRuntimeWithLocale('en');
  const target = { innerHTML: '' };
  en.renderRangeView(rangePayload(), '1w', target);
  const groups = target.innerHTML.slice(target.innerHTML.indexOf('range-groups-grid'));
  for (const name of ['Electricity &amp; Gas', 'Electrical &amp; Electronics', 'Pharmaceuticals', 'KRX Korea Sovereign AI Index', 'KOSPI High Dividend 50']) {
    assert.ok(groups.includes(name), name);
  }
  assert.doesNotMatch(groups, /[ㄱ-ㆎ가-힣]/);
  const ko = await marketRuntimeWithLocale('ko');
  const koTarget = { innerHTML: '' };
  ko.renderRangeView(rangePayload(), '1w', koTarget);
  assert.match(koTarget.innerHTML, /<b>전기·가스<\/b>/);
});

test('TODAY cards link each instrument to its daily history page', async () => {
  const data = JSON.parse(await read('contracts/market_close/market_close.example.json'));
  for (const [lang, prefix] of [['ko', ''], ['en', '/en']]) {
    const runtime = await marketRuntimeWithLocale(lang);
    const target = { innerHTML: '' };
    runtime.render(data, target);
    for (const slug of ['kospi', 'kosdaq', 'nasdaq', 'dow', 'sp500', 'sox', 'vix', 'us10y', 'usdkrw', 'jpykrw', 'dxy', 'wti', 'gold', 'bitcoin']) {
      assert.match(target.innerHTML, new RegExp(`<a class="instrument-history-link" href="${prefix}/market/${slug}/">`), `${lang} ${slug}`);
    }
    assert.match(target.innerHTML, new RegExp(`href="${prefix}/market/archive/#indicators"`));
  }
});

test('readability: no reader-facing market text is set below 10px', async () => {
  const css = await read('assets/market-close.css');
  const tiny = [...css.matchAll(/([^{}]+)\{[^{}]*?font-size:([0-9.]+)px/g)]
    .filter(m => Number(m[2]) < 10).map(m => `${m[1].trim().slice(0, 60)} ${m[2]}px`);
  assert.deepEqual(tiny, []);
  // Phone history buttons are full-size targets.
  assert.match(css, /@media\(max-width:430px\)\{[^@]*\.market-nav-step,\.market-calendar-toggle\{width:36px;height:36px\}/);
  assert.match(css, /@media\(max-width:430px\)\{[^@]*\.market-mode-btn\{[^}]*min-height:36px/);
});

test('readability: ranked rows keep the name on one line and the market-cap names read left', async () => {
  const css = await read('assets/market-close.css');
  assert.match(css, /\.rank-list li span\{min-width:0;display:flex;align-items:baseline;gap:6px\}/);
  assert.match(css, /\.rank-list b\{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap/);
  assert.match(css, /\.market-cap-table td:nth-child\(2\)[^{]*\{text-align:left\}/);
});
