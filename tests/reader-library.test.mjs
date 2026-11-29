import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../assets/locale.js', import.meta.url), 'utf8');
const storageKey = 'snowshagal.readerLibrary';

function storage(initial = null) {
  return {
    raw: initial,
    writes: 0,
    getItem(key) {
      assert.equal(key, storageKey);
      if (this.blocked) throw new DOMException('Access denied', 'SecurityError');
      return this.raw;
    },
    setItem(key, value) {
      assert.equal(key, storageKey);
      this.writes++;
      if (this.full) throw new DOMException('Storage full', 'QuotaExceededError');
      this.raw = value;
    }
  };
}

function element(tag = '') {
  const attributes = new Map();
  const events = new Map();
  return {
    tag, children: [], dataset: {}, className: '', textContent: '', isConnected: true,
    classList: { add() {} },
    addEventListener(type, listener) {
      if (!events.has(type)) events.set(type, new Set());
      events.get(type).add(listener);
    },
    removeEventListener(type, listener) { events.get(type)?.delete(listener); },
    emit(type, event = {}) { for (const listener of events.get(type) || []) listener(event); },
    click() { if (!this.disabled) this.emit('click'); },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    get lastElementChild() { return this.children.at(-1); },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name); },
    getRootNode() { return {}; },
    querySelectorAll(selector) {
      const isMatch = node => selector.startsWith('.') ? node.className === selector.slice(1) : node.tag === selector;
      return this.children.flatMap(child => [
        ...(isMatch(child) ? [child] : []), ...child.querySelectorAll(selector)
      ]);
    },
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
    focus() {}
  };
}

function panelRoot() {
  const selectors = ['dialog', '.close', 'h2', 'ul', '.notice', '.status', '.clear', 'input',
    '.confirmation', '.cancel', '.confirm', '.question', '.history-setting', '.warning', '.empty'];
  const nodes = Object.fromEntries(selectors.map(selector => [selector, element(selector)]));
  nodes.dialog.showModal = () => { nodes.dialog.open = true; };
  nodes.dialog.close = () => { nodes.dialog.open = false; nodes.dialog.emit('close'); };
  const tabs = ['saved', 'recent'].map(list => Object.assign(element('button'), { dataset: { list } }));
  return { nodes, tabs, querySelector: selector => nodes[selector], querySelectorAll: () => tabs };
}

function post(id, slug = id, options = {}) {
  return { id, lang: 'en', type: 'research', title: id, href: 'reports/en/' + slug + '.html', ...options };
}

function ref(value) {
  return { id: value.id, path: '/' + value.href.replace(/\.html$/, ''), title: value.title };
}

function state({ saved = [], recent = [], recordVisits = true, version = 1 } = {}) {
  return JSON.stringify({ version, saved, recent, recordVisits });
}

// Exercise the shipped script through its report bootstrap and its event handlers.
// Layout, keyboard behavior, and real localStorage events use the separate browser suite.
async function openReport(store, posts, current, { visible = false, lang = 'en' } = {}) {
  const root = element();
  const button = element('button');
  root.querySelector = selector => selector === '[data-library-current]' ? button : null;
  button.getRootNode = () => root;
  const dom = Object.assign(element('document'), {
    readyState: 'loading',
    visibilityState: visible ? 'visible' : 'hidden',
    documentElement: { lang, dataset: {} },
    body: element('body'),
    createElement(tag) {
      const node = element(tag);
      node.attachShadow = () => (node.shadowRoot = panelRoot());
      return node;
    }
  });
  const window = element('window');
  const path = ref(current).path;
  const context = vm.createContext({
    window,
    document: dom,
    localStorage: store,
    location: { pathname: path, hash: '', origin: 'https://snowshagal.com' },
    MutationObserver: class {},
    HTMLDialogElement: class { showModal() {} },
    setTimeout: () => 0,
    clearTimeout() {}
  });
  vm.runInContext(source, context, { filename: 'assets/locale.js' });
  window.READER_LIBRARY.connectReport(root, Promise.resolve(posts));
  await new Promise(resolve => setImmediate(resolve));

  const view = () => dom.body.children.find(child => child.id === 'reader-library')?.shadowRoot;
  return {
    button,
    pressed: () => button.getAttribute('aria-pressed'),
    notice: () => view().nodes['.notice'].textContent,
    load: visible ? undefined : () => {
      dom.visibilityState = 'visible';
      dom.emit('visibilitychange');
    },
    library() {
      root.emit('click', {
        target: { closest: () => element('a') },
        button: 0,
        preventDefault() {}
      });
      return { ...view().nodes, rows: () => view().nodes.ul.children, recent: view().tabs[1] };
    }
  };
}

test('bookmark saves, survives page bootstrap, and only unsaves the selected report', async () => {
  const first = post('first');
  const second = post('second');
  const store = storage(state({ saved: [ref(second)] }));
  const reader = await openReport(store, [first, second], first);
  assert.equal(reader.pressed(), 'false');
  reader.button.click();
  assert.equal(reader.pressed(), 'true');
  assert.equal(reader.notice(), 'Report saved.');
  const reopened = await openReport(store, [first, second], first);
  assert.equal(reopened.pressed(), 'true');
  reopened.button.click();
  assert.equal(reopened.pressed(), 'false');
  assert.deepEqual(JSON.parse(store.raw).saved, [ref(second)]);
});

