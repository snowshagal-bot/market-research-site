import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import '../assets/locale.js';
import '../assets/home-editorial.js';

const { renderEdition, renderGuides } = globalThis.HOME_EDITORIAL;
const posts = JSON.parse(await readFile(new URL('../data/posts.json', import.meta.url), 'utf8'));

const cards = html => [...html.matchAll(/<a class="feat-card" href="([^"]+)"/g)].map(match => match[1]);
const panel = (html, key) => html.split(`data-latest-panel="${key}"`)[1]?.split('</div><div data-latest-panel')[0] || '';
const listed = html => [...html.matchAll(/class="edition-list-link" href="([^"]+)"/g)].map(match => match[1]);
const clean = post => '/'+post.href.replace(/\.html$/, '');

test('five featured reports, newest four Insights then the newest Research, and none of them again under All', () => {
  for (const lang of ['ko', 'en']) {
    const html = renderEdition(posts, lang);
    const byHref = new Map(posts.map(post => [clean(post), post]));
    const front = cards(html);
    assert.deepEqual(front.map(href => byHref.get(href).type), ['note', 'note', 'note', 'note', 'research']);
    const all = listed(panel(html, 'all'));
    assert.equal(all.length, 5);
    assert.equal(new Set([...front, ...all]).size, 10);
    for (const href of [...front, ...listed(html)]) assert.equal(byHref.get(href).lang === 'en' ? 'en' : 'ko', lang, href);
  }
});

test('every tab is in the HTML with five posts of its own kind, and only the first is shown', () => {
  const kinds = { research: ['research'], note: ['note'], basics: ['basics'], daily: ['daily', 'weekly'] };
  const paths = { research: '/research/', note: '/notes/', basics: '/basics/', daily: '/daily/' };
  for (const lang of ['ko', 'en']) {
    const html = renderEdition(posts, lang);
    const byHref = new Map(posts.map(post => [clean(post), post]));
    assert.deepEqual([...html.matchAll(/data-latest="(\w+)" aria-pressed="(\w+)"/g)].map(match => match.slice(1).join()), ['all,true', 'research,false', 'note,false', 'basics,false', 'daily,false']);
    assert.deepEqual([...html.matchAll(/data-latest-panel="(\w+)"( hidden)?/g)].map(match => match[1]+(match[2] || '')), ['all', 'research hidden', 'note hidden', 'basics hidden', 'daily hidden']);
    for (const [key, types] of Object.entries(kinds)) {
      const items = listed(panel(html, key));
      assert.equal(items.length, 5, key);
      assert.ok(items.every(href => types.includes(byHref.get(href).type)), key);
      assert.ok(panel(html, key).includes(`href="${lang === 'en' ? '/en' : ''}${paths[key]}"`), key);
    }
  }
});

test('no eligible local post creates no invented lead, numbers, summary or date', () => {
  const foreign = { type:'research', lang:'en', title:'Foreign', href:'reports/en/foreign.html' };
  assert.equal(renderEdition([foreign], 'ko'), '');
  const html = renderEdition([{ type:'note', title:'Actual title', subtitle:'Not an editorial summary', href:'reports/local.html' }], 'ko');
  assert.match(html, /Actual title/);
  assert.doesNotMatch(html, /Foreign|editorial summary|feat-summary|<time|<img/);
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

test('featured covers use the stored image, load the first at once and the rest late', () => {
  const fixtures = [1, 2].map(n => ({ type: 'note', title: 'N'+n, href: `reports/n${n}.html`, coverImage: `covers/n${n}.webp`, coverThumbnail: `covers/n${n}-450.webp`, registeredAt: `2026-11-2${n}T12:00:00Z`, reportDate: `2026-11-2${n}`, readingMinutes: 9 }));
  const html = renderEdition(fixtures, 'ko');
  assert.deepEqual(cards(html), ['/reports/n2', '/reports/n1']);
  assert.match(html, /<time datetime="2026-11-22">2026-11-22<\/time><span>9분 읽기<\/span>/);
  assert.match(html, /feat-cover-note"><img src="\/covers\/n2\.webp" srcset="\/covers\/n2-450\.webp 450w, \/covers\/n2\.webp 900w"[^>]*fetchpriority="high"/);
  assert.match(html, /<img src="\/covers\/n1\.webp"[^>]*loading="lazy"/);
});

test('metadata markup remains literal in the visible lead title and summary', () => {
  const html = renderEdition([{
    href: 'reports/escaped.html', type: 'research', title: '<script>title</script>',
    summary: '<img src=x onerror=alert(1)> & literal', description: 'not the selected blurb'
  }], 'ko');
  assert.match(html, /&lt;script&gt;title&lt;\/script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; &amp; literal/);
  assert.doesNotMatch(html, /<script|<img|not the selected blurb/);
});
