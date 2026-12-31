import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import '../assets/locale.js';
import '../assets/home-editorial.js';
import { marketMenu as headerMarketMenu } from '../scripts/editorial-header.mjs';
import { buildHomeInitial } from '../functions/_home-initial.js';

const { renderEdition, renderGuides, titleParts, marketMenu } = globalThis.HOME_EDITORIAL;
const posts = JSON.parse(await readFile(new URL('../data/posts.json', import.meta.url), 'utf8'));

const slideLinks = html => [...html.matchAll(/<h3><a href="([^"]+)">/g)].map(match => match[1]);
const listLinks = html => [...html.matchAll(/class="edition-list-link" href="([^"]+)"/g)].map(match => match[1]);
const section = (html, name) => html.split('<section class="front-'+name+'"')[1]?.split('</section>')[0] || '';
const panel = (html, type) => html.split('id="front-panel-'+type+'"')[1]?.split('</div>')[0] || '';

function fixture(lang, type, n, extra = {}) {
  const day = String(n).padStart(2, '0');
  return { type, lang, title: type+' '+n, href: (lang === 'en' ? 'reports/en/' : 'reports/')+type+'-'+n+'.html', registeredAt: '2026-11-'+day+'T09:00:00Z', reportDate: '2026-11-'+day, ...extra };
}

test('real publications appear only once across the front page in each language', () => {
  for (const lang of ['ko', 'en']) {
    const html = renderEdition(posts, lang);
    const slides = slideLinks(html);
    assert.equal(slides.length, 5, lang);
    for (const type of ['research', 'note', 'basics', 'daily']) assert.equal(listLinks(panel(html, type)).length, 5, lang+' '+type);
    // Five featured, four lists of five, one Weekly.
    const hrefs = [...slides, ...listLinks(html)];
    assert.equal(hrefs.length, 26);
    assert.equal(new Set(hrefs).size, hrefs.length);
    assert.ok(hrefs.every(href => !href.endsWith('.html') && href.startsWith(lang === 'en' ? '/reports/en/' : '/reports/') && (lang === 'en' || !href.startsWith('/reports/en/'))));
  }
});

test('featured is the newest four Investment Insights and one Research report, newest first', () => {
  for (const lang of ['ko', 'en']) {
    const fixtures = [
      ...[1, 3, 5, 7, 9, 11].map(n => fixture(lang, 'note', n)),
      ...[2, 4].map(n => fixture(lang, 'research', n)),
      fixture(lang, 'basics', 12), fixture(lang, 'daily', 13)
    ];
    const html = renderEdition(fixtures, lang);
    const prefix = lang === 'en' ? '/reports/en/' : '/reports/';
    assert.deepEqual(slideLinks(html), ['note-11', 'note-9', 'note-7', 'note-5', 'research-4'].map(name => prefix+name));
    // The rest stay in their category lists; a featured report is not repeated.
    assert.deepEqual(listLinks(panel(html, 'note')), ['note-3', 'note-1'].map(name => prefix+name));
    assert.deepEqual(listLinks(panel(html, 'research')), [prefix+'research-2']);
  }
  // Too few of one kind: the other fills the row.
  const onlyNotes = [1, 2, 3, 4, 5, 6].map(n => fixture('ko', 'note', n));
  assert.equal(slideLinks(renderEdition(onlyNotes, 'ko')).length, 5);
});

const PIN_ID = '2026-12-31-research-1gxd92r';
const PIN_LAST_MOMENT = '2027-01-06T23:59:59+09:00';
const PIN_ENDS = '2027-01-07T00:00:00+09:00';
const NO19 = { ko: '/reports/20261231_Research_NO19_2026_Korea_Economy_Top10', en: '/reports/en/20261231_Research_NO19_2026_Korea_Economy_Top10_EN' };

test('a pinned report leads the featured row in both languages until its date, then the ordinary rule returns', () => {
  for (const lang of ['ko', 'en']) {
    const prefix = lang === 'en' ? '/reports/en/' : '/reports/';
    // The English edition is matched through its translationGroup.
    const pin = lang === 'en' ? { id: 'en-edition', translationGroup: PIN_ID } : { id: PIN_ID };
    const fixtures = [
      ...[5, 7, 9, 11, 13].map(n => fixture(lang, 'note', n)),
      fixture(lang, 'research', 1), fixture(lang, 'research', 3, pin), fixture(lang, 'research', 12),
      fixture(lang, 'basics', 14)
    ];
    const names = list => list.map(name => prefix+name);
    const during = renderEdition(fixtures, lang, PIN_LAST_MOMENT);
    // First, and the row stays five: the oldest ordinary pick (note-7) goes back to its list.
    assert.deepEqual(slideLinks(during), names(['research-3', 'note-13', 'research-12', 'note-11', 'note-9']), lang);
    assert.deepEqual(listLinks(panel(during, 'research')), names(['research-1']), lang);
    assert.deepEqual(listLinks(panel(during, 'note')), names(['note-7', 'note-5']), lang);
    assert.match(section(during, 'lead').split('</article>')[0], /href="[^"]*research-3"/);
    const after = renderEdition(fixtures, lang, PIN_ENDS);
    assert.deepEqual(slideLinks(after), names(['note-13', 'research-12', 'note-11', 'note-9', 'note-7']), lang);
    assert.deepEqual(listLinks(panel(after, 'research')), names(['research-3', 'research-1']), lang);
  }
});

