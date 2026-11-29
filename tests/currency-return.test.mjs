import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { onRequest } from '../functions/_middleware.js';
import { sitemapXml } from '../functions/_seo.js';
import { EXAMPLE, validateAssumptions, calculateReturn, displayHundredths, assumptionFragment, readAssumptionFragment } from '../assets/currency-return-model.mjs';

const exact = (actual, numerator, denominator = 1n) => {
  assert.equal(actual.numerator * denominator, numerator * actual.denominator);
};
const calculate = inputs => {
  const { values, errors } = validateAssumptions(inputs);
  assert.deepEqual(errors, {});
  return calculateReturn(values);
};

test('USD 100 ledger independently reconciles default scenarios and FX interaction', () => {
  const output = calculate(EXAMPLE);
  exact(output.investedKrw, 130000n);
  exact(output.endKrw, 145600n);
  exact(output.base.endUsd, 104n);
  exact(output.breakEven, 1456n);
  exact(output.krwReturn, 3n, 25n);
  exact(output.quoteChange, 1n, 13n);
  exact(output.currencyReturn, -1n, 14n);
  exact(output.base.usdReturn, 1n, 25n);
  exact(output.base.fxImpact, -2n, 25n);
  for (const [row, rate, n, d, expected] of [
    [output.scenarios[0], 1250n, 2912n, 25n, 1648n],
    [output.scenarios[1], 1400n, 104n, 1n, 400n],
    [output.scenarios[2], 1500n, 1456n, 15n, -293n]
  ]) {
    exact(row.rate, rate);
    exact(row.endUsd, n, d);
    assert.equal(displayHundredths(row.usdReturn, 100n), expected);
  }
});

test('quote, currency and asset effects preserve exact signs including full loss and break-even', () => {
  for (const [r, s0, s1, n, d] of [
    ['10', '1300', '1430', 0n, 1n], ['-20', '1000', '800', 0n, 1n],
    ['12', '1300', '1300', 3n, 25n], ['-100', '1300', '1200', -1n, 1n],
    ['0', '1000', '1250', -1n, 5n], ['10000', '1000000', '0.01', 10099999999n, 1n]
  ]) exact(calculate({ r, s0, s1 }).base.usdReturn, n, d);
  assert.equal(calculate({ ...EXAMPLE, r: '-100' }).breakEven, null);
  exact(calculate({ ...EXAMPLE, r: '-100' }).base.fxImpact, 0n);
  const move = calculate({ r: '0', s0: '1000', s1: '1250' });
  exact(move.quoteChange, 1n, 4n);
  exact(move.currencyReturn, -1n, 5n);
  exact(move.base.fxImpact, -1n, 5n);
});

test('round half-up only for display and preserve micro gains and losses', () => {
  assert.equal(displayHundredths({ numerator: 125n, denominator: 1000n }), 13n);
  assert.equal(displayHundredths({ numerator: -125n, denominator: 1000n }), -13n);
  assert.equal(displayHundredths({ numerator: -124n, denominator: 1000n }), -12n);
  const tiny = calculate({ r: '0', s0: '1300', s1: '1300.01' }).base.usdReturn;
  assert(tiny.numerator < 0n);
  assert.equal(displayHundredths(tiny, 100n), 0n);
  for (const [s0, s1, isGain] of [['1300.04', '1430.04', true], ['1300.06', '1430.07', false]]) {
    const result = calculate({ r: '10', s0, s1 });
    assert.equal(displayHundredths(result.breakEven), BigInt(s1.replace('.', '')));
    assert.equal(result.base.usdReturn.numerator > 0n, isGain);
    assert.equal(displayHundredths(result.base.usdReturn, 100n), 0n);
  }
});