test('confirmed translation is one bookmark with its original language and a real alternate', async () => {
  const korean = post('ko-id', '', { lang: 'ko', href: 'reports/korean.html' });
  const english = post('en-id', 'english', { translationGroup: korean.id });
  const standalone = post('separate-id', 'unrelated', { title: korean.title });
  const store = storage();
  const first = await openReport(store, [korean, english, standalone], korean);
  first.button.click();
  const translated = await openReport(store, [korean, english, standalone], english);
  assert.equal(translated.pressed(), 'true');
  const library = translated.library();
  assert.deepEqual(library.rows().map(row => row.querySelector('.report-title').href), ['/reports/korean']);
  assert.equal(library.rows()[0].querySelector('.alternate').href, '/reports/en/english');
  assert.deepEqual(JSON.parse(store.raw).saved, [ref(korean)]);
  const independent = await openReport(store, [korean, english, standalone], standalone);
  assert.equal(independent.pressed(), 'false');
  independent.button.click();
  assert.equal(independent.library().rows()[0].querySelector('.alternate'), null);
});

test('library follows the stable ID across correction and leaves a deleted ID with no link', async () => {
  const original = post('stable', 'old', { title: 'Original title' });
  const deleted = post('removed', 'reused', { title: 'Deleted title' });
  const corrected = post('stable', 'new', { title: 'Corrected title' });
  const reused = post('new-post', 'reused', { title: 'Different article' });
  const store = storage(state({ saved: [ref(original), ref(deleted)] }));
  const reader = await openReport(store, [corrected, reused], corrected);
  assert.equal(reader.pressed(), 'true');
  const library = reader.library();
  const [live, dead] = library.rows();
  assert.equal(live.querySelector('.report-title').textContent, 'Corrected title');
  assert.equal(live.querySelector('.report-title').href, '/reports/en/new');
  assert.equal(dead.querySelector('.report-title').textContent, 'Deleted title');
  assert.deepEqual(dead.querySelectorAll('a'), []);
  dead.querySelector('.remove').click();
  assert.deepEqual(JSON.parse(store.raw).saved, [ref(original)]);
});

test('visible views enter history, opt-out keeps prior entries, and deletion leaves bookmarks intact', async () => {
  const first = post('first');
  const second = post('second');
  const third = post('third');
  const catalog = [first, second, third];
  const store = storage(state({ saved: [ref(second)], recent: [ref(first)] }));
  const reader = await openReport(store, catalog, second);
  assert.deepEqual(JSON.parse(store.raw).recent, [ref(first)]);
  reader.load();
  assert.deepEqual(JSON.parse(store.raw).recent, [ref(second), ref(first)]);
  const library = reader.library();
  library.recent.click();
  library.input.checked = false;
  library.input.emit('change');
  assert.equal(JSON.parse(store.raw).recordVisits, false);
  const paused = await openReport(store, catalog, third, { visible: true });
  assert.deepEqual(JSON.parse(store.raw).recent, [ref(second), ref(first)]);
  const pausedLibrary = paused.library();
  pausedLibrary.recent.click();
  pausedLibrary.rows()[0].querySelector('.remove').click();
  assert.deepEqual(JSON.parse(store.raw).recent, [ref(first)]);
  pausedLibrary['.clear'].click();
  pausedLibrary['.cancel'].click();
  assert.deepEqual(JSON.parse(store.raw).recent, [ref(first)]);
  pausedLibrary['.clear'].click();
  pausedLibrary['.confirm'].click();
  assert.deepEqual(JSON.parse(store.raw), JSON.parse(state({ saved: [ref(second)], recordVisits: false })));
});

test('quota or denied storage leaves the bookmark unpressed and exposes the failure', async () => {
  const first = post('first');
  const unrelated = post('second');
  const original = state({ saved: [ref(unrelated)] });
  const store = storage(original);
  const reader = await openReport(store, [first, unrelated], first);
  store.full = true;
  reader.button.click();
  assert.equal(reader.pressed(), 'false');
  assert.equal(store.raw, original);
  assert.equal(reader.notice(), 'Changes could not be saved in this browser.');
  store.blocked = true;
  reader.button.click();
  assert.equal(reader.pressed(), 'false');
  assert.equal(store.writes, 1);
  assert.equal(reader.notice(), 'Browser storage is unavailable.');
  assert.equal(store.raw, original);
});

test('corrupt JSON is reported and an explicit save can recover it without a silent history write', async () => {
  const first = post('first');
  const store = storage('broken{');
  const reader = await openReport(store, [first], first, { visible: true });
  assert.equal(store.raw, 'broken{');
  assert.equal(store.writes, 0);
  assert.match(reader.library()['.warning'].textContent, /could not be read/);
  reader.button.click();
  assert.deepEqual(JSON.parse(store.raw), JSON.parse(state({ saved: [ref(first)] })));
  assert.equal(reader.pressed(), 'true');
});

test('any explicitly unsupported schema version is preserved through reads and attempted saves', async () => {
  const first = post('first');
  for (const version of [2, 0, '1', null]) {
    const original = state({ version });
    const store = storage(original);
    const reader = await openReport(store, [first], first, { visible: true });
    reader.button.click();
    assert.equal(reader.pressed(), 'false');
    assert.equal(store.writes, 0, String(version));
    assert.equal(store.raw, original, String(version));
    assert.match(reader.notice(), /version/);
  }
});

test('the 201st bookmark is rejected without dropping existing entries while history keeps the latest 30', async () => {
  const older = Array.from({ length: 200 }, (_, index) => post('report-' + index));
  const extra = post('newest');
  const saved = older.map(ref);
  const recent = saved.slice(0, 30);
  const original = state({ saved, recent });
  const store = storage(original);
  const reader = await openReport(store, [...older, extra], extra);
  reader.button.click();
  assert.equal(reader.pressed(), 'false');
  assert.equal(store.raw, original);
  assert.equal(store.writes, 0);
  assert.match(reader.notice(), /library is full/);
  reader.load();
  const updated = JSON.parse(store.raw);
  assert.deepEqual(updated.saved, saved);
  assert.deepEqual(updated.recent, [ref(extra), ...recent.slice(0, 29)]);
});

