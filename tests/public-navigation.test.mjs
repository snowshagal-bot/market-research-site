import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const navBlocks = html => [...html.matchAll(/<nav class="(?:main-nav|mobile-quick-nav)"[\s\S]*?<\/nav>/g)].map(match => match[0]);

// Three menus on desktop, the same three after Home on phones. A page lights the
// menu it belongs to; every other page is a tab inside one of the three.
const MENUS = ['market', 'analysis', 'basics'];
const PAGES = [
  ['index.html', 'home', 'page'], ['about/index.html', '', ''],
  ['market/index.html', 'market', 'page'], ['daily/index.html', 'market', 'true'], ['weekly/index.html', 'market', 'true'],
  ['disclosures/index.html', 'market', 'true'], ['calendar/index.html', 'market', 'true'],
  ['analysis/index.html', 'analysis', 'page'], ['notes/index.html', 'analysis', 'true'], ['research/index.html', 'analysis', 'true'],
  ['basics/index.html', 'basics', 'page'], ['basics/glossary/index.html', 'basics', 'true']
];

test('every public page has the three menus on desktop, four tabs on phones, and lights its own', async () => {
  for (const prefix of ['', 'en/']) {
    const base = prefix ? '/en' : '';
    for (const [file, section, current] of PAGES) {
      const navs = navBlocks(await read(prefix + file));
      assert.equal(navs.length, 2, prefix + file);
      const [desktop, mobile] = navs.map(nav => [...nav.matchAll(/<a data-nav-section="([a-z]+)"([^>]*)>/g)]);
      assert.deepEqual(desktop.map(match => match[1]), MENUS, prefix + file);
      assert.deepEqual(mobile.map(match => match[1]), ['home', ...MENUS], prefix + file);
      for (const [, key, attributes] of [...desktop, ...mobile]) {
        assert.match(attributes, new RegExp(`href="${base}/${key === 'home' ? '' : `${key}/`}"`));
        assert.equal(/aria-current="([a-z]+)"/.exec(attributes)?.[1] || '', key === section ? current : '', `${prefix}${file} ${key}`);
        assert.equal(attributes.includes('class="active"'), key === section);
      }
    }
  }
});

test('the 더보기 menu holds saved posts, currency tools, About and the theme switch, and nothing else', async () => {
  for (const prefix of ['', 'en/']) {
    for (const [file] of PAGES) {
      const more = /<details class="editorial-more">[\s\S]*?<\/details>/.exec(await read(prefix + file))[0];
      assert.deepEqual([...more.matchAll(/href="([^"]+)"/g)].map(match => match[1]), [`/${prefix}#my-library`, `/${prefix}tools/`, `/${prefix}about/`]);
      assert.equal((more.match(/<button[^>]*data-theme-toggle/g) || []).length, 1);
    }
  }
});

test('report pages carry the same menus: in the bar on desktop, at the bottom on phones', async () => {
  const shell = await read('assets/report-shell.js');
  assert.match(shell, /\['market', 'analysis', 'basics'\]\.map\(menu\)/);
  assert.match(shell, /note: 'analysis', research: 'analysis', basics: 'basics', daily: 'market', weekly: 'market'/);
  assert.match(shell, /return section === 'home' \? homePath : `\$\{homePath\}\$\{section\}\/`/);
  const bar = shell.slice(shell.indexOf('function mountBottomBar()'), shell.indexOf('function openReportSearch('));
  // The host is the bar's own spacer after the footer, so the bar covers nothing.
  assert.match(bar, /document\.body\.appendChild\(host\)/);
  assert.match(bar, /@media\(max-width:760px\)\{:host\{display:block;height:calc\(59px \+ env\(safe-area-inset-bottom,0px\)\)/);
  assert.match(bar, /nav\{position:fixed;inset:auto 0 0/);
  assert.match(bar, /@media print\{:host\{display:none\}\}/);
  assert.doesNotMatch(shell, /href="\$\{homePath\}\?category=/);
});

test('public navigation markup no longer emits legacy category query links', async () => {
  const paths = [
    'index.html', 'en/index.html', 'about/index.html', 'en/about/index.html',
    'market/index.html', 'en/market/index.html', 'daily/index.html', 'weekly/index.html',
    'research/index.html', 'basics/index.html', 'notes/index.html', 'en/daily/index.html',
    'en/weekly/index.html', 'en/research/index.html', 'en/basics/index.html', 'en/notes/index.html'
  ];
  for (const path of paths) {
    const navs = navBlocks(await read(path));
    navs.forEach(nav => assert.doesNotMatch(nav, /\?category=/, path));
  }
});

test('homepage category query deep links remain supported for backward compatibility', async () => {
  const [site, locale] = await Promise.all([read('assets/site.js'), read('assets/locale.js')]);
  assert.match(site, /href="\?category=\$\{encodeURIComponent\(type\)\}"/);
  assert.match(site, /params\.get\('category'\)/);
  assert.match(locale, /\?category=\$\{encodeURIComponent\(category\)\}/);
});

test('report and category Clean URL behavior remains intact', async () => {
  const [shell, categoryClient] = await Promise.all([
    read('assets/report-shell.js'),
    read('assets/category-landing.js')
  ]);
  assert.match(shell, /replace\(\/\\\.html\?\$\/i, ''\)/);
  assert.match(categoryClient, /cleanReportUrl/);
  assert.doesNotMatch(categoryClient, /href[^\n]*\.html["']/);
});

test('the header language link leads to the same page before and after scripts run', async () => {
  const context = vm.createContext({ URLSearchParams, URL, Intl, window: {} });
  vm.runInContext(await read('assets/locale.js'), context);
  const api = [...Object.values(context.window), ...Object.values(context)].find(value => value?.pageLanguagePath);
  for (const prefix of ['', 'en/']) {
    for (const [file] of PAGES) {
      const [, target, href] = (await read(prefix + file)).match(/class="language-pill" data-language-choice="(..)" href="([^"]*)"/);
      assert.equal(api.pageLanguagePath(`/${prefix}${file.replace('index.html', '')}`, target, ''), href, prefix + file);
    }
  }
});

test('the market page loads with the same date bar the data fills in', async () => {
  for (const [file, modes] of [['market/index.html', ['5거래일', '20거래일']], ['en/market/index.html', ['5 sessions', '20 sessions']]]) {
    const html = await read(file);
    const nav = html.match(/<div class="mk-datebar-nav market-history-nav">([\s\S]*?)<\/div>/)[1];
    assert.equal([...nav.matchAll(/<button [^>]*disabled/g)].length, 3, file);
    for (const mode of modes) assert.ok(html.includes(`>${mode}</button>`), `${file} ${mode}`);
  }
});

test('the category pages link to the full report list on the home page', async () => {
  assert.match(await read('analysis/index.html'), /category-landing-home" href="\/#archive-heading"/);
  assert.match(await read('en/analysis/index.html'), /category-landing-home" href="\/en\/#archive-heading"/);
});
