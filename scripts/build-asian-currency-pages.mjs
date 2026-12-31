import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, narrative, selectDates, signed } from '../assets/asian-currency-model.mjs';
import { computeAssetFileHash } from './asset-versions.mjs';
import { BRAND_TAGLINE_HTML, brandCopy } from './editorial-header.mjs';
import { researchToolsLanding } from './research-tools-landing.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const data = path.join(root, 'data/asian-currency-comparison');
const read = file => JSON.parse(fs.readFileSync(path.join(data, file), 'utf8'));
const { version } = read('current.json');
const edition = read('v/' + version + '.json');
const recent = read('rows/' + edition.recent.id + '.json');
const initial = compare(recent, ...selectDates(recent, 'week', edition.last));
const name = 'asian-currency-comparison';
const origin = 'https://snowshagal.com';
const colors = `/assets/editorial-shell.css?v=${computeAssetFileHash(root, 'assets/editorial-shell.css')}`;
const toolsStyle = `/assets/research-tools.css?v=${computeAssetFileHash(root, 'assets/research-tools.css')}`;
const source = 'Board of Governors of the Federal Reserve System, H.10, Foreign Exchange Rates';
const dataHome = 'https://www.federalreserve.gov/releases/h10/';
const slug = lang => (lang === 'en' ? '/en' : '') + '/tools/';
const alternates = page => ['ko', 'en', 'x-default'].map(lang => `  <link rel="alternate" hreflang="${lang}" href="${origin}${slug(lang)}${page}">`).join('\n');
const escape = text => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

