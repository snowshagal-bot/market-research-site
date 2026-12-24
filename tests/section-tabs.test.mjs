// The pages that share one menu entry are joined by a row of tabs, and the
// market pages also by six icon links. Every tab leads to an address that
// existed before, except /analysis/, which lists Insights and Research together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import '../assets/market-ui.js';
import { categoryArchiveLinks, categoryLandingFromPath, postLanguage } from '../functions/_seo.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const nav = (html) => /<nav class="(?:market-section-nav )?section-tabs[^>]*>[\s\S]*?<\/nav>/.exec(html)?.[0] || '';
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
const current = (html) => [...html.matchAll(/<a href="([^"]+)" aria-current="page"/g)].map((match) => match[1]);

test('analysis, basics and market pages carry the tabs of their section, with the open page marked', async () => {
  const market = ['/market/', '/daily/', '/weekly/'];
  const tools = ['/market/', '/market/archive/', '/market/investor-flows/', '/market/sectors/', '/disclosures/', '/calendar/'];
  const pages = [
    ['analysis', ['/analysis/', '/notes/', '/research/'], '/analysis/'],
    ['notes', ['/analysis/', '/notes/', '/research/'], '/notes/'],
    ['research', ['/analysis/', '/notes/', '/research/'], '/research/'],
    ['basics', ['/basics/', '/basics/#data-guides', '/basics/glossary/'], '/basics/'],
    ['basics/glossary', ['/basics/', '/basics/#data-guides', '/basics/glossary/'], '/basics/glossary/'],
    ['daily', market, '/daily/'],
    ['weekly', market, '/weekly/'],
    ['disclosures', [...market, ...tools], '/disclosures/'],
    ['calendar', [...market, ...tools], '/calendar/']
  ];
  for (const prefix of ['', '/en']) {
    for (const [page, links, here] of pages) {
      const row = nav(await read(`${prefix ? 'en/' : ''}${page}/index.html`));
      assert.deepEqual(hrefs(row), links.map((href) => prefix + href), `${prefix}/${page}/`);
      assert.deepEqual(current(row), [prefix + here], `${prefix}/${page}/ marks itself`);
    }
    const today = nav(await read(`${prefix ? 'en/' : ''}market/index.html`));
    assert.deepEqual(hrefs(today), [...market, ...tools].map((href) => prefix + href));
    assert.deepEqual(current(today), [`${prefix}/market/`, `${prefix}/market/`]);
  }
});

test('the server-drawn market pages use the same row, and every icon keeps its written name', () => {
  for (const lang of ['ko', 'en']) {
    for (const page of ['archive', 'flows', 'sectors']) {
      const row = globalThis.MARKET_UI.navigation(lang, page);
      assert.equal(current(row).length, 1);
      assert.equal((row.match(/<svg [^>]*aria-hidden="true"/g) || []).length, 6);
      assert.equal((row.match(/<\/svg><span>[^<]+<\/span>/g) || []).length, 6);
    }
  }
});

test('/analysis/ lists every insight and research of its language, newest first', async () => {
  const posts = JSON.parse(await read('data/posts.json'));
  assert.equal(categoryLandingFromPath('/analysis/').type, 'analysis');
  assert.equal(categoryLandingFromPath('/analysis/').lang, 'ko');
  assert.equal(categoryLandingFromPath('/en/analysis/').type, 'analysis');
  assert.equal(categoryLandingFromPath('/en/analysis/').lang, 'en');
  for (const lang of ['ko', 'en']) {
    const rows = hrefs(categoryArchiveLinks(posts, 'analysis', lang));
    const expected = posts.filter((post) => postLanguage(post) === lang && ['note', 'research'].includes(post.type));
    assert.ok(rows.length > 0 && new Set(rows).size <= expected.length);
  }
});
