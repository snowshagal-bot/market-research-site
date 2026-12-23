// Rising and falling counts (2026-12-23). KRX counts limit-up stocks among the
// rising ones and limit-down stocks among the falling ones. The collector added
// them once more, so 12-23 was stored with 684 rising KOSPI stocks instead of
// 682. Every reader takes the counts and ratios from KRX's own rise, flat, fall.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { SqliteD1 } from './helpers/initial-html-fixtures.mjs';
import { normalizeBreadth } from '../functions/api/market/_shared.js';
import { onRequestGet as dateRequest } from '../functions/api/market/date.js';
import { onRequestGet as latestRequest } from '../functions/api/market/latest.js';
import { onRequestGet as rangeRequest } from '../functions/api/market/range.js';
import { onMarketPageRequest } from '../functions/_market-date-page.js';
import { marketBlogPost } from '../functions/_market-share-text.js';
import { marketPostCaption } from '../functions/_market-telegram.js';
import '../assets/locale.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [EXAMPLE, SHELL_KO, SHELL_EN] = await Promise.all([
  read('contracts/market_close/market_close.example.v1.2.0.json'), read('market/index.html'), read('en/market/index.html')
]);

// As stored on 2026-12-23 and 2026-11-09 (KOSDAQ: the wrong counts even named the wrong side).
const STORED = {
  '2026-11-09': {
    KOSPI: { upper_limit: 7, rise: 340, flat: 42, fall: 530, lower_limit: 0, rise_count: 347, fall_count: 530, rise_ratio: 347 / 919, fall_ratio: 530 / 919 },
    KOSDAQ: { upper_limit: 8, rise: 837, flat: 73, fall: 838, lower_limit: 1, rise_count: 845, fall_count: 839, rise_ratio: 845 / 1757, fall_ratio: 839 / 1757 }
  },
  '2026-12-23': {
    KOSPI: { upper_limit: 2, rise: 682, flat: 36, fall: 190, lower_limit: 0, rise_count: 684, fall_count: 190, rise_ratio: 684 / 910, fall_ratio: 190 / 910 },
    KOSDAQ: { upper_limit: 4, rise: 788, flat: 95, fall: 866, lower_limit: 0, rise_count: 792, fall_count: 866, rise_ratio: 792 / 1753, fall_ratio: 866 / 1753 }
  }
};

function record(date) {
  const payload = JSON.parse(EXAMPLE);
  payload.meta.market_date = date;
  payload.meta.status = 'final';
  payload.indices.KOSPI.change_pct = 1.2; // an up day: the summary line names the rising stocks
  for (const market of ['KOSPI', 'KOSDAQ']) Object.assign(payload.market_breadth[market], STORED[date][market], { source_date: date });
  return payload;
}

function site() {
  const db = new SqliteD1();
  db.database.prepare(`CREATE TABLE market_close_snapshots (market_date TEXT PRIMARY KEY, schema_version TEXT NOT NULL, generated_at TEXT NOT NULL, status TEXT NOT NULL, payload_json TEXT NOT NULL, published_at TEXT NOT NULL, auth_source TEXT NOT NULL, takeaway_ko TEXT NOT NULL DEFAULT '', takeaway_en TEXT NOT NULL DEFAULT '')`).run();
  for (const date of Object.keys(STORED)) {
    const payload = record(date);
    db.database.prepare(`INSERT INTO market_close_snapshots (market_date, schema_version, generated_at, status, payload_json, published_at, auth_source) VALUES (?, ?, ?, 'final', ?, ?, 'test')`)
      .run(date, payload.meta.schema_version, payload.meta.generated_at, JSON.stringify(payload), `${date}T07:10:00Z`);
  }
  return { COMMENTS_DB: db, ASSETS: { fetch: async request => new Response(new URL(request.url).pathname.startsWith('/en/') ? SHELL_EN : SHELL_KO) } };
}

test('normalizeBreadth: counts and ratios come from rise, flat and fall', () => {
  const payload = normalizeBreadth(record('2026-12-23'));
  const { KOSPI, KOSDAQ } = payload.market_breadth;
  assert.deepEqual([KOSPI.rise_count, KOSPI.fall_count, KOSPI.upper_limit], [682, 190, 2]);
  assert.equal(KOSPI.rise_ratio, 682 / 908);
  assert.equal(KOSPI.fall_ratio, 190 / 908);
  assert.deepEqual([KOSDAQ.rise_count, KOSDAQ.fall_count], [788, 866]);

  const once = structuredClone(payload);
  assert.deepEqual(normalizeBreadth(payload), once, 'a corrected record reads the same');
});

test('normalizeBreadth: a record without the three numbers is left alone', () => {
  assert.equal(normalizeBreadth(null), null);
  assert.deepEqual(normalizeBreadth({ market_breadth: null }), { market_breadth: null });
  const partial = { market_breadth: { KOSPI: { rise_count: 500, fall_count: 300, rise_ratio: 0.6, fall_ratio: 0.35 } } };
  assert.deepEqual(normalizeBreadth(structuredClone(partial)), partial);
  const empty = normalizeBreadth({ market_breadth: { KOSPI: { rise: 0, flat: 0, fall: 0 } } }).market_breadth.KOSPI;
  assert.deepEqual([empty.rise_ratio, empty.fall_ratio], [null, null]);
});

test('the APIs, the session pages, the blog text and the channel caption show 682, never 684', async () => {
  const env = site();
  const get = (handler, path) => handler({ request: new Request(`https://snowshagal.com${path}`), env });
  const day = await (await get(dateRequest, '/api/market/date?date=2026-12-23')).json();
  const latest = await (await get(latestRequest, '/api/market/latest')).json();
  for (const body of [day, latest]) {
    assert.equal(body.market_breadth.KOSPI.rise_count, 682);
    assert.equal(body.market_breadth.KOSPI.rise_ratio, 682 / 908);
    assert.equal(body.market_breadth.KOSDAQ.rise_count, 788);
  }

  const page = async path => (await onMarketPageRequest({ request: new Request(`https://snowshagal.com${path}`), env, next: async () => new Response('static') }, { loadPostsFn: async () => [] })).text();
  const korean = await page('/market/2026-12-23/');
  assert.match(korean, /코스피 682종목 상승\(75\.1%\)/);
  assert.match(korean, /상승 682 \(상한 2\)/);
  assert.doesNotMatch(korean, /684/);
  const english = await page('/en/market/2026-12-23/');
  assert.match(english, /682 KOSPI stocks/);
  assert.doesNotMatch(english, /684/);

  assert.match(marketBlogPost(day).body, /682/);
  assert.doesNotMatch(marketBlogPost(day).body, /684/);
  const caption = await marketPostCaption(env, '2026-12-23');
  assert.ok(caption);
  assert.doesNotMatch(caption, /684/);
});

test('the 5-session range averages the corrected counts and names the right side', async () => {
  const response = await rangeRequest({ request: new Request('https://snowshagal.com/api/market/range?period=1w'), env: site() });
  const body = JSON.stringify(await response.json());
  const averages = market => (340 * (market === 'KOSPI') + 837 * (market === 'KOSDAQ') + STORED['2026-12-23'][market].rise) / 2;
  assert.ok(body.includes(`"avg_rise_count":${averages('KOSPI')}`), body.slice(0, 300));
  assert.ok(body.includes(`"avg_rise_count":${averages('KOSDAQ')}`));
  // 11-09 KOSDAQ: 837 rose and 838 fell, so both sessions are decliner days.
  assert.match(body, /"advancer_dominant_sessions":0,"decliner_dominant_sessions":2/);
});
