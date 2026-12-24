import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const ELEMENT_IDS = [
  'archive-index', 'archive-order-label', 'archive-view-toggle', 'cal-next-btn', 'cal-prev-btn',
  'calendar-container', 'filter-month', 'filter-reset-btn', 'filter-tag', 'filter-year',
  'global-search-input', 'latest-category-cards', 'report-list', 'search-clear-btn', 'search-dialog',
  'search-empty-state', 'search-quick-tags', 'search-results-list', 'search-tag-cloud',
  'today-market-grid', 'today-strip-date', 'today-strip-heading', 'today-strip-tag', 'today-strip-transparency'
];

const SELECTOR_NODES = [
  '.today-strip', '.mobile-quick-nav', '[data-theme-toggle]',
  'meta[name="theme-color"]'
];

const DASH = '—';

function makeElement(name) {
  const attrs = new Map();
  return {
    name,
    attrs,
    dataset: {},
    textContent: '',
    innerHTML: '',
    href: '',
    value: '',
    hidden: false,
    style: {},
    offsetLeft: 0,
    offsetWidth: 0,
    clientWidth: 0,
    scrollLeft: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {},
    removeEventListener() {},
    setAttribute(key, val) { attrs.set(key, String(val)); },
    removeAttribute(key) { attrs.delete(key); },
    getAttribute(key) { return attrs.has(key) ? attrs.get(key) : null; },
    appendChild() {},
    removeChild() {},
    remove() {},
    focus() {},
    blur() {},
    scrollIntoView() {},
    showModal() {},
    close() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; }
  };
}

// The daily reports the strip is allowed to link to. 08-27 is deliberately absent
// so an unmatched market date has nothing to fall onto.
const POSTS = [
  {
    id: 'ko-0826', type: 'daily', typeLabel: '주식 리포트', lang: 'ko',
    date: '2026-08-26', reportDate: '2026-08-26', registeredAt: '2026-08-26T04:00:00.000Z',
    title: '먼저열리는 밤', description: '', tags: [], href: 'reports/2026-08-26-ko.html'
  },
  {
    id: 'ko-0825', type: 'daily', typeLabel: '주식 리포트', lang: 'ko',
    date: '2026-08-25', reportDate: '2026-08-25', registeredAt: '2026-08-25T04:00:00.000Z',
    title: '낙차를 되감다', description: '', tags: [], href: 'reports/2026-08-25-ko.html'
  },
  {
    id: 'ko-0828', type: 'daily', typeLabel: '주식 리포트', lang: 'ko',
    date: '2026-08-28', reportDate: '2026-08-28', registeredAt: '2026-08-28T04:00:00.000Z',
    title: '금요일의 종가', description: '', tags: [], href: 'reports/2026-08-28-ko.html'
  },
  {
    id: 'en-0826', type: 'daily', typeLabel: 'Daily', lang: 'en',
    date: '2026-08-26', reportDate: '2026-08-26', registeredAt: '2026-08-26T05:00:00.000Z',
    title: 'The Night Opens First', description: '', tags: [], href: 'reports/en/2026-08-26-en.html'
  },
  {
    id: 'en-0825', type: 'daily', typeLabel: 'Daily', lang: 'en',
    date: '2026-08-25', reportDate: '2026-08-25', registeredAt: '2026-08-25T05:00:00.000Z',
    title: 'Rewinding the Drop', description: '', tags: [], href: 'reports/en/2026-08-25-en.html'
  }
];

// data/market-summary.js stand-in: the fallback, one session behind the API.
const STATIC_SUMMARY = {
  marketDate: '2026-08-25',
  dateDisplay: { ko: 'AUG 25', en: 'AUG 25' },
  takeaway: {
    ko: '낙차를 되감았지만, 시장의 무게중심은 아직 돌아오지 않았다.',
    en: 'The market retraced the selloff, but its center of gravity has yet to return.'
  },
  items: [
    { id: 'kospi', label: 'KOSPI', value: '6,742.74', change: '▲ 0.68%', direction: 'up' },
    { id: 'kosdaq', label: 'KOSDAQ', value: '827.15', change: '▲ 1.70%', direction: 'up' },
    { id: 'usdkrw', label: 'USD/KRW', value: '1,386.10', change: { ko: '▲ 3.7원', en: '▲ ₩3.7' }, direction: 'up' },
    { id: 'us10y', label: 'US 10Y', value: '4.70%', change: '▼ 4bp', direction: 'down' },
    { id: 'gold', label: 'GOLD', value: '$4,694.60', change: '▲ 1.16%', direction: 'up' }
  ]
};