test('Research NO.19 leads the real featured row through Jan 6 (KST); from Jan 7 the row is newest first again', () => {
  const ko = posts.find(post => post.id === PIN_ID);
  assert.equal('/'+ko.href.replace(/\.html$/, ''), NO19.ko);
  assert.equal('/'+posts.find(post => post.translationGroup === PIN_ID).href.replace(/\.html$/, ''), NO19.en);
  for (const lang of ['ko', 'en']) {
    const during = slideLinks(renderEdition(posts, lang, PIN_LAST_MOMENT));
    assert.equal(during[0], NO19[lang], lang);
    assert.equal(new Set(during).size, 5, lang);
    const later = slideLinks(renderEdition(posts, lang, PIN_ENDS));
    const published = later.map(link => {
      const post = posts.find(item => '/'+item.href.replace(/\.html$/, '') === link);
      return post.registeredAt || post.registeredDate;
    });
    assert.deepEqual(published, [...published].sort().reverse(), lang+': newest first, nothing held in front');
  }
});

test('the server judges the pin at its own request time', async () => {
  const none = async () => null;
  for (const lang of ['ko', 'en']) {
    const url = new URL(lang === 'en' ? 'https://snowshagal.com/en/' : 'https://snowshagal.com/');
    for (const [now, leads] of [['2027-01-02T09:00:00+09:00', true], [PIN_ENDS, false]]) {
      const home = await buildHomeInitial(url, {}, posts, { now: new Date(now), readMarket: none, readNotice: none, readGlobal: none });
      const first = slideLinks(home.edits.find(edit => edit.id === 'home-edition').html)[0];
      assert.equal(first === NO19[lang], leads, lang+' '+now);
    }
  }
});

test('the carousel renders its hand controls and never a timer', () => {
  const html = renderEdition(posts, 'ko');
  const lead = section(html, 'lead');
  assert.match(lead, /data-front-prev aria-label="이전 리포트" disabled/);
  assert.match(lead, /data-front-next aria-label="다음 리포트"/);
  assert.equal((lead.match(/data-front-go="\d"/g) || []).length, 5);
  // The index shows numbers only; each button is named by its report's title.
  const go = [...lead.matchAll(/<button type="button" data-front-go="\d"[^>]*>(.*?)<\/button>/g)];
  assert.deepEqual(go.map(match => match[1]), ['01', '02', '03', '04', '05'].map(n => '<i>'+n+'</i>'));
  assert.ok(go.every(match => / aria-label="[^"]+" title="[^"]+"/.test(match[0])));
  assert.match(lead, /<span class="front-count" data-front-count>1 \/ 5<\/span>/);
  // One report needs no controls.
  const single = renderEdition([fixture('ko', 'note', 1)], 'ko');
  assert.doesNotMatch(single, /data-front-prev|data-front-go|front-count/);
});

test('a two-sentence title is divided at the sentence end, not at an abbreviation or a decimal', () => {
  assert.deepEqual(titleParts('아시아 LNG 현물값 32% 하락. 한국 수입값은 늦게 내린다.'), ['아시아 LNG 현물값 32% 하락.', '한국 수입값은 늦게 내린다.']);
  assert.deepEqual(titleParts('The KOSPI rose in 14 of 26 Santa windows. The dates to watch: Dec. 28 and 29.'), ['The KOSPI rose in 14 of 26 Santa windows.', 'The dates to watch: Dec. 28 and 29.']);
  assert.deepEqual(titleParts('서울 전세 8.7% 상승, 전국은 3.9%'), ['서울 전세 8.7% 상승, 전국은 3.9%']);
  assert.deepEqual(titleParts('One. Two. Three.'), ['One. Two. Three.']);
  const html = renderEdition([fixture('ko', 'note', 1, { title: '첫 문장이다. 둘째 문장이다.' })], 'ko');
  assert.ok(html.includes('<h3><a href="/reports/note-1"><span>첫 문장이다. </span><span>둘째 문장이다. </span></a></h3>'));
});

