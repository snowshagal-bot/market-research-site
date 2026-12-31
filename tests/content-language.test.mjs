import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportSeoTags } from '../functions/_seo.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TAG = '<meta http-equiv="content-language" content="en-us">';
const count = (text) => text.split(TAG).length - 1;
const htmlFiles = (dir) => fs.readdirSync(path.join(root, dir), { recursive: true })
  .filter((name) => String(name).endsWith('.html'))
  .map((name) => path.join(dir, String(name)));

test('every static English page names its market once, in the head', () => {
  const files = htmlFiles('en');
  assert.ok(files.length > 0);
  for (const file of files) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.equal(count(html), 1, file);
    assert.ok(html.indexOf(TAG) < html.indexOf('</head>'), file);
  }
});

test('English reports carry the tag and Korean ones do not', () => {
  const base = { type: 'note', title: 'T', reportDate: '2026-12-26', date: '2026-12-26' };
  const en = { ...base, lang: 'en', href: 'reports/en/a_EN.html' };
  const ko = { ...base, lang: 'ko', href: 'reports/a.html' };
  assert.equal(count(reportSeoTags([ko, en], en)), 1);
  assert.doesNotMatch(reportSeoTags([ko, en], ko), /content-language/);
});

test('Korean landing pages do not claim the English market', () => {
  for (const file of ['index.html', 'about/index.html', 'daily/index.html', 'research/index.html']) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /content-language/i, file);
  }
});