function quote(close, change, changePct) {
  return { close, current: close, change, change_pct: changePct, previous_close: close - change };
}

const KO_LINE = '낙차를 되감았지만, 시장의 무게중심은 아직 돌아오지 않았다.';
const EN_LINE = 'The market retraced the selloff, but its centre of gravity has yet to return.';

/** The published session, optionally carrying its own editorial one-liner. */
function marketPayload(marketDate, takeaway) {
  return {
    ...(takeaway ? { takeaway } : {}),
    meta: { market_date: marketDate, schema_version: '1.0.1', status: 'final' },
    indices: {
      KOSPI: quote(6808.21, 65.47, 0.9709702583816112),
      KOSDAQ: quote(826.87, -0.28, -0.03385117572386783)
    },
    rates_fx_volatility: {
      USDKRW: quote(1384.7, -1.31, -0.09451659451659059),
      US10Y: quote(4.638999938964844, -0.065, -1.381802641114245)
    },
    commodities_crypto: {
      GOLD: quote(4689.7001953125, 51.6, 1.1125223961816726)
    }
  };
}

function deferred() {
  let resolve;
  const promise = new Promise(res => { resolve = res; });
  return { promise, resolve };
}

/**
 * Boot locale.js + site.js against a stub DOM seeded with the neutral markup the
 * two homepages actually ship. Returns without waiting for the request, so a
 * test can inspect the DOM while /api/market/latest is still in flight.
 *
 * `respond` receives the requested URL and returns a Response-like promise.
 */
async function bootHomepage({ lang = 'ko', respond, summary = STATIC_SUMMARY, posts = POSTS } = {}) {
  const [localeScript, siteScript] = await Promise.all([read('assets/locale.js'), read('assets/site.js')]);

  const elements = new Map(ELEMENT_IDS.map(id => [id, makeElement(id)]));
  const selectors = new Map(SELECTOR_NODES.map(sel => [sel, makeElement(sel)]));
  const requestedUrls = [];

  // Seed the neutral initial state. tests/home-v2.test.mjs asserts the shipped
  // HTML matches exactly this.
  elements.get('today-strip-tag').textContent = 'TODAY';
  elements.get('today-strip-heading').hidden = true;
  elements.get('today-strip-date').textContent = DASH;
  elements.get('today-market-grid').innerHTML = `<span class="today-item"><span class="today-value">${DASH}</span></span>`;
  elements.get('today-market-grid').setAttribute('aria-busy', 'true');

  const document = {
    documentElement: Object.assign(makeElement('html'), { lang, dataset: { siteLang: lang } }),
    head: makeElement('head'),
    body: makeElement('body'),
    readyState: 'complete',
    addEventListener() {},
    createElement: () => makeElement('created'),
    getElementById: id => elements.get(id) || null,
    querySelector: sel => selectors.get(sel) || null,
    querySelectorAll: () => []
  };

  const window = {
    RESEARCH_POSTS: posts,
    TODAY_MARKET_SUMMARY: summary,
    addEventListener() {}
  };

  const context = vm.createContext({
    window,
    document,
    location: { pathname: lang === 'en' ? '/en/' : '/', search: '', href: 'https://snowshagal.com/', replace() {} },
    history: { replaceState() {} },
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    fetch: url => { requestedUrls.push(url); return respond(url); },
    setTimeout,
    clearTimeout,
    Intl,
    URL,
    URLSearchParams,
    console
  });

  vm.runInContext(localeScript, context);
  vm.runInContext(siteScript, context);

  const nodes = {
    tag: elements.get('today-strip-tag'),
    status: elements.get('today-strip-heading'),
    transparency: elements.get('today-strip-transparency'),
    date: elements.get('today-strip-date'),
    grid: elements.get('today-market-grid')
  };

  async function flush() {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    await new Promise(resolve => setImmediate(resolve));
  }

  return { nodes, flush, requestedUrls };
}