test('no eligible local post creates no invented lead, numbers, summary or date', () => {
  const foreign = { type:'research', lang:'en', title:'Foreign', href:'reports/en/foreign.html' };
  assert.equal(renderEdition([foreign], 'ko'), '');
  const html = renderEdition([{ type:'note', title:'Actual title', subtitle:'Not an editorial summary', href:'reports/local.html' }], 'ko');
  assert.match(html, /Actual title/);
  assert.doesNotMatch(html, /Foreign|editorial summary|edition-lead-summary|<time|<img|front-latest|front-weekly/);
});

test('latest lists, the market data band and the category index link to every hub in each language', () => {
  for (const lang of ['ko', 'en']) {
    const prefix = lang === 'en' ? '/en' : '';
    const html = renderEdition(posts, lang);
    assert.ok(html.includes('<h2 id="front-latest-title">'+(lang === 'en' ? 'Latest' : '최신 글')+'</h2>'));
    assert.doesNotMatch(html, /Market Commentary|정기 시장\s*해설/);
    for (const path of ['/daily/', '/weekly/', '/notes/', '/research/', '/basics/', '/basics/#data-guides', '/basics/glossary/', '/market/', '/market/investor-flows/', '/market/archive/', '/market/sectors/', '/disclosures/', '/calendar/']) {
      assert.ok(html.includes('href="'+prefix+path+'"'), path);
    }
    assert.ok(section(html, 'find').includes('href="#archive-heading"'));
    // Basics opens first; the other lists are in the page but hidden.
    const latest = section(html, 'latest');
    assert.deepEqual([...latest.matchAll(/data-front-tab="([a-z]+)" aria-selected="(true|false)"/g)].map(match => match.slice(1)), [['research', 'false'], ['note', 'false'], ['basics', 'true'], ['daily', 'false']]);
    assert.deepEqual([...latest.matchAll(/id="front-panel-([a-z]+)" aria-labelledby="front-tab-[a-z]+"( hidden)?>/g)].map(match => [match[1], Boolean(match[2])]), [['research', true], ['note', true], ['basics', false], ['daily', true]]);
  }
});

test('the market data band lists the same six screens as the header Market menu', () => {
  assert.deepEqual(marketMenu.map(item => [item.key, item.path, item.ko, item.en.map(text => text.replace(/&/g, '&amp;'))]), headerMarketMenu.map(item => [item.key, item.path, item.ko, item.en]));
  const html = renderEdition(posts, 'en');
  assert.ok(section(html, 'data').includes('<b>Sectors &amp; themes</b>'));
  assert.equal((section(html, 'data').match(/<svg /g) || []).length, 6);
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

test('the first slide carries the newest cover from publication metadata; lists carry no images', () => {
  for (const lang of ['ko', 'en']) {
    const prefix = lang === 'en' ? 'reports/en/' : 'reports/';
    const fixtures = [
      { type: 'note', title: 'Lead', href: prefix+'lead.html', coverImage: 'covers/lead.webp', coverThumbnail: 'covers/lead-450.webp', registeredAt: '2026-11-28T12:00:00Z', registeredDate: '2026-11-28', reportDate: '2026-11-29', readingMinutes: 9 },
      { type: 'note', title: 'Second', href: prefix+'second.html', coverImage: 'covers/second.webp', registeredAt: '2026-11-27T12:00:00Z' },
      { type: 'daily', title: 'Current daily', href: prefix+'daily.html', coverImage: 'covers/daily.webp', registeredAt: '2026-11-28T15:00:00Z' },
      { type: 'weekly', title: 'Current weekly', href: prefix+'weekly.html', coverImage: 'covers/weekly.webp', coverThumbnail: 'covers/weekly-450.webp', registeredAt: '2026-11-28T16:00:00Z' },
      { type: 'weekly', title: 'Earlier weekly', href: prefix+'weekly-0.html', registeredAt: '2026-11-21T16:00:00Z' },
      { type: 'daily', title: 'Earlier daily', href: prefix+'earlier.html', registeredAt: '2026-11-27T15:00:00Z' }
    ].map(post => ({ ...post, lang }));
    const html = renderEdition(fixtures, lang);
    const [first, second] = section(html, 'lead').split('</article>');
    assert.ok(first.includes('<time datetime="2026-11-29">2026-11-29</time>'));
    assert.match(first, /9분 읽기|9 min read/);
    assert.match(first, /srcset="\/covers\/lead-450\.webp 450w, \/covers\/lead\.webp 900w"[^>]*fetchpriority="high"/);
    // Slides after the first wait until they are needed.
    assert.match(second, /src="\/covers\/second\.webp" alt=""[^>]*loading="lazy"/);
    assert.doesNotMatch(second, /fetchpriority/);
    assert.deepEqual(listLinks(panel(html, 'daily')), ['/'+prefix+'daily', '/'+prefix+'earlier']);
    const weekly = section(html, 'weekly');
    assert.ok(weekly.includes('href="/'+prefix+'weekly"'));
    assert.doesNotMatch(weekly, /Earlier weekly/);
    assert.equal((html.match(/<img /g) || []).length, 2);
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
