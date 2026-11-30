import { compare, common, contentId, datasetRoot, linkHash, method, narrative, readLink, selectDates, shiftDays, signed } from './asian-currency-model.mjs';
import { releaseSchedule } from './asian-currency-schedule.mjs';
import { comparisonChart } from './asian-currency-chart.mjs';

const lang = document.documentElement.lang;
const ko = lang === 'ko';
const $ = id => document.getElementById(id);
const t = (k, e) => ko ? k : e;
const showChart = comparisonChart($('fx-chart'), $('fx-observation'), $('fx-reading'), { absent: t('원천 행 없음', 'No source row') });
const files = new Map();
let activeRequest = 0;
let restoredUrl = location.href;

async function json(file) {
  if (!files.has(file)) {
    const request = fetch(datasetRoot + file).then(response => {
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('data');
      return response.json();
    }).catch(error => { files.delete(file); throw error; });
    files.set(file, request);
  }
  return files.get(file);
}

function loadVersion(id) {
  if (!contentId.test(id)) throw new Error('version');
  return json('v/' + id + '.json');
}

async function observations(manifest, from, to) {
  const chunks = [...manifest.history, manifest.recent].filter(chunk => chunk.to >= from && chunk.from <= to);
  return (await Promise.all(chunks.map(chunk => json('rows/' + chunk.id + '.json')))).flat();
}

function markError(message) {
  $('fx-error').textContent = message;
  $('fx-outputs').hidden = true;
  $('fx-links').hidden = true;
}

function nearby(rows, requested) {
  const dates = rows.filter(common).map(row => row[0]);
  return [dates.findLast(date => date < requested), dates.find(date => date > requested)].filter(Boolean).join(' · ');
}

function render(result, manifest, version, pinned) {
  $('fx-error').textContent = '';
  $('fx-outputs').hidden = false;
  $('fx-links').hidden = false;
  $('fx-from').value = result.from;
  $('fx-to').value = result.to;
  $('fx-span').textContent = result.from + ' — ' + result.to;
  const [won, yen, taiwan] = result.returns;
  const unit = t('%p', ' pp');
  $('fx-won').textContent = signed(won) + '%';
  $('fx-vs-yen').textContent = signed(result.gaps[0]) + unit;
  $('fx-vs-twd').textContent = signed(result.gaps[1]) + unit;
  $('fx-peers').textContent = 'KRW ' + signed(won) + '% · JPY ' + signed(yen) + '% · TWD ' + signed(taiwan) + '%';
  $('fx-narrative').textContent = narrative(result, lang);
  const tbody = $('fx-rates');
  tbody.replaceChildren();
  for (const row of result.from === result.to ? [result.start] : [result.start, result.end]) {
    const tr = tbody.insertRow();
    const date = document.createElement('th');
    date.scope = 'row';
    date.textContent = row[0];
    tr.append(date);
    row.slice(1).forEach(value => { tr.insertCell().textContent = value; });
  }
  const gapCount = result.timeline.filter(row => !row.levels).length;
  $('fx-gaps').textContent = t('비교에 필요한 값이 없는 관측일 ', 'Observation dates with a comparison gap: ') + gapCount;
  const corrected = manifest.correction;
  $('fx-releases').textContent = t('공식 발표일 ', 'Official release date ') + manifest.officialDate
    + ' · ' + t('예정 시각 16:15 미국 동부시간', 'Scheduled for 16:15 New York time')
    + ' · ' + t('수집 ', 'Retrieved ') + manifest.retrievedAt.slice(0, 16).replace('T', ' ') + ' UTC'
    + ' · ' + t('최신 공통 관측일 ', 'Latest common observation ') + manifest.last;
  $('fx-revision').textContent = corrected
    ? t('정정 감지 ', 'Revision detected ') + corrected.detectedAt.slice(0, 16).replace('T', ' ') + ' UTC · '
      + t('변경된 관측값 ', 'Changed observations: ') + corrected.changes.length + ' · '
      + corrected.changes.slice(0, 4).map(change => change.date + ' ' + change.code).join(', ')
    : '';
  const due = releaseSchedule().due;
  $('fx-vintage').textContent = pinned
    ? t('인용 데이터판 ', 'Cited data version ') + version.slice(0, 12)
    : manifest.officialDate < due ? t('새 발표 대기 · 마지막 정상판을 표시합니다.', 'Awaiting release · Showing the last validated edition.') : '';
  if (!pinned && manifest.lastSourceDate > manifest.last) {
    $('fx-vintage').textContent += t(' 최근 원천 날짜에 세 통화의 공통값이 없습니다.', ' The latest source date lacks a common observation.');
  }
  $('fx-vintage').hidden = !$('fx-vintage').textContent;
  $('fx-share').href = linkHash(result.from, result.to, pinned ? version : null);
  $('fx-cite').href = linkHash(result.from, result.to, version);
  $('fx-language').hash = linkHash(result.from, result.to, pinned ? version : null);
  if (pinned) $('fx-current').hidden = false;
  else $('fx-current').hidden = true;
  showChart(result.timeline);
}