/** Boot and wait for the request to settle; returns the final strip nodes. */
async function runHomepage({ fetchResult = null, expectedDate = '', ...rest } = {}) {
  const headers = new Headers(expectedDate ? { 'x-market-expected-date': expectedDate } : {});
  const respond = () => (fetchResult
    ? Promise.resolve({ ok: true, headers, json: () => Promise.resolve(fetchResult) })
    : Promise.resolve({ ok: false, status: 503, json: () => Promise.reject(new Error('no body')) }));
  const boot = await bootHomepage({ ...rest, respond });
  await boot.flush();
  return { ...boot.nodes, requestedUrls: boot.requestedUrls };
}

test('A. published Market Close wins over the static fallback and shows its own session', async () => {
  const strip = await runHomepage({ fetchResult: marketPayload('2026-08-26', { ko: KO_LINE, en: EN_LINE }) });

  // Global Latest is requested alongside; this stub has no items for it.
  assert.deepEqual(strip.requestedUrls, ['/api/market/latest', '/api/market/global/latest']);
  assert.equal(strip.date.textContent, 'AUG 26');

  // Numbers come from the API, not from the 08-25 static file.
  assert.match(strip.grid.innerHTML, /6,808\.21/);
  assert.match(strip.grid.innerHTML, /▲ 0\.97%/);
  assert.doesNotMatch(strip.grid.innerHTML, /6,742\.74/);
  assert.equal(strip.grid.getAttribute('aria-busy'), null);
});

test('B. a failed market request falls back to the static file and its own date', async () => {
  const strip = await runHomepage({ fetchResult: null });

  assert.equal(strip.date.textContent, 'AUG 25');
  assert.match(strip.grid.innerHTML, /6,742\.74/);
  assert.doesNotMatch(strip.grid.innerHTML, /6,808\.21/);
});

test('C. a weekend market date is current data, not stale data', async () => {
  // Friday's close is what the API returns all weekend; nothing may downgrade it.
  const strip = await runHomepage({ fetchResult: marketPayload('2026-08-28', { ko: KO_LINE, en: EN_LINE }) });

  assert.equal(strip.date.textContent, 'AUG 28');
  assert.match(strip.grid.innerHTML, /6,808\.21/);

  // The weekend expectation is Friday, so the tag stays TODAY.
  const weekend = await runHomepage({ fetchResult: marketPayload('2026-08-28'), expectedDate: '2026-08-28' });
  assert.equal(weekend.tag.textContent, 'TODAY');
  assert.equal(weekend.status.hidden, true);

  // Freshness comes from the server's expectation, never from this browser's clock.
  const siteJs = await read('assets/site.js');
  assert.doesNotMatch(siteJs, /Asia\/Seoul/);
});

test('C2. a close older than the expected session reads LAST VERIFIED CLOSE and says so', async () => {
  const current = await runHomepage({ fetchResult: marketPayload('2026-09-17', { ko: KO_LINE, en: EN_LINE }), expectedDate: '2026-09-17' });
  assert.equal(current.tag.textContent, 'TODAY');
  assert.equal(current.date.textContent, 'SEP 17');
  assert.equal(current.status.hidden, true);

  const ko = await runHomepage({ fetchResult: marketPayload('2026-09-15', { ko: KO_LINE, en: EN_LINE }), expectedDate: '2026-09-16' });
  assert.equal(`${ko.tag.textContent} · ${ko.date.textContent}`, '마지막 검증 완료 · 9월 15일');
  assert.equal(ko.status.hidden, false);
  // The numbers still belong to the session on screen.
  assert.match(ko.grid.innerHTML, /6,808\.21/);

  const en = await runHomepage({ lang: 'en', fetchResult: marketPayload('2026-09-15', { ko: KO_LINE, en: EN_LINE }), expectedDate: '2026-09-18' });
  assert.equal(`${en.tag.textContent} · ${en.date.textContent}`, 'LAST VERIFIED CLOSE · SEP 15');
  assert.equal(en.status.hidden, false);
});

