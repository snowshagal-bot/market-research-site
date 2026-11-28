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

test('Daily and Weekly have reader-facing headings and links in each language', () => {
  for (const lang of ['ko', 'en']) {
    const prefix = lang === 'en' ? '/en' : '';
    const html = renderEdition(posts, lang);
    const heading = lang === 'en' ? 'Daily &amp; Weekly' : '데일리 · 위클리';
    assert.ok(html.includes('<h2 id="edition-briefing">'+heading+'</h2>'));
    assert.doesNotMatch(html, /Market Commentary|정기 시장\s*해설/);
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

test('lead and commentary use the newest local covers recorded in publication metadata', () => {
  for (const lang of ['ko', 'en']) {
    const prefix = lang === 'en' ? 'reports/en/' : 'reports/';
    const fixtures = [
      { type: 'note', title: 'Lead', href: prefix+'lead.html', coverImage: 'covers/lead.webp', coverThumbnail: 'covers/lead-450.webp', registeredAt: '2026-11-28T12:00:00Z', registeredDate: '2026-11-28', reportDate: '2026-11-29', readingMinutes: 9 },
      { type: 'daily', title: 'Current daily', href: prefix+'daily.html', coverImage: 'covers/daily.webp', registeredAt: '2026-11-28T15:00:00Z' },
      { type: 'weekly', title: 'Current weekly', href: prefix+'weekly.html', coverImage: 'covers/weekly.webp', coverThumbnail: 'covers/weekly-450.webp', registeredAt: '2026-11-28T16:00:00Z' },
      { type: 'daily', title: 'Earlier daily', href: prefix+'earlier.html', registeredAt: '2026-11-27T15:00:00Z' }
    ].map(post => ({ ...post, lang }));
    const html = renderEdition(fixtures, lang);
    const front = html.split('</article>')[0];
    assert.ok(front.includes('<time datetime="2026-11-28">2026-11-28</time>'));
    assert.match(front, /9분 읽기|9 min read/);
    assert.match(front, /srcset="\/covers\/lead-450\.webp 450w, \/covers\/lead\.webp 900w"[^>]*fetchpriority="high"/);
    const regular = html.split('id="edition-briefing"')[1].split('</section>')[0];
    assert.ok(regular.includes('href="/'+prefix+'daily"'));
    assert.ok(regular.includes('href="/'+prefix+'weekly"'));
    assert.doesNotMatch(regular, /Earlier daily/);
    assert.match(regular, /src="\/covers\/daily\.webp" alt=""[^>]*loading="lazy"/);
    assert.match(regular, /srcset="\/covers\/weekly-450\.webp 450w, \/covers\/weekly\.webp 900w"[^>]*loading="lazy"/);
  }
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