for (const lang of ['ko', 'en']) {
  const en = lang === 'en';
  const t = (ko, english) => en ? english : ko;
  const tools = slug(lang), other = slug(en ? 'ko' : 'en');
  const comparePath = tools + name + '/';
  const list = t('리서치 도구', 'Research Tools');
  const title = t('원화·엔화·대만달러 비교', 'The Won Against Its Asian Peers');
  const seo = t(title, 'Korean Won vs. Japanese Yen and Taiwan Dollar') + ' | Snowshagal';
  const desc = t('미 연준의 역사적 환율로 원화·엔화·대만달러의 달러 가치와 상대성과를 비교합니다.',
    'Compare the Korean won, Japanese yen and Taiwan dollar in US dollars using historical Federal Reserve rates.');
  const lead = t('같은 기간에 원화는 달러 대비 얼마나 움직였고, 엔화와 대만달러보다 강했을까요?',
    'How did the Korean won move against the US dollar, and how did it compare with the Japanese yen and Taiwan dollar over the same dates?');
  const calculator = t('원화 자산의 달러 수익률 계산기', 'KRW to USD Return Calculator');
  const guides = t('/reports/basics-data-guide-03-usdkrw-closing-rate', '/reports/en/basics-data-guide-03-usdkrw-closing-rate_EN');
  const guideTitle = t('원·달러 환율 종가는 몇 시 숫자인가', 'What Time Is the Won-Dollar Closing Rate?');
  const story = t('/reports/20261009_Investment_Note_Won_Strength_Bill', '/reports/en/Snowshagal_Investment_Note_10_Stronger_Won_EN');
  const storyTitle = t('강한 원화의 비용', 'The Cost of a Stronger Won');
  const titles = [t('원화의 달러 기준 가치 변화', 'Won performance in US dollars'), t('엔화 대비 원화 성과', 'Won performance vs. yen'), t('대만달러 대비 원화 성과', 'Won performance vs. Taiwan dollar')];
  const summaries = [signed(initial.returns[0]) + '%', ...initial.gaps.map(value => signed(value) + t('%p', ' pp'))];

  function document(page, pageTitle, description, html, interactive = false) {
    const canonical = origin + tools + page;
    const brand = brandCopy[lang];
    const landingBrand = `<div class="tools-brand">
      <a href="${en ? '/en/' : '/'}" class="fx-brand"><img src="/assets/brand/snowshagal-owl.webp" alt="" width="232" height="256">Snowshagal</a>
      <div class="tools-brand-copy"><span class="tools-brand-scope">${brand.scope}</span><span class="tools-brand-desktop">${brand.tagline}</span><span class="tools-brand-mobile">${brand.mobileTagline}</span></div>
    </div>`;
    const assets = !page ? `  <link rel="stylesheet" href="${toolsStyle}">\n` : interactive ? '  <link rel="stylesheet" href="/assets/asian-currency.css">\n  <script type="module" src="/assets/asian-currency-page.mjs"></script>\n' : '';
    return `<!doctype html>
<html lang="${lang}" data-site-lang="${lang}">
<head>
  <meta charset="utf-8">${en ? '\n  <meta http-equiv="content-language" content="en-us">' : ''}
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${escape(pageTitle)}</title>
  <meta name="description" content="${escape(description)}">
  <link rel="canonical" href="${canonical}">
${alternates(page)}
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escape(pageTitle)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:locale" content="${t('ko_KR', 'en_US')}">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <script src="/assets/currency-return-theme.js"></script>
  <link rel="stylesheet" href="${colors}">
  <link rel="stylesheet" href="/assets/currency-return.css">
${assets}</head>
<body class="editorial-shell-page currency-return${interactive ? ' asian-currency' : ' tools-landing'}"${interactive ? ` data-fx-edition="${version}"` : ''}>
  <header class="fx-header"><div class="fx-wrap fx-mast">
    ${page ? `<a href="${en ? '/en/' : '/'}" class="fx-brand">Snowshagal</a><span class="fx-brandline">${BRAND_TAGLINE_HTML}</span>` : landingBrand}
    <nav aria-label="${t('화면 설정', 'Display preferences')}">
      <a id="fx-language" href="${other}${page}" lang="${t('en', 'ko')}">${t('English', '한국어')}</a>
      <button id="tool-theme" type="button" aria-pressed="false" hidden>${t('다크 모드', 'Dark mode')}</button>
    </nav>
  </div></header>
  <main class="fx-wrap">
${html}
  </main>
</body>
</html>
`;
  }

  const library = document('', list + ' | Snowshagal',
    t('공식 데이터 분석과 사용자 가정 기반 계산을 제공하는 Snowshagal 리서치 도구입니다.',
      'Snowshagal research tools for analyzing official data and testing your own financial assumptions.'),
    researchToolsLanding(t, { list, title, calculator, comparePath, tools, dataHome }));

  const comparison = document(name + '/', seo, desc,
    `    <section class="fx-intro"><p class="fx-kicker"><a href="${tools}">${list}</a></p><h1>${title}</h1><p>${lead}</p></section>
    <div class="ac-controls" aria-label="${t('비교 기간', 'Comparison period')}">
${[['week', t('1주', '1 week')], ['month', t('1개월', '1 month')], ['quarter', t('3개월', '3 months')], ['year', t('1년', '1 year')], ['all', t('전체 기간', 'All history')]].map(([key, label]) => `      <button class="ac-button" type="button" data-period="${key}" aria-pressed="${key === 'week'}" disabled>${label}</button>`).join('\n')}
    </div>
    <details id="fx-custom" class="ac-custom">
      <summary>${t('사용자 지정 기간', 'Custom dates')}</summary>
      <form class="ac-dates" id="fx-form" novalidate aria-label="${t('사용자 지정 기간', 'Custom dates')}">
        <label>${t('시작일', 'Start date')}<input type="date" id="fx-from" aria-describedby="fx-error" value="${initial.from}" disabled></label>
        <label>${t('종료일', 'End date')}<input type="date" id="fx-to" aria-describedby="fx-error" value="${initial.to}" disabled></label>
        <button class="ac-button" id="fx-submit" type="submit" disabled>${t('기간 적용', 'Apply dates')}</button>
      </form>
    </details>
    <p class="fx-muted" id="fx-error" role="status"></p>
    <p id="fx-current" hidden><a href="${comparePath}">${t('최신판 열기', 'Open the current edition')}</a></p>
    <section id="fx-outputs" aria-label="${t('비교 결과', 'Comparison results')}">
      <p id="fx-vintage" role="status" class="fx-muted" hidden></p>
      <p id="fx-span">${initial.from} — ${initial.to}</p>
      <dl class="ac-cardline">
${titles.map((label, index) => `        <div><dt>${label}</dt><dd id="${['fx-won','fx-vs-yen','fx-vs-twd'][index]}">${summaries[index]}</dd></div>`).join('\n')}
      </dl>
      <p class="fx-muted" id="fx-peers">${['KRW','JPY','TWD'].map((code, index) => code + ' ' + signed(initial.returns[index]) + '%').join(' · ')}</p>
      <p id="fx-narrative">${narrative(initial, lang)}</p>
      <figure class="ac-chart">
        <h2>${t('통화의 달러 가치 · 시작일 100', 'Currency values in US dollars · Start = 100')}</h2>
        <div class="ac-legend" aria-label="${t('통화 범례', 'Currency legend')}"><span>KRW</span><span>JPY</span><span>TWD</span></div>
        <canvas id="fx-chart" role="img" aria-label="${t('원화·엔화·대만달러의 달러 가치 비교', 'Comparison chart for the won, yen and Taiwan dollar')}"></canvas>
        <label class="fx-muted" for="fx-observation">${t('차트에서 관측일 선택', 'Explore chart observations')}</label>
        <input type="range" id="fx-observation" min="0" step="1" aria-describedby="fx-reading" disabled>
        <div class="ac-reading" id="fx-reading" role="status"></div>
        <figcaption id="fx-gaps" class="fx-muted"></figcaption>
      </figure>
      <section class="ac-panel">
        <h2>${t('시작일과 종료일의 원천 호가', 'Underlying rates at the start and end')}</h2>
        <table><thead><tr><th scope="col">${t('관측일', 'Date')}</th><th scope="col">KRW/USD</th><th scope="col">JPY/USD</th><th scope="col">TWD/USD</th></tr></thead>
          <tbody id="fx-rates">${[initial.start, initial.end].map(row => `<tr><th scope="row">${row[0]}</th>${row.slice(1).map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </section>
    </section>
    <section class="ac-panel" id="fx-links" hidden>
      <h2>${t('공유 및 인용', 'Share and cite')}</h2>
      <div class="ac-actions"><a id="fx-share" href="#">${t('기간 링크 복사', 'Copy period link')}</a><a id="fx-cite" href="#">${t('데이터판 고정 링크 복사', 'Copy versioned citation link')}</a></div>
      <p class="fx-muted">${t('최신판에서 만든 기간 링크는 최신 데이터를 사용합니다. 고정판의 기간 링크와 인용 링크는 보존 중인 데이터판을 유지합니다.', 'Period links from the current edition follow updates. Links from a pinned edition and citation links keep that edition while it remains available.')}</p>
      <div id="fx-copy-row" hidden><label for="fx-copy-field">${t('선택한 링크', 'Selected link')}</label><input id="fx-copy-field" readonly></div><p id="fx-copy-status" role="status"></p>
    </section>
    <section class="ac-panel ac-method">
      <h2>${t('방법론과 데이터 출처', 'Method and data source')}</h2>
      <p id="fx-releases" class="fx-muted">${t('공식 발표일 ', 'Official release date ')}${edition.officialDate} · ${t('최신 공통 관측일 ', 'Latest common observation ')}${edition.last}</p>
      <p id="fx-revision" class="fx-muted"></p>
      <p>${t('뉴욕 정오의 매입환율을 1달러당 현지 통화 단위로 관측합니다. 서울 종가와는 관측 시각이 다릅니다. 원천은 일별 자료를 주간 단위로 공개합니다.', 'The series are New York noon buying rates quoted in local currency per US dollar. Seoul closing rates use a different observation time. The Fed releases the daily observations in weekly batches.')}</p>
      <p>${t('호가가 오르면 1달러에 필요한 현지 통화가 늘어 통화의 달러 가치는 낮아집니다. 시작 호가를 선택일 호가로 나누고 100을 곱해 지수를 계산합니다. 기간 변화율은 이 비율에서 1을 뺀 뒤 100을 곱합니다.', 'A higher quote means it takes more local currency to buy a dollar, so that currency’s dollar value falls. Divide the starting quote by the selected date’s quote and multiply by 100 to rebase the index. Subtract one from the same ratio and multiply by 100 for the percentage return.')}</p>
      <p>${t('상대성과는 두 통화의 달러 기준 변화율 차이(%p)입니다. 비교에는 세 값이 있는 날짜만 사용하며 원천 결측일에는 선을 끊습니다. 성과에는 이자·세금·비용을 포함하지 않으며, 움직임의 원인은 이 비교로 판단할 수 없습니다.', 'The relative result is the difference between two dollar returns in percentage points. Endpoints need all three rates, and the curves break at missing source observations. Returns exclude interest, taxes and costs. The comparison describes moves and their size.')}</p>
      <p><a href="${dataHome}">${source}</a> · ${t('Snowshagal 계산', 'Snowshagal calculations')} · <a href="https://www.federalreserve.gov/disclaimer.htm">${t('원천 이용 근거', 'Source reuse terms')}</a></p>
    </section>
    <footer><h2>${t('관련 읽을거리와 도구', 'Related reading and tools')}</h2><ul><li><a href="${guides}">${guideTitle}</a></li><li><a href="${story}">${storyTitle}</a></li><li><a href="${tools}krw-usd-return/">${calculator}</a></li></ul></footer>
    <noscript><p>${t('위 주간 요약은 마지막 발행 데이터판입니다. 기간을 바꾸거나 차트를 보려면 JavaScript를 켜세요.', 'The weekly summary above is from the last published edition. Enable JavaScript to change dates or use the chart.')}</p></noscript>`, true);

  for (const [route, body] of [[tools, library], [comparePath, comparison]]) {
    const directory = path.join(root, route.slice(1));
    const output = path.join(directory, 'index.html');
    if (process.argv.includes('--check')) {
      if (fs.readFileSync(output, 'utf8') !== body) throw new Error('Generated tool page differs from the staged edition: ' + route);
    } else {
      fs.mkdirSync(directory, { recursive: true });
      const temporary = output + '.tmp';
      fs.writeFileSync(temporary, body, 'utf8');
      fs.renameSync(temporary, output);
    }
  }
}
