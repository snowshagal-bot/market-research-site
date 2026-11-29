import {
  EXAMPLE, validateAssumptions, calculateReturn, displayHundredths,
  assumptionFragment, readAssumptionFragment
} from './currency-return-model.mjs';

const en = document.documentElement.lang === 'en';
const text = (ko, english) => en ? english : ko;
const form = document.querySelector('#assumptions');
const inputs = [...form.querySelectorAll('input')];
const results = document.querySelectorAll('[data-results]');
const status = document.querySelector('#calculation-status');
const language = document.querySelector('#tool-language');
const alternate = language.getAttribute('href');
const share = document.querySelector('#share');
const copyField = document.querySelector('#share-link');
const copyBox = document.querySelector('#share-fallback');
const shareStatus = document.querySelector('#share-status');
const number = new Intl.NumberFormat(en ? 'en-US' : 'ko-KR');
let assumptions;
let revision = 0;

function display(value, multiplier = 1n, signed = false, trim = false) {
  const rounded = displayHundredths(value, multiplier);
  const magnitude = rounded < 0n ? -rounded : rounded;
  const sign = rounded < 0n ? '−' : rounded > 0n && signed ? '+' : '';
  const fraction = String(magnitude % 100n).padStart(2, '0');
  return sign + number.format(magnitude / 100n) + (trim && fraction === '00' ? '' : '.' + fraction);
}

const percent = value => display(value, 100n, true) + '%';
const rate = value => display(value, 1n, false, true);
const impact = value => display(value, 100n, true);
const put = (key, value) => { document.querySelector('[data-value="' + key + '"]').textContent = value; };

function direction(value) {
  if (value.numerator === 0n) return text('손익분기', 'Break-even');
  const tiny = displayHundredths(value, 100n) === 0n;
  return value.numerator < 0n
    ? text(tiny ? '미세한 손실' : '달러 손실', tiny ? 'Slight loss' : 'USD loss')
    : text(tiny ? '미세한 이익' : '달러 이익', tiny ? 'Slight gain' : 'USD gain');
}

function renderScenarios(scenarios) {
  const magnitudes = scenarios.map(row => Number(row.usdReturn.numerator) / Number(row.usdReturn.denominator));
  const extent = Math.max(...magnitudes.map(Math.abs), 0.01);
  const template = document.querySelector('#scenario-row');
  const rows = scenarios.map((scenario, index) => {
    const row = template.content.cloneNode(true);
    row.querySelector('th').textContent = rate(scenario.rate);
    if (scenario.key === 's1') {
      const base = document.createElement('small');
      base.textContent = text('기준 가정', 'Base case');
      row.querySelector('th').append(base);
    }
    const bar = row.querySelector('.fx-bar');
    bar.classList.toggle('loss', magnitudes[index] < 0);
    bar.style.width = (50 * Math.abs(magnitudes[index]) / extent) + '%';
    row.querySelector('.fx-table-return').textContent = percent(scenario.usdReturn);
    row.querySelector('.fx-direction').textContent = direction(scenario.usdReturn);
    row.querySelector('.fx-table-impact').textContent = impact(scenario.fxImpact);
    return row;
  });
  document.querySelector('#scenario-rows').replaceChildren(...rows);
}

function render(model) {
  put('usd-return', percent(model.base.usdReturn));
  put('direction', direction(model.base.usdReturn));
  put('krw-return', percent(model.krwReturn));
  put('impact', impact(model.base.fxImpact) + ' ' + text('%p', 'pp'));
  put('break-even', model.breakEven ? rate(model.breakEven) + ' ' + text('원/달러', 'KRW/USD') : text('없음', 'None'));
  put('start-krw', rate(model.investedKrw));
  put('end-krw', rate(model.endKrw));
  put('end-usd', display(model.base.endUsd));
  put('quote-change', percent(model.quoteChange));
  put('currency-return', percent(model.currencyReturn));
  put('interpretation', model.breakEven
    ? text('정확한 손익분기 환율보다 종료 환율이 낮으면 달러 이익, 높으면 달러 손실입니다.',
      'A closing rate below the exact break-even rate gives a dollar gain. A rate above it gives a dollar loss.')
    : text('자산가치가 0이므로 양의 환율에서는 달러 원금을 회복할 수 없습니다.',
      'The asset value fell to zero. No positive exchange rate can recover the initial dollars.'));
  renderScenarios(model.scenarios);
}