async function select(period, requested, pinned, writeUrl = false) {
  const ticket = ++activeRequest;
  $('fx-copy-row').hidden = true;
  $('fx-copy-status').textContent = '';
  $('fx-current').hidden = !pinned;
  $('fx-error').textContent = t('자료를 읽고 있습니다…', 'Loading observations…');
  if (pinned || requested || writeUrl) $('fx-outputs').hidden = $('fx-links').hidden = true;
  try {
    const version = pinned ?? (await json('current.json')).version;
    let manifest;
    try { manifest = await loadVersion(version); }
    catch (error) { if (pinned) throw new Error('archive'); throw error; }
    if (manifest.schema !== 1 || manifest.method !== method) throw new Error('method');
    let from, to, rows;
    if (requested) {
      ({ from, to } = requested);
      rows = await observations(manifest, from, to);
    } else if (period === 'all') {
      ({ first: from, last: to } = manifest);
      rows = await observations(manifest, from, to);
    } else {
      rows = await observations(manifest, manifest.recent.from, manifest.last);
      [from, to] = selectDates(rows, period, manifest.last);
    }
    if (ticket !== activeRequest) return;
    $('fx-from').min = $('fx-to').min = manifest.first;
    $('fx-from').max = $('fx-to').max = manifest.last;
    const result = compare(rows, from, to);
    if (!result) {
      if (requested) {
        $('fx-from').value = from;
        $('fx-to').value = to;
        const around = date => observations(manifest, shiftDays(date, -14), shiftDays(date, 14));
        const [fromRows, toRows] = await Promise.all([around(from), around(to)]);
        const fromOptions = nearby(fromRows, from);
        const toOptions = nearby(toRows, to);
        if (ticket !== activeRequest) return;
        markError(t('두 날짜 모두 세 통화의 관측값이 있어야 합니다. 선택 범위 ', 'Both dates need observations for all three currencies. Available range ')
          + manifest.first + ' — ' + manifest.last + (fromOptions || toOptions ? ' · ' + t('인접 관측일 ', 'Nearby dates ') + [fromOptions, toOptions].filter(Boolean).join(' / ') : ''));
      } else markError(t('기간의 공통 관측값을 찾을 수 없습니다.', 'No common observations were found for this period.'));
      return;
    }
    for (const button of document.querySelectorAll('[data-period]')) button.setAttribute('aria-pressed', String(button.dataset.period === period));
    if (writeUrl) {
      const next = linkHash(from, to, pinned);
      if (location.hash !== next) history.pushState({ period }, '', next);
      else history.replaceState({ period }, '', next);
      restoredUrl = location.href;
    }
    render(result, manifest, version, pinned);
  } catch (error) {
    if (ticket !== activeRequest) return;
    const message = error.message === 'archive'
      ? t('이 인용판은 현재 가져올 수 없습니다. 최신판에서 같은 기간을 다시 선택할 수 있습니다.', 'This cited edition is unavailable. Open the current edition to select the dates again.')
      : t('자료를 읽지 못했습니다. 잠시 뒤 새로고침해 주세요.', 'The observations could not be loaded. Please refresh in a moment.');
    markError(message);
    $('fx-current').hidden = !pinned;
  }
}

function fromUrl() {
  const requested = readLink(location.hash);
  // Preserve a valid citation in the language link even when its edition
  // cannot be loaded or its requested endpoints cannot be compared.
  $('fx-language').hash = location.hash;
  if (requested === false) {
    activeRequest++;
    markError(t('공유 링크의 날짜 또는 방법론 버전을 확인해 주세요.', 'Check the dates or methodology version in this link.'));
    $('fx-current').hidden = false;
    return;
  }
  if (requested && !history.state?.period) $('fx-custom').open = true;
  select(requested ? history.state?.period ?? 'custom' : 'week', requested, requested?.data);
}

function changePeriod(period, dates = null) {
  const requested = readLink(location.hash);
  if (requested === false) return;
  select(period, dates, requested?.data, true);
}

for (const button of document.querySelectorAll('[data-period]')) {
  button.disabled = false;
  button.addEventListener('click', () => changePeriod(button.dataset.period));
}
$('fx-form').addEventListener('submit', event => {
  event.preventDefault();
  const from = $('fx-from').value, to = $('fx-to').value;
  if (!from || !to || from > to) {
    activeRequest++;
    markError(t('시작일과 종료일을 입력하세요. 시작일은 종료일보다 늦을 수 없습니다.', 'Enter both dates. The start date must be on or before the end date.'));
    return;
  }
  changePeriod('custom', { from, to });
});
$('fx-submit').disabled = $('fx-from').disabled = $('fx-to').disabled = false;
for (const id of ['fx-share', 'fx-cite']) {
  $(id).addEventListener('click', async event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const url = $(id).href;
    $('fx-copy-field').value = url;
    $('fx-copy-row').hidden = false;
    $('fx-copy-field').select();
    try {
      await navigator.clipboard.writeText(url);
      $('fx-copy-status').textContent = t('링크를 복사했습니다.', 'Link copied.');
    } catch {
      $('fx-copy-status').textContent = t('아래에서 링크를 복사하세요.', 'Copy the link below.');
    }
  });
}
function restoreUrl() {
  // Back/forward can emit both events for the same transition.
  if (restoredUrl === location.href) return;
  restoredUrl = location.href;
  fromUrl();
}
window.addEventListener('popstate', restoreUrl);
window.addEventListener('hashchange', restoreUrl);
fromUrl();
