import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import '../assets/locale.js';

const source = await readFile(new URL('../assets/site.js', import.meta.url), 'utf8');

function element() {
  const events = {};
  return {
    dataset: {}, hidden: false, textContent: '', innerHTML: '',
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener(type, callback) { (events[type] ||= []).push(callback); },
    fire(type, event = {}) { for (const callback of events[type] || []) callback({ preventDefault() {}, ...event }); },
    querySelector() { return null; }, querySelectorAll() { return []; },
    closest() { return null; }, setAttribute() {}, removeAttribute() {},
    focus() { this.focused = true; }
  };
}

async function openHome(lang, items, bootstrap) {
  const nodes = new Map();
  const byId = id => {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  };
  const dialog = byId('notice-dialog');
  const button = byId('hero-notice-action-btn');
  const dismiss = element();
  dialog.querySelector = () => dismiss;
  dialog.querySelectorAll = () => [dismiss];
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  byId('home-notice').hidden = true;
  if (bootstrap) byId('home-initial-data').textContent = JSON.stringify(bootstrap);

  const requests = [];
  vm.runInNewContext(source, {
    window: { MARKET_LOCALE: globalThis.MARKET_LOCALE, addEventListener() {} },
    document: {
      body: element(), documentElement: {lang, dataset:{}}, activeElement: button, readyState:'complete',
      querySelector: () => null, querySelectorAll: () => [], getElementById: byId, addEventListener() {}
    },
    console, URLSearchParams, URL,
    location: { pathname: lang === 'en' ? '/en/' : '/', search:'', replace() {} },
    localStorage: { getItem: () => null }, history: { replaceState() {} },
    matchMedia: () => ({matches:false, addEventListener() {}}),
    fetch: async url => {
      requests.push(url);
      return new Response(JSON.stringify({items}));
    }
  });
  for (let n = 0; n < 5; n += 1) await new Promise(resolve => setImmediate(resolve));
  return { byId, dialog, button, dismiss, requests };
}

test('both homepages use the first active notice, keep the text literal and format the date locally', async () => {
  const raw = '<script>alert(1)</script><img src=x onerror=alert(1)>';
  for (const [lang, date] of [['ko','2026.09.23'], ['en','SEP 23, 2026']]) {
    const {byId, requests} = await openHome(lang, [{title:raw, content:raw, exposureStartAt:'2026-09-22T15:30:00Z'}, {title:'Second'}]);
    assert.deepEqual(requests, ['/api/announcements']);
    assert.equal(byId('home-notice').hidden, false);
    assert.equal(byId('hero-notice-date').textContent, date);
    assert.equal(byId('hero-notice-title').textContent, raw);
    assert.equal(byId('notice-dialog-content').textContent, raw);
    assert.equal(byId('notice-dialog-content').innerHTML, '');
  }
});

test('opening the announcement transfers focus, and closing restores it', async () => {
  const {button, dialog, dismiss} = await openHome('en', [{title:'Scheduled maintenance', content:'Notice body'}]);
  button.fire('click');
  assert.equal(dialog.open, true);
  assert.equal(dismiss.focused, true);
  dialog.fire('keydown', {key:'Escape'});
  assert.equal(dialog.open, false);
  assert.equal(button.focused, true);
  button.fire('click');
  dismiss.fire('click');
  assert.equal(dialog.open, false);
});

test('confirmed absence leaves the notice hidden without repeating its request', async () => {
  const {byId, requests} = await openHome('en', [{title:'Not requested'}], {announcement:null});
  assert.equal(byId('home-notice').hidden, true);
  assert.deepEqual(requests, []);
});