function resetShare() {
  revision += 1;
  copyBox.hidden = true;
  copyField.value = '';
  shareStatus.textContent = '';
}

function setCurrent(values) {
  assumptions = values;
  language.href = alternate + (values ? assumptionFragment(values) : '');
  share.disabled = !values;
  for (const section of results) section.hidden = !values;
  resetShare();
}

function errorMessage(key, error) {
  if (error === 'required') return text('값을 입력하세요.', 'Enter a value.');
  if (error === 'format') return text('소수 둘째 자리까지 입력하세요. 천 단위 쉼표를 사용할 수 있습니다.',
    'Enter a number with up to two decimals. Thousands separators are allowed.');
  return key === 'r' ? text('−100%에서 10,000%까지 입력하세요.', 'Enter −100% to 10,000%.')
    : text('0.01원에서 1,000,000원까지 입력하세요.', 'Enter 0.01 to 1,000,000 KRW per USD.');
}

function markError(input, error) {
  document.querySelector('#error-' + input.name).textContent = error ? errorMessage(input.name, error) : '';
  if (error) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

function update(source, focus = false) {
  const entered = Object.fromEntries(inputs.map(input => [input.name, input.value]));
  const { values, errors } = validateAssumptions(entered);
  for (const input of inputs) markError(input, errors[input.name]);
  const invalid = inputs.find(input => errors[input.name] && input.required);
  if (invalid) {
    setCurrent(null);
    status.textContent = text('필수 입력을 확인한 뒤 다시 계산하세요.', 'Check the required inputs and calculate again.');
    if (focus) invalid.focus();
    return;
  }
  render(calculateReturn(values));
  setCurrent(values);
  status.textContent = source + (errors.a || errors.b
    ? text(' 잘못된 비교 환율은 표에서 제외했습니다.', ' The invalid comparison rate was omitted.') : '');
}

function restore() {
  const { state, inputs: saved } = readAssumptionFragment(location.hash);
  for (const input of inputs) input.value = (state === 'valid' ? saved : EXAMPLE)[input.name] ?? '';
  const message = {
    valid: text('공유된 가정을 불러왔습니다.', 'Shared assumptions loaded.'),
    invalid: text('공유 링크를 읽을 수 없어 기본 예시를 표시합니다.', 'This shared link is invalid. The default example is shown.'),
    anchor: text('예시 가정을 표시하고 있습니다.', 'Showing illustrative assumptions.')
  };
  update(message[state]);
}

for (const input of inputs) {
  input.addEventListener('input', () => {
    markError(input, null);
    setCurrent(null);
    status.textContent = text('변경한 가정을 보려면 계산하세요.', 'Calculate to see results for the edited assumptions.');
  });
}
form.addEventListener('submit', event => {
  event.preventDefault();
  update(text('입력한 가정으로 계산했습니다.', 'Results updated for your assumptions.'), true);
});
share.addEventListener('click', async () => {
  const currentRevision = revision;
  const url = new URL(location.pathname, location.origin);
  url.hash = assumptionFragment(assumptions);
  try {
    await navigator.clipboard.writeText(url.href);
    if (currentRevision === revision) shareStatus.textContent = text('가정 링크를 복사했습니다.', 'Assumption link copied.');
  } catch (_) {
    if (currentRevision !== revision) return;
    copyBox.hidden = false;
    copyField.value = url.href;
    copyField.focus();
    copyField.select();
    shareStatus.textContent = text('선택한 링크를 복사하세요.', 'Copy the selected link.');
  }
});
window.addEventListener('hashchange', () => {
  if (!location.hash || readAssumptionFragment(location.hash).state !== 'anchor') restore();
});
restore();
for (const control of form.elements) control.disabled = false;
share.disabled = !assumptions;