test('C3. without an expectation, or on the static fallback, the strip keeps TODAY', async () => {
  const noHeader = await runHomepage({ fetchResult: marketPayload('2026-09-15') });
  assert.equal(noHeader.tag.textContent, 'TODAY');
  assert.equal(noHeader.date.textContent, 'SEP 15');
  assert.equal(noHeader.status.hidden, true);

  const fallback = await runHomepage({ fetchResult: null, expectedDate: '2026-09-16' });
  assert.equal(fallback.tag.textContent, 'TODAY');
  assert.equal(fallback.date.textContent, 'AUG 25');
  assert.equal(fallback.status.hidden, true);
});

test('C4. a newly published close returns the strip to TODAY on the next load with no manual step', async () => {
  // 16:05 on 09-16 with 09-15 still the latest: LAST VERIFIED CLOSE.
  const stale = await runHomepage({ fetchResult: marketPayload('2026-09-15', { ko: KO_LINE, en: EN_LINE }), expectedDate: '2026-09-16' });
  assert.equal(`${stale.tag.textContent} · ${stale.date.textContent}`, '마지막 검증 완료 · 9월 15일');
  assert.equal(stale.status.hidden, false);

  // The 09-16 close is published; the same page code on the next load reads TODAY again.
  for (const lang of ['ko', 'en']) {
    const fresh = await runHomepage({ lang, fetchResult: marketPayload('2026-09-16', { ko: KO_LINE, en: EN_LINE }), expectedDate: '2026-09-16' });
    assert.equal(fresh.tag.textContent, 'TODAY');
    assert.equal(fresh.date.textContent, 'SEP 16');
    assert.equal(fresh.status.hidden, true);
  }
});

test('E. Korean and English render the same session and the same date', async () => {
  const payload = marketPayload('2026-08-26', { ko: KO_LINE, en: EN_LINE });
  const [ko, en] = await Promise.all([
    runHomepage({ lang: 'ko', fetchResult: payload }),
    runHomepage({ lang: 'en', fetchResult: payload })
  ]);

  assert.equal(ko.date.textContent, en.date.textContent);
  assert.equal(en.date.textContent, 'AUG 26');
});

test('the strip never mixes API numbers with static numbers', async () => {
  // An incomplete payload is rejected as a whole rather than topped up.
  const partial = marketPayload('2026-08-26', { ko: '살아남으면 안 되는 문장', en: 'must not survive' });
  delete partial.commodities_crypto.GOLD;
  const strip = await runHomepage({ fetchResult: partial });

  assert.equal(strip.date.textContent, 'AUG 25');
  assert.match(strip.grid.innerHTML, /6,742\.74/);
  assert.doesNotMatch(strip.grid.innerHTML, /6,808\.21/);
});

test('F. while the request is in flight nothing from the static fallback is painted', async () => {
  const pending = deferred();
  const { nodes, flush, requestedUrls } = await bootHomepage({
    respond: () => pending.promise.then(payload => ({ ok: true, json: () => Promise.resolve(payload) }))
  });
  // The request is already out; the DOM must still be the neutral placeholder.
  await flush();
  assert.deepEqual(requestedUrls, ['/api/market/latest', '/api/market/global/latest']);

  assert.equal(nodes.date.textContent, DASH);
  assert.notEqual(nodes.date.textContent, 'AUG 25');
  assert.doesNotMatch(nodes.grid.innerHTML, /6,742\.74|827\.15|1,386\.10|4\.70%|4,694\.60/);
  assert.equal(nodes.grid.getAttribute('aria-busy'), 'true');

  // Only once the published session arrives does anything render.
  pending.resolve(marketPayload('2026-08-26', { ko: KO_LINE, en: EN_LINE }));
  await flush();

  assert.equal(nodes.date.textContent, 'AUG 26');
  assert.match(nodes.grid.innerHTML, /6,808\.21/);
  assert.equal(nodes.grid.getAttribute('aria-busy'), null);
  assert.doesNotMatch(nodes.grid.innerHTML, /6,742\.74/);
});

