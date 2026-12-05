import { calculateReturn, displayHundredths, validateAssumptions } from '../assets/currency-return-model.mjs';

const scenario = { r: '10', s0: '1300', s1: '1365' };
const { values } = validateAssumptions(scenario);
const returns = calculateReturn(values);
const percent = value => '+' + (Number(displayHundredths(value, 100n)) / 100).toFixed(2) + '%';
const usdBar = Number(returns.base.usdReturn.numerator * returns.krwReturn.denominator)
  / Number(returns.base.usdReturn.denominator * returns.krwReturn.numerator) * 100;

function toolCard({ type, title, question, visual, use, basis, href, cta }) {
  return `<article class="tool-card">
    <p class="tool-type">${type}</p>
    <h2>${title}</h2>
    <p class="tool-question">${question}</p>
    ${visual}
    <p class="tool-use">${use}</p>
    <p class="tool-basis">${basis}</p>
    <a class="tool-entry" href="${href}">${cta}<span aria-hidden="true"> →</span></a>
  </article>`;
}

export function researchToolsLanding(t, { list, title, calculator, comparePath, tools, dataHome }) {
  const currencyChart = `<figure class="tool-figure">
    <figcaption>${t('가상 예시 · 시작일 = 100', 'Hypothetical example · Starting value = 100')}</figcaption>
    <svg viewBox="0 0 360 103" preserveAspectRatio="none" role="img" aria-label="${t('가상 예시에서 세 통화의 달러 가치는 같은 값에서 시작해 서로 다른 폭으로 하락합니다.', 'In this hypothetical example, the three currencies start at the same value and weaken by different amounts.')}">
      <path class="tool-gridlines" d="M2 20H358 M2 53H358 M2 87H358"/>
      <polyline class="tool-krw" points="3,20 54,36 104,38 153,60 204,58 255,77 304,65 357,87"/>
      <polyline class="tool-jpy" points="3,20 54,28 104,38 153,33 204,48 255,44 304,49 357,60"/>
      <polyline class="tool-twd" points="3,20 54,15 104,24 153,16 204,33 255,24 304,29 357,34"/>
    </svg>
    <ul class="tool-legend" aria-label="${t('통화', 'Currencies')}">
      <li><span class="tool-krw" aria-hidden="true"></span>KRW</li>
      <li><span class="tool-jpy" aria-hidden="true"></span>JPY</li>
      <li><span class="tool-twd" aria-hidden="true"></span>TWD</li>
    </ul>
  </figure>`;
  const returnChart = `<figure class="tool-figure">
    <figcaption>${t('계산 예시 · 수수료·세금 제외', 'Worked example · Before fees and taxes')}</figcaption>
    <div class="tool-bar-chart">
      <div class="tool-bar-row"><span>${t('원화 기준', 'In KRW')}</span><strong>${percent(returns.krwReturn)}</strong><svg class="tool-bar-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="10"/></svg></div>
      <div class="tool-bar-row"><span>${t('달러 기준', 'In USD')}</span><strong>${percent(returns.base.usdReturn)}</strong><svg class="tool-bar-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${usdBar.toFixed(2)}" height="10"/></svg></div>
    </div>
  </figure>`;
  const cards = [
    {
      type: t('환율 비교', 'Currency comparison'), title, visual: currencyChart, href: comparePath,
      question: t('원화만 약해진 것일까, 아시아 통화가 함께 약해진 것일까?', 'Is the won weakening on its own, or are other Asian currencies falling too?'),
      use: t('기간을 선택하면 원화·엔화·대만달러가 미국 달러 대비 얼마나 움직였는지 한눈에 볼 수 있습니다. 원화 약세가 다른 두 통화에도 나타났는지 비교할 때 유용합니다.', 'Choose a date range to see how the won, yen and Taiwan dollar moved against the US dollar. Use it to check whether a weaker won coincided with losses in the other two currencies.'),
      basis: t(`도구 데이터 출처 · <a href="${dataHome}">미국 연방준비제도 H.10</a>`, `Tool data source · <a href="${dataHome}">Federal Reserve H.10</a>`),
      cta: t('통화 비교 열기', 'Compare currencies')
    },
    {
      type: t('수익률 계산기', 'Return calculator'), title: calculator, visual: returnChart, href: tools + 'krw-usd-return/',
      question: t('한국 주식에서 10% 수익을 냈다면 달러 기준으로도 10%일까?', 'If your Korean stocks gain 10%, do you earn 10% in dollars too?'),
      use: t('원화 수익률과 매수·매도 시점의 원/달러 환율을 입력하세요. 예를 들어 주식이 10% 오르는 동안 달러당 환율이 1,300원에서 1,365원으로 오르면 달러 수익률은 4.76%입니다.', 'Enter your return in won and the exchange rate when you bought and sold. If your shares rise 10% while a dollar goes from ₩1,300 to ₩1,365, your return in dollars is 4.76%.'),
      basis: t('계산식', 'Formula') + ' · <span class="tool-formula">(1 + 0.10) × (1300 / 1365) − 1</span>',
      cta: t('달러 수익률 계산하기', 'Calculate your dollar return')
    }
  ];

  return `    <section class="fx-intro tools-intro">
      <h1>${list}</h1>
      <p>${t('아시아 통화의 움직임을 비교하고, 환율이 원화 자산의 달러 수익률에 어떤 영향을 주는지 확인하세요.', 'Compare how Asian currencies move and see what exchange rates mean for your returns on Korean investments.')}</p>
    </section>
    <div class="tools-grid">${cards.map(toolCard).join('\n')}</div>`;
}
