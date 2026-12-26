import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('homepage desktop and mobile navigation include Market and retain About in secondary navigation', async () => {
  const html = await read('index.html');
  const desktopNav = html.match(/<nav class="main-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  const quickNav = html.match(/<nav class="mobile-quick-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.match(desktopNav, /href="\/market\/"[^>]*>[\s\S]*?<span>마켓<\/span><\/a>/);
  assert.match(quickNav, /href="\/market\/"[^>]*>[\s\S]*?<span>마켓<\/span><\/a>/);
  assert.match(html, /<footer[\s\S]*href="\/about\/">소개<\/a>/);
  assert.match(html, /<footer[\s\S]*href="mailto:contact@snowshagal\.com">문의<\/a>/);
});

test('shared report shell links to Market', async () => {
  const shell = await read('assets/report-shell.js');
  assert.match(shell, /const marketPath = locale === 'en' \? '\/en\/market\/' : '\/market\/'/);
  assert.match(shell, /href="\$\{marketPath\}">\$\{copy\.market\}<\/a>/);
});

test('About page contains editorial introduction, contact, and simplified footer', async () => {
  const html = await read('about/index.html');
  assert.match(html, /<title>Snowshagal 소개 \| 한국 증시 데이터와 리서치<\/title>/);
  assert.doesNotMatch(html, /name="robots"/);
  assert.match(html, /<footer[\s\S]*href="\/market\/">마켓<\/a>/);
  assert.match(html, /<footer[\s\S]*href="\/about\/">소개<\/a>/);
  assert.match(html, /<footer[\s\S]*href="mailto:contact@snowshagal\.com">문의<\/a>/);
  assert.match(html, /<footer[\s\S]*contact@snowshagal\.com/);
  assert.match(html, /<section class="about-section" aria-labelledby="section-about-heading">[\s\S]*?<h2[^>]*>소개<\/h2>/);
  assert.match(html, /<section id="contact" class="about-section" aria-labelledby="section-contact-heading">[\s\S]*?<h2[^>]*>문의<\/h2>/);
  assert.match(html, /<h2 id="section-reports-heading">발행하는 글<\/h2>/);
  assert.match(html, /<h2 id="section-sources-heading">데이터 출처<\/h2>[\s\S]*?OpenDART[\s\S]*?한국은행/);
  assert.match(html, /<h2 id="section-disclaimer-heading">투자 유의<\/h2>/);
  assert.match(html, /한 명의 운영자가 필명으로/);
  assert.doesNotMatch(html, /<h2[^>]*>방법론<\/h2>/);
  assert.doesNotMatch(html, /<h2[^>]*>정정 원칙<\/h2>/);
  assert.doesNotMatch(html, /class="about-nav"/);
  assert.match(html, /mailto:contact@snowshagal\.com/);
  assert.match(html, /data-theme-toggle/);
  assert.doesNotMatch(html, /data-menu-toggle/);
  assert.match(html, /src="\/assets\/site\.js\?v=[a-f0-9]{10}"/);
});

test('English About page contains matching editorial About and Contact sections', async () => {
  const html = await read('en/about/index.html');
  assert.match(html, /<html lang="en" data-site-lang="en">/);
  assert.match(html, /<title>About Snowshagal \| Korean Stock Market Data &amp; Research<\/title>/);
  assert.doesNotMatch(html, /name="robots"/);
  assert.match(html, /<footer[\s\S]*href="\/en\/market\/">Market<\/a>/);
  assert.match(html, /<footer[\s\S]*href="\/en\/about\/">About<\/a>/);
  assert.match(html, /<footer[\s\S]*href="mailto:contact@snowshagal\.com">Contact<\/a>/);
  assert.match(html, /<footer[\s\S]*contact@snowshagal\.com/);
  assert.match(html, /<section class="about-section" aria-labelledby="section-about-heading">[\s\S]*?<h2[^>]*>About<\/h2>/);
  assert.match(html, /<section id="contact" class="about-section" aria-labelledby="section-contact-heading">[\s\S]*?<h2[^>]*>Contact<\/h2>/);
  assert.match(html, /<h2 id="section-reports-heading">What we publish<\/h2>/);
  assert.match(html, /<h2 id="section-sources-heading">Data sources<\/h2>[\s\S]*?OpenDART[\s\S]*?Bank of Korea/);
  assert.match(html, /<h2 id="section-disclaimer-heading">Disclaimer<\/h2>/);
  assert.match(html, /single editor under a pen name/);
  assert.doesNotMatch(html, /<h2[^>]*>Methodology<\/h2>/);
  assert.doesNotMatch(html, /<h2[^>]*>Corrections Policy<\/h2>/);
  assert.doesNotMatch(html, /class="about-nav"/);
  assert.match(html, /mailto:contact@snowshagal\.com/);
  assert.match(html, /data-language-choice="ko"/);
});

test('common site script exits before homepage-only initialization on static pages', async () => {
  const script = await read('assets/site.js');
  const guard = script.indexOf('const isHomepage = Boolean(');
  assert.ok(guard > script.indexOf("themeBtn?.addEventListener('click'"));
  assert.ok(script.indexOf('if(!isHomepage) return;', guard) < script.indexOf('renderEdition();'));
});

test('Home, About and Market expose the four mobile tabs and a More sheet', async () => {
  for (const prefix of ['', 'en/']) {
    for (const path of ['index.html', 'market/index.html', 'about/index.html']) {
      const html = await read(prefix+path);
      const mobile = /<nav class="mobile-quick-nav"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
      // Home, Market, Insights, Basics; everything else is in the More sheet, the fifth tab.
      const tabs = mobile.slice(0, mobile.indexOf('<details'));
      assert.deepEqual([...tabs.matchAll(/href="([^"]+)"/g)].map(m => m[1]), ['', 'market/', 'notes/', 'basics/'].map(slug => '/'+prefix+slug));
      const more = /<details class="editorial-more">[\s\S]*?<\/details>/.exec(mobile)[0];
      for (const path of ['research/', 'daily/', 'weekly/', 'basics/glossary/', 'tools/', 'about/']) assert.ok(more.includes('href="/'+prefix+path+'"'), path);
    }
  }
});