test('F2. the English homepage holds the same neutral state while in flight', async () => {
  const pending = deferred();
  const { nodes, flush } = await bootHomepage({
    lang: 'en',
    respond: () => pending.promise.then(payload => ({ ok: true, json: () => Promise.resolve(payload) }))
  });
  await flush();

  assert.equal(nodes.date.textContent, DASH);
  assert.doesNotMatch(nodes.grid.innerHTML, /6,742\.74/);

  pending.resolve(marketPayload('2026-08-26', { ko: KO_LINE, en: EN_LINE }));
  await flush();

  assert.equal(nodes.date.textContent, 'AUG 26');
});

test('G. the fallback is painted only after the request actually fails', async () => {
  const pending = deferred();
  const { nodes, flush } = await bootHomepage({
    respond: () => pending.promise
  });
  await flush();

  // Still neutral: a slow failure is not an excuse to show the fallback early.
  assert.equal(nodes.date.textContent, DASH);
  assert.doesNotMatch(nodes.grid.innerHTML, /6,742\.74/);

  pending.resolve({ ok: false, status: 503, json: () => Promise.reject(new Error('no body')) });
  await flush();

  assert.equal(nodes.date.textContent, 'AUG 25');
  assert.match(nodes.grid.innerHTML, /6,742\.74/);
  assert.match(nodes.grid.innerHTML, /1,386\.10/);
  assert.equal(nodes.grid.getAttribute('aria-busy'), null);
});

test('G2. a rejected request also keeps the neutral state until it settles', async () => {
  const pending = deferred();
  const { nodes, flush } = await bootHomepage({
    respond: () => pending.promise.then(() => { throw new Error('network down'); })
  });
  await flush();
  assert.equal(nodes.date.textContent, DASH);

  pending.resolve(null);
  await flush();
  assert.equal(nodes.date.textContent, 'AUG 25');
});

