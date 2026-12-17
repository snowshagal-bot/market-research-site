import assert from 'node:assert/strict';
import test from 'node:test';

import { syncDisclosureCompanyNames } from '../functions/api/disclosures/_company-names.js';
import { loadDisclosureFeed } from '../functions/api/disclosures/_feed-data.js';
import { renderDisclosureFeed } from '../functions/_initial-html.js';
import { seededDatabase } from './helpers/initial-html-fixtures.mjs';

const NOW = new Date('2026-09-16T09:00:00Z');
const SAMSUNG = '00126380';

const row = (db, sql, ...args) => db.database.prepare(sql).get(...args);

async function fixture() {
  const db = await seededDatabase();
  // The seed gives every filing one corp_code; give Samsung its own and the
  // unpublished filing another, so lookups can be told apart.
  db.exec(`UPDATE disclosure_filings SET corp_code = '${SAMSUNG}' WHERE rcept_no = '20260916000002'`);
  db.exec(`UPDATE disclosure_filings SET corp_code = '09999999', stock_code = '222222' WHERE rcept_no = '20260916000009'`);
  return db;
}

function dart(names, calls = []) {
  return async url => {
    const corpCode = new URL(url).searchParams.get('corp_code');
    calls.push(corpCode);
    const entry = names[corpCode];
    if (entry instanceof Error) throw entry;
    return { ok: true, json: async () => ({ status: '000', corp_code: corpCode, stock_code: entry?.stock ?? '', corp_name_eng: entry?.name ?? '' }) };
  };
}

test('the sync stores DART English names once per published company and waits a day after a miss', async () => {
  const db = await fixture();
  try {
    const calls = [];
    const env = { OPENDART_API_KEY: 'test-key' };
    const names = { [SAMSUNG]: { stock: '005930', name: 'SAMSUNG ELECTRONICS CO,.LTD' } };
    // 00123456 is answered with no English name (stock code matches the latest filing).
    names['00123456'] = { stock: row(db, `SELECT MAX(stock_code) AS s FROM disclosure_filings WHERE corp_code = '00123456' AND publish_status = 'auto' AND superseded_by = ''`).s, name: '' };
    const first = await syncDisclosureCompanyNames(db, { env, now: NOW, fetchImpl: dart(names, calls) });
    assert.equal(first.status, 'ok');
    assert.deepEqual(calls.sort(), ['00123456', SAMSUNG], 'unpublished filings are never looked up');
    assert.equal(first.updated, 1);
    assert.equal(first.unavailable, 1);
    assert.equal(row(db, `SELECT corp_name_en FROM disclosure_company_names WHERE corp_code = ?`, SAMSUNG).corp_name_en, 'SAMSUNG ELECTRONICS CO,.LTD');

    const again = await syncDisclosureCompanyNames(db, { env, now: NOW, fetchImpl: dart(names, calls) });
    assert.equal(again.attempted, 0, 'the same day asks nothing again');

    calls.length = 0;
    const tomorrow = new Date(NOW.getTime() + 24 * 3600 * 1000);
    names[SAMSUNG].name = 'SOMETHING ELSE';
    await syncDisclosureCompanyNames(db, { env, now: tomorrow, fetchImpl: dart(names, calls) });
    assert.deepEqual(calls, ['00123456'], 'only the company with no name is asked again');
    assert.equal(row(db, `SELECT corp_name_en FROM disclosure_company_names WHERE corp_code = ?`, SAMSUNG).corp_name_en, 'SAMSUNG ELECTRONICS CO,.LTD');
  } finally { db.close(); }
});

test('a failed or mismatched answer stores no name and reports an error', async () => {
  const db = await fixture();
  try {
    const names = { [SAMSUNG]: { stock: '999999', name: 'WRONG COMPANY' }, '00123456': new Error('boom') };
    const result = await syncDisclosureCompanyNames(db, { env: { OPENDART_API_KEY: 'k' }, now: NOW, fetchImpl: dart(names) });
    assert.equal(result.status, 'error');
    assert.equal(result.updated, 0);
    assert.doesNotMatch(result.error, /k=|crtfc_key/);
    assert.equal(row(db, `SELECT count(*) AS n FROM disclosure_company_names WHERE corp_name_en != ''`).n, 0);
    const noKey = await syncDisclosureCompanyNames(db, { env: {}, now: NOW, fetchImpl: () => assert.fail('no key, no fetch') });
    assert.equal(noKey.status, 'pending');
  } finally { db.close(); }
});

test('the feed shows stored English company names and keeps the Korean name where DART has none', async () => {
  const db = await fixture();
  try {
    db.exec(`INSERT INTO disclosure_company_names (corp_code, stock_code, corp_name_en, checked_date, updated_at) VALUES
      ('${SAMSUNG}', '005930', 'SAMSUNG ELECTRONICS CO,.LTD', '2026-09-16', 'x'),
      ('00123456', '', '', '2026-09-16', 'x')`);
    const on = await loadDisclosureFeed({ COMMENTS_DB: db }, { queryDate: '2026-09-16', showAll: true, now: NOW });
    const samsung = on.items.find(item => item.fact.corpName === '삼성전자');
    assert.equal(samsung.fact.corpNameEn, 'SAMSUNG ELECTRONICS CO,.LTD');
    assert.ok(on.items.filter(item => item !== samsung).every(item => item.fact.corpNameEn === null));

    const en = renderDisclosureFeed(on, { lang: 'en', isExpanded: true });
    assert.match(en, /<strong class="disclosure-corp-name">SAMSUNG ELECTRONICS CO,\.LTD<\/strong>/);
    assert.match(en, /<p class="disclosure-report-title-alt" lang="ko">삼성전자 · \[기재정정\]단일판매ㆍ공급계약체결<\/p>/);
    assert.match(en, /<strong class="disclosure-corp-name">셀트리온<\/strong>/, 'no English name: the Korean name stays');
    const ko = renderDisclosureFeed(on, { lang: 'ko', isExpanded: true });
    assert.match(ko, /<strong class="disclosure-corp-name">삼성전자<\/strong>/);
    assert.match(ko, /<p class="disclosure-report-title-alt" lang="en">SAMSUNG ELECTRONICS CO,\.LTD · \[Amended\] Single Sales or Supply Contract<\/p>/);

    db.exec(`UPDATE disclosure_company_names SET corp_name_en = '<img src=x onerror=alert(1)>' WHERE corp_code = '${SAMSUNG}'`);
    const hostile = await loadDisclosureFeed({ COMMENTS_DB: db }, { queryDate: '2026-09-16', showAll: true, now: NOW });
    assert.doesNotMatch(renderDisclosureFeed(hostile, { lang: 'en', isExpanded: true }), /<img src=x/);

    const off = await loadDisclosureFeed({ COMMENTS_DB: db, DISCLOSURE_TITLE_EN: 'off' }, { queryDate: '2026-09-16', showAll: true, now: NOW });
    assert.ok(off.items.every(item => !('corpNameEn' in item.fact)));
  } finally { db.close(); }
});
