import { readFile, writeFile } from 'node:fs/promises';
import '../assets/market-ui.js';

const readJson = async path => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
const { marketCompanyIdentity, marketCompanyLabel } = globalThis.MARKET_UI;
const tickerPattern = /^[0-9A-Z]{6}$/;
const listedMarkets = new Set(['KOSPI Market', 'KOSDAQ Market', 'KONEX Market']);
const dartSite = 'https://englishdart.fss.or.kr';

// Stock abbreviations reviewed against the issuer profile and its corporate code.
// An earlier registered business name is recorded separately, never as an alias.
const reviewed = {
  '00118345': ['DI동일'],
  '00158963': ['유나이티드제약'],
  '00426086': ['TKG휴켐스'],
  '01428203': ['KCC글라스']
};
const formerNames = new Map([['381970', ['케이카']]]);
const preferred = new Set(['001527', '004545', '005935', '014825', '014915', '019175', '097955', '36328K', '37550L']);

const unpack = value => typeof value === 'string' ? JSON.parse(value) : value;
function snapshotRows(snapshot) {
  const shorts = unpack(snapshot.shorts) || {};
  const rankings = unpack(snapshot.rankings)?.markets || {};
  const concentration = unpack(snapshot.concentration) || {};
  return {
    market_cap: unpack(snapshot.cap) || [],
    short_selling: [...(shorts.top5_by_value || []), ...(shorts.top5_by_ratio || [])],
    concentration: Object.values(concentration).flatMap(side => Object.values(side || {})),
    top_gainers: Object.values(rankings).flatMap(market => market.top_gainers || []),
    top_losers: Object.values(rankings).flatMap(market => market.top_losers || []),
    top_turnover: Object.values(rankings).flatMap(market => market.top_turnover || [])
  };
}

const quotesIn = snapshots => snapshots.flatMap(snapshot => Object.entries(snapshotRows(snapshot)).flatMap(([section, rows]) =>
  rows.filter(Boolean).map(item => ({
    date: snapshot.market_date, section,
    ticker: String(item.ticker ?? item.top_ticker ?? ''),
    name: String(item.name ?? item.top_name ?? '')
  }))
));

async function dartPost(endpoint, params) {
  const response = await fetch(dartSite + endpoint, {
    method: 'POST',
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(`DART profile request returned HTTP ${response.status}`);
  return response.text();
}

function cleanCell(value) {
  const entities = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };
  return String(value ?? '').replace(/<[^>]*>/g, '')
    .replace(/&amp;|&quot;|&#39;|&lt;|&gt;|&nbsp;|&#\d+;/g, match => entities[match] ?? String.fromCodePoint(Number(match.slice(2, -1))))
    .trim().replace(/\s+/g, ' ');
}

async function corpProfile(corpCode) {
  const body = await dartPost('/dsbc001/select.ax', { selectKey: corpCode });
  const field = label => {
    const heading = `<label>${label}</label>`;
    const index = body.indexOf(heading);
    return index < 0 ? '' : cleanCell(body.slice(index + heading.length).match(/<td[^>]*>([\s\S]*?)<\/td>/i)?.[1]);
  };
  if (!body.includes('<label>Company Code</label>')) throw new Error('Unexpected DART profile response');
  return {
    corpCode, corp: body.match(/viewFilings\('(\d{8})'/)?.[1],
    ticker: field('Company Code'), ko: field('Company Name (Korean)'),
    en: field('Company Name (English)'), market: field('Market Listing')
  };
}

async function corpCodesFor(ticker) {
  const body = await dartPost('/dsbc001/search.ax', {
    textCrpNm: ticker, currentPage: '1', corpTypeAll: 'all', businessCode: 'all'
  });
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([, row]) => {
    const corp = row.match(/javascript:select\('(\d{8})'\);/)?.[1];
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(([, value]) => cleanCell(value));
    return corp && cells.includes(ticker) ? [corp] : [];
  });
}

const matches = (ticker, profile) => profile.ticker === ticker && /^\d{8}$/.test(profile.corp)
  && profile.corp === profile.corpCode && listedMarkets.has(profile.market);

async function collectProfiles(tickers, filings) {
  const hints = new Map();
  for (const { stock_code, corp_code } of filings) {
    if (!tickerPattern.test(stock_code) || !/^\d{8}$/.test(corp_code)) continue;
    if (!hints.has(stock_code)) hints.set(stock_code, new Set());
    hints.get(stock_code).add(corp_code);
  }
  const profiles = new Map();
  const pending = tickers.values();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const ticker of pending) {
      const found = [];
      for (const code of hints.get(ticker) || []) found.push(await corpProfile(code));
      if (!found.some(profile => matches(ticker, profile) && profile.en)) {
        for (const id of await corpCodesFor(ticker)) {
          if (!found.some(profile => profile.corpCode === id)) found.push(await corpProfile(id));
        }
      }
      profiles.set(ticker, found);
      await new Promise(resolve => setTimeout(resolve, 180));
    }
  }));
  return tickers.map(ticker => ({ ticker, found: profiles.get(ticker) }));
}