test('site.js paints the strip exactly once, after the request settles', async () => {
  const siteJs = await read('assets/site.js');
  const body = siteJs.slice(siteJs.indexOf('function renderTodayMarket()'));
  const renderBody = body.slice(0, body.indexOf('\n  }') + 4);
  // No pre-fetch paint: every paintTodayStrip call sits inside the fetch continuation.
  assert.doesNotMatch(renderBody, /paintTodayStrip\(todayStripSession\(null\)\)/);
  assert.equal((renderBody.match(/paintTodayStrip\(/g) || []).length, 1);
  // The requests are made only when the server did not render the session,
  // and both settle before the single paint.
  assert.match(renderBody, /Promise\.all\(\[fetchPublishedMarketClose\(\), fetchGlobalLatest\(\)\]\)/);
  assert.match(renderBody, /return source\.then\(result => \{/);
});

test('homepage markup exposes the nodes the strip renders into', async () => {
  const [home, enHome] = await Promise.all([read('index.html'), read('en/index.html')]);
  for (const page of [home, enHome]) {
    assert.match(page, /id="today-strip-date"/);
    assert.match(page, /id="today-market-grid"/);
    assert.match(page, /id="today-strip-heading" hidden/);
    assert.match(page, /id="today-strip-tag"/);
  }
});

test('S. temporary transparency notice appears on 2026-09-18 when stale (KO and EN)', async () => {
  const koStrip = await runHomepage({
    lang: 'ko',

    fetchResult: marketPayload('2026-09-17'),
    expectedDate: '2026-09-18'
  });
  assert.equal(koStrip.transparency.hidden, false);
  assert.match(koStrip.transparency.innerHTML, /9월 18일 Market Close 안내/);
  assert.match(koStrip.transparency.innerHTML, /데이터 제공원 변경으로 인해 9월 18일 정규장 마감 데이터의 검증을 완료하지 못했습니다\./);
  assert.match(koStrip.transparency.innerHTML, /검증되지 않은 값을 임의로 보완하지 않기 위해 해당 일자의 Market Close는 제공하지 않습니다\./);
  assert.match(koStrip.transparency.innerHTML, /새로운 검증 절차를 적용 중이며 다음 거래일부터 정상 제공을 목표로 하고 있습니다\./);

  const enStrip = await runHomepage({
    lang: 'en',

    fetchResult: marketPayload('2026-09-17'),
    expectedDate: '2026-09-18'
  });
  assert.equal(enStrip.transparency.hidden, false);
  assert.match(enStrip.transparency.innerHTML, /Market Close Notice — Sep 18/);
  assert.match(enStrip.transparency.innerHTML, /Due to a change in one of our market data sources, we could not complete verification of the Sep 18 regular-session close\./);
  assert.match(enStrip.transparency.innerHTML, /We do not publish unverified or reconstructed figures, so Market Close data for this date will remain unavailable\./);
  assert.match(enStrip.transparency.innerHTML, /A revised verification process is being deployed for the next trading session\./);
});

test('T. temporary transparency notice is hidden when expected date is not 2026-09-18', async () => {
  const strip = await runHomepage({

    fetchResult: marketPayload('2026-09-17'),
    expectedDate: '2026-09-21'
  });
  assert.equal(strip.transparency.hidden, true);
  assert.equal(strip.transparency.innerHTML, '');
});

test('U. temporary transparency notice is hidden when 2026-09-18 is fresh (not stale)', async () => {
  const strip = await runHomepage({

    fetchResult: marketPayload('2026-09-18'),
    expectedDate: '2026-09-18'
  });
  assert.equal(strip.transparency.hidden, true);
  assert.equal(strip.transparency.innerHTML, '');
});

// Contract 1.2.0: a SOFT global indicator the payload itself declares
// unavailable reads "--"; it never pulls the static (older) value in.
function soft12(marketDate, unavailable) {
  const payload = marketPayload(marketDate, { ko: '1.2.0 문장', en: '1.2.0 line' });
  payload.meta.schema_version = '1.2.0';
  for (const code of unavailable) {
    const group = code === 'GOLD' ? 'commodities_crypto' : code === 'KOSPI' || code === 'KOSDAQ' ? 'indices' : 'rates_fx_volatility';
    payload[group][code] = { close: null, change: null, change_pct: null, data_state: 'unavailable' };
  }
  payload.section_status = { global_indicators: { status: 'partial', reason: 'source_unavailable', unavailable } };
  return payload;
}

test('P. 1.2.0 declared-unavailable USD/KRW keeps the live session and reads "--"', async () => {
  const strip = await runHomepage({ fetchResult: soft12('2026-08-26', ['USDKRW']) });
  assert.equal(strip.date.textContent, 'AUG 26');
  assert.match(strip.grid.innerHTML, /6,808\.21/);
  assert.match(strip.grid.innerHTML, /원\/달러<\/span><span class="today-figure"><span class="today-value">--<\/span>/);
  assert.doesNotMatch(strip.grid.innerHTML, /1,386\.10/);
  assert.doesNotMatch(strip.grid.innerHTML, /6,742\.74/);
});

test('P2. an undeclared gap in a 1.2.0 payload still falls back as a whole', async () => {
  const payload = soft12('2026-08-26', []);
  delete payload.commodities_crypto.GOLD;
  const strip = await runHomepage({ fetchResult: payload });
  assert.equal(strip.date.textContent, 'AUG 25');
  assert.doesNotMatch(strip.grid.innerHTML, /6,808\.21/);
});

test('P3. KOSPI can never be declared away: the session falls back as a whole', async () => {
  const strip = await runHomepage({ fetchResult: soft12('2026-08-26', ['KOSPI']) });
  assert.equal(strip.date.textContent, 'AUG 25');
  assert.doesNotMatch(strip.grid.innerHTML, /6,808\.21/);
});