test('validation rejects malformed and out-of-range inputs and isolates optional fields', () => {
  for (const raw of ['NaN', 'Infinity', '1e3', '12,34', '1.001', '1,000,00', '1 300', '1.']) {
    assert.equal(validateAssumptions({ ...EXAMPLE, s0: raw }).errors.s0, 'format', raw);
  }
  for (const raw of ['0', '-1', '1000000.01']) {
    assert.equal(validateAssumptions({ ...EXAMPLE, s0: raw }).errors.s0, 'range', raw);
  }
  for (const raw of ['-100.01', '+10,000.01']) {
    assert.equal(validateAssumptions({ ...EXAMPLE, r: raw }).errors.r, 'range', raw);
  }
  const sample = validateAssumptions({ r: ' +10,000 ', s0: '0.01', s1: '1,000,000', a: '', b: '-2' });
  assert.deepEqual(sample, { values: { r: 1000000n, s0: 1n, s1: 100000000n }, errors: { b: 'range' } });
  assert.equal(validateAssumptions({ ...EXAMPLE, s1: '' }).errors.s1, 'required');
  const rows = calculate({ ...EXAMPLE, a: '', b: '1400' }).scenarios;
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].usdReturn, rows[1].usdReturn);
});

test('fraction invariants hold across valid cases and scaled opening and closing quotes', () => {
  for (const r of ['-99.99', '-20', '0', '12', '10000']) {
    const rows = [17, 20, 30].map(s1 => calculate({ r, s0: '23', s1: String(s1) }));
    const assetFactor = 10000n + validateAssumptions({ r }).values.r;
    for (const [i, result] of rows.entries()) {
      const { numerator: n, denominator: d } = result.base.usdReturn;
      const s1 = BigInt([17, 20, 30][i]);
      assert.equal((n + d) * s1 * 10000n, assetFactor * 23n * d);
      exact(result.base.fxImpact, assetFactor * (23n - s1), 10000n * s1);
      exact(calculate({ r, s0: '230', s1: String(s1 * 10n) }).base.usdReturn, n, d);
    }
    const [a, b, c] = rows.map(row => row.base.usdReturn);
    assert(a.numerator * b.denominator > b.numerator * a.denominator);
    assert(b.numerator * c.denominator > c.numerator * b.denominator);
  }
});

test('fragment version, exact fields, size and round trip; ordinary anchors stay ordinary', () => {
  const { values } = validateAssumptions({ r: '-12.50', s0: '1,300', s1: '1,400.01', b: '1500' });
  const hash = assumptionFragment(values);
  assert.equal(hash, '#v=1&r=-12.5&s0=1300&s1=1400.01&b=1500');
  const restored = readAssumptionFragment(hash);
  assert.equal(restored.state, 'valid');
  assert.deepEqual(validateAssumptions(restored.inputs).values, values);
  for (const input of [
    '#v=2&r=0&s0=1&s1=1', '#v=1&r=0&r=1&s0=1&s1=1', '#v=1&r=0&s0=1',
    '#v=1&r=0&s0=0&s1=1', '#v=1&r=0&s0=1&s1=1&a=', '#v=1&r=0&s0=1&s1=1&x=2',
    '#v=1&r=%30&s0=1&s1=1', '#v=1&r=0&s0=1&s1=1&b=1=2',
    '#v=1&r=' + '0'.repeat(300) + '&s0=1&s1=1'
  ]) assert.equal(readAssumptionFragment(input).state, 'invalid', input);
  for (const anchor of ['', '#my-library', '#method']) assert.equal(readAssumptionFragment(anchor).state, 'anchor');
});

test('standalone tool canonicals, sitemap alternates, no analytics even on the production hostname', async () => {
  const sitemap = sitemapXml([]);
  const paths = ['/tools/krw-usd-return/', '/en/tools/krw-usd-return/'];
  for (const path of paths) {
    const url = new URL(path, 'https://snowshagal.com');
    const html = await readFile(new URL('..' + path + 'index.html', import.meta.url), 'utf8');
    assert(html.includes('rel="canonical" href="' + url.href + '"'));
    const entry = sitemap.split('<url>').find(entry => entry.startsWith('<loc>' + url.href + '</loc>'));
    assert(entry && !entry.includes('<lastmod>'));
    for (const [lang, alternate] of [['ko', paths[0]], ['en', paths[1]], ['x-default', paths[0]]]) {
      assert(html.includes('hreflang="' + lang + '" href="https://snowshagal.com' + alternate + '"'));
      assert(entry.includes('hreflang="' + lang + '" href="https://snowshagal.com' + alternate + '"'));
    }
    const response = await onRequest({
      request: new Request(url), env: {},
      next: () => new Response(html, { headers: { 'content-type': 'text/html' } })
    });
    assert.equal(await response.text(), html);
    assert.match(response.headers.get('content-security-policy'), /script-src 'self'; connect-src 'none'/);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  }
});