function buildRegistry(profiles, filings, quotes) {
  const result = {};
  for (const { ticker, found } of profiles) {
    if (!tickerPattern.test(ticker) || !Array.isArray(found)) throw new Error('Invalid profile export');
    const exact = found.filter(profile => matches(ticker, profile));
    if (exact.length !== 1) continue;
    const profile = exact[0];
    if (!profile.ko || !/\p{Script=Latin}/u.test(profile.en) || /\p{Script=Hangul}/u.test(profile.en)) continue;

    // D1 corp_name is the issuer label supplied with an OpenDART filing.
    // Only current, observed labels are accepted. Older filing names are retained in the audit.
    const current = filings.filter(row => row.stock_code === ticker && row.corp_code === profile.corp)
      .sort((a, b) => String(b.latest).localeCompare(String(a.latest)));
    const recent = current.filter(row => row.latest && row.latest === current[0].latest);
    const observed = new Set(quotes.filter(row => row.ticker === ticker).map(row => marketCompanyIdentity(row.name)));
    const former = new Set((formerNames.get(ticker) || []).map(marketCompanyIdentity));
    const names = new Set([marketCompanyIdentity(profile.ko)]);
    for (const name of [...recent.map(row => row.corp_name), ...reviewed[profile.corp] || []]) {
      const key = marketCompanyIdentity(name);
      if (observed.has(key) && !former.has(key)) names.add(key);
    }
    result[ticker] = [[...names].sort(), profile.en, profile.corp];
  }
  return result;
}

const previous = new Set(['000660', '005380', '005930', '005935', '009150', '013890', '012450', '028260', '034020', '035420', '042660', '042700', '047810', '055550', '068270', '095340', '095570', '105560', '207940', '329180', '373220', '402340']);
const previousSsr = new Set([...previous].filter(ticker => !['013890', '042700', '047810', '095340', '095570'].includes(ticker)));
const before = (row, names) => names.has(row.ticker) || Boolean(row.name && row.name !== row.ticker && !/[\u3131-\u318e\uac00-\ud7a3]/.test(row.name));
const after = row => marketCompanyLabel(row, 'en').source;
const tally = rows => ({
  total: rows.length,
  before_browser: rows.filter(row => before(row, previous)).length,
  before_ssr: rows.filter(row => row.section !== 'concentration' && before(row, previousSsr)).length,
  after: rows.filter(row => after(row) !== 'ticker').length,
  official_labels: rows.filter(row => after(row) === 'dart').length,
  original_labels: rows.filter(row => after(row) === 'original').length,
  brand_labels: rows.filter(row => after(row) === 'brand').length
});
const unique = rows => [...new Map(rows.map(row => [row.ticker + '|' + row.name, row])).values()];

const [inputPath, profilesPath, auditPath] = process.argv.slice(2);
if (!inputPath || !profilesPath || !auditPath) {
  throw new Error('Usage: node scripts/build-market-company-data.mjs <D1 JSON export> <DART profiles JSON> <audit JSON> [--fetch-profiles]');
}
const [snapshots, issuers] = await readJson(inputPath);
const quotes = quotesIn(snapshots.results).filter(row => tickerPattern.test(row.ticker));
const tickers = [...new Set(quotes.map(row => row.ticker))].sort();
if (!tickers.length) throw new Error('No listed Market quote identities found in input');
const profiles = process.argv.includes('--fetch-profiles') ? await collectProfiles(tickers, issuers.results) : await readJson(profilesPath);
if (profiles.some(profile => profile.error) || tickers.some(ticker => !profiles.some(profile => profile.ticker === ticker))) {
  throw new Error('Incomplete profile export. Resolve upstream errors before replacing the registry.');
}
if (process.argv.includes('--fetch-profiles')) await writeFile(profilesPath, JSON.stringify(profiles, null, 2) + '\n');
const registry = buildRegistry(profiles, issuers.results, quotes);
globalThis.MARKET_COMPANY_DATA = registry;
const sessions = [...new Set(quotes.map(row => row.date))].sort();
const latest = quotes.filter(row => row.date === sessions.at(-1));
const exceptions = unique(quotes).flatMap(row => {
  let type;
  if (preferred.has(row.ticker) || /우(?:[B-C]|\(전환\))?$/.test(row.name) && !registry[row.ticker]) type = 'preferred_or_convertible_preferred';
  else if (/리츠(?:$|[0-9])|\bREITS?\b/i.test(row.name)) type = 'reit';
  else if (/\bETF\b|\bETN\b/i.test(row.name)) type = 'fund_or_note';
  else if (formerNames.has(row.ticker)) type = 'rename_review';
  else if (after(row) === 'ticker') type = registry[row.ticker] ? 'unverified_security_name' : 'no_exact_active_profile';
  if (!type) return [];
  return [{ ticker: row.ticker, name: row.name, type, label: marketCompanyLabel(row, 'en').text,
    source: after(row), corp_code: registry[row.ticker]?.[2] || null }];
});
const audit = {
  sessions: { count: sessions.length, first: sessions[0], latest: sessions.at(-1) },
  verified_profiles: Object.keys(registry).length,
  unique_all: tally(unique(quotes)), unique_latest: tally(unique(latest)), appearances_all: tally(quotes), appearances_latest: tally(latest),
  sections: Object.fromEntries(Object.keys(snapshotRows(snapshots.results[0])).map(section => [section, tally(quotes.filter(row => row.section === section))])),
  missing: exceptions.filter(item => item.source === 'ticker'),
  exceptions
};

const rows = Object.keys(registry).sort().map(ticker => `    ${JSON.stringify(ticker)}: ${JSON.stringify(registry[ticker])}`);
await writeFile(new URL('../assets/market-company-data.js', import.meta.url),
  '// Generated by scripts/build-market-company-data.mjs from FSS DART Company Profiles.\n'
  + '// Each security maps to [verified Korean identity keys, official English name, DART corp code].\n'
  + '(function (root) {\n  root.MARKET_COMPANY_DATA = {\n' + rows.join(',\n')
  + '\n  };\n})(typeof window === \'undefined\' ? globalThis : window);\n');
await writeFile(auditPath, JSON.stringify(audit, null, 2) + '\n');
console.log(JSON.stringify({ ...audit, exceptions: audit.exceptions.length }, null, 2));
