import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import '../assets/locale.js';
import '../assets/home-editorial.js';

const { renderEdition, renderGuides } = globalThis.HOME_EDITORIAL;
const posts = JSON.parse(await readFile(new URL('../data/posts.json', import.meta.url), 'utf8'));

test('real publications appear only once across the editorial placements in each language', () => {
  for (const lang of ['ko','en']) {
    const html = renderEdition(posts, lang);
    for (const type of ['note','research','basics']) {
      const block = html.split('aria-labelledby="edition-'+type+'"')[1].split('</section>')[0];
      assert.equal((block.match(/class="edition-card"/g) || []).length, 3, lang+' '+type);
    }
    const hrefs = [...html.matchAll(/(?:class="edition-list-link" href="|class="edition-card" href="|<h2><a href=")([^"]+)"/g)].map(match => match[1]);
    assert.equal(hrefs.length, 17);
    assert.equal(new Set(hrefs).size, hrefs.length);
    assert.ok(hrefs.every(href => !href.endsWith('.html') && href.startsWith(lang === 'en' ? '/reports/en/' : '/reports/') && (lang === 'en' || !href.startsWith('/reports/en/'))));
  }
});

test('no eligible local post creates no invented lead, numbers, summary or date', () => {
  const foreign = { type:'research', lang:'en', title:'Foreign', href:'reports/en/foreign.html' };
  assert.equal(renderEdition([foreign], 'ko'), '');
  const html = renderEdition([{ type:'note', title:'Actual title', subtitle:'Not an editorial summary', href:'reports/local.html' }], 'ko');
  assert.match(html, /Actual title/);
  assert.doesNotMatch(html, /Foreign|editorial summary|edition-lead-summary|<time|<img/);
});

test('regular commentary, market tools and educational destinations use actual locale paths', () => {
  for (const lang of ['ko', 'en']) {
    const prefix = lang === 'en' ? '/en' : '';
    const html = renderEdition(posts, lang);
    for (const path of ['/daily/', '/weekly/', '/notes/', '/research/', '/basics/#data-guides', '/basics/glossary/', '/market/investor-flows/', '/market/archive/', '/market/sectors/', '/disclosures/', '/calendar/']) {
      assert.ok(html.includes('href="'+prefix+path+'"'), path);
    }
  }
});

test('data guides come from localized published Basics metadata', () => {
  for (const lang of ['ko','en']) {
    const markup = renderGuides(posts, lang);
    const rendered = [...markup.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
    const source = posts.filter(post => post.type === 'basics' && (post.lang || 'ko') === lang && /\/basics-data-guide-/.test(post.href));
    assert.ok(source.length >= 3);
    assert.deepEqual(new Set(rendered), new Set(source.map(post => '/'+post.href.replace(/\.html$/, ''))));
  }
});
