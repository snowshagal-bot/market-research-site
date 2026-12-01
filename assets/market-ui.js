(function (root) {
  const copy = {
    ko: {
      navigation: '마켓 탐색', destinations: ['최근 마감', '투자자별 수급', '업종·테마', '시장 지표', '마감 기록'],
      quotes: '주요 해외 지표·환율', date: '관측일', recent: '최근 20개', all: '전체',
      net: '현물 순매수', flow: ['외국인', '기관', '개인']
    },
    en: {
      navigation: 'Market navigation', destinations: ['Today', 'Investor Flows', 'Sectors & Themes', 'Indicators', 'Archive'],
      quotes: 'Global Markets & FX', date: 'Observation date', recent: 'Last 20', all: 'All',
      net: 'Net stock flows', flow: ['Foreign', 'Institutional', 'Retail']
    }
  };
  const escape = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

  const MARKET_COMPANY_BRANDS = {
    '000660': ['SK hynix', 'SK하이닉스'],
    '005380': ['Hyundai Motor', '현대차', '현대자동차'],
    '005930': ['Samsung Electronics', '삼성전자'],
    '005935': ['Samsung Electronics Pref.', '삼성전자우'],
    '009150': ['Samsung Electro-Mechanics', '삼성전기'],
    '012450': ['Hanwha Aerospace', '한화에어로스페이스'],
    '013890': ['Zinus', '지누스'],
    '028260': ['Samsung C&T', '삼성물산'],
    '034020': ['Doosan Enerbility', '두산에너빌리티'],
    '035420': ['NAVER', '네이버', 'NAVER'],
    '042660': ['Hanwha Ocean', '한화오션'],
    '042700': ['Hanmi Semiconductor', '한미반도체'],
    '047810': ['Korea Aerospace Industries', '한국항공우주', '한국항공우주산업'],
    '055550': ['Shinhan Financial Group', '신한지주', '신한금융지주회사'],
    '068270': ['Celltrion', '셀트리온'],
    '095340': ['ISC', '아이에스시', 'ISC'],
    '095570': ['AJ Networks', 'AJ네트웍스', '에이제이네트웍스'],
    '105560': ['KB Financial Group', 'KB금융', 'KB금융지주'],
    '207940': ['Samsung Biologics', '삼성바이오로직스'],
    '329180': ['HD Hyundai Heavy Industries', 'HD현대중공업'],
    '373220': ['LG Energy Solution', 'LG에너지솔루션'],
    '402340': ['SK Square', 'SK스퀘어']
  };

  function marketCompanyIdentity(name) {
    return String(name || '').normalize('NFKC')
      .trim().replace(/^(?:주식회사|\(주\))|(?:주식회사|\(주\))$/g, '')
      .replace(/\s+/g, '').toUpperCase();
  }

  function marketCompanyLabel(item, lang) {
    const name = String(item?.name ?? item?.top_name ?? '').trim();
    const ticker = String(item?.ticker ?? item?.top_ticker ?? '').trim();
    if (lang !== 'en') return { text: name || ticker || '--', source: 'original' };
    if (/^[0-9A-Z]{6}$/.test(ticker) && name) {
      const identity = marketCompanyIdentity(name);
      const brand = MARKET_COMPANY_BRANDS[ticker];
      if (brand?.slice(1).some(alias => marketCompanyIdentity(alias) === identity)) {
        return { text: brand[0], source: 'brand' };
      }
      if (name !== ticker && /\p{Script=Latin}/u.test(name) && !/\p{Script=Hangul}/u.test(name)) {
        return { text: name, source: 'original' };
      }
      const official = root.MARKET_COMPANY_DATA?.[ticker];
      if (official?.[0].includes(identity)) return { text: official[1], source: 'dart' };
    }
    return { text: ticker || '--', source: 'ticker' };
  }

  const marketCompanyName = (item, lang) => marketCompanyLabel(item, lang).text;
  const marketCompanyCredit = '<p>Official company names via <a href="https://englishdart.fss.or.kr/dsbc001/main.do">Financial Supervisory Service (DART)</a>.</p>';

  function marketConcentration(concentration, lang, ratioPct) {
    const ko = lang !== 'en';
    const heading = ko ? '수급 집중도 (상위 비중)' : 'Flow Concentration (Top Share)';
    const unavailable = ko ? '정규장 기준 값 없음' : 'No regular-session value';
    const items = [
      [ko ? '외국인 매수' : 'Foreign buy', concentration?.['외국인']?.buy],
      [ko ? '외국인 매도' : 'Foreign sell', concentration?.['외국인']?.sell],
      [ko ? '기관 매수' : 'Institution buy', concentration?.['기관']?.buy],
      [ko ? '기관 매도' : 'Institution sell', concentration?.['기관']?.sell]
    ];
    const rows = items.filter(([, item]) => item).map(([label, item]) =>
      `<div><span>${label}</span><b>TOP1 ${ratioPct(item.top1_ratio)} · TOP5 ${ratioPct(item.top5_ratio)}</b><small>${escape(marketCompanyName(item, lang))}</small></div>`
    ).join('');
    return `<h4 class="subsection-title">${heading}</h4><div class="concentration-grid">${rows || `<p class="unit-note">${unavailable}</p>`}</div>`;
  }

  function navigation(lang, current = 'today') {
    const labels = copy[lang];
    const base = lang === 'en' ? '/en/market/' : '/market/';
    const paths = ['', 'investor-flows/', 'sectors/', 'archive/#indicators', 'archive/'];
    const sections = ['today', 'flows', 'sectors', 'indicator', 'archive'];
    return '<nav class="market-section-nav" aria-label="'+escape(labels.navigation)+'"><div class="market-wrap market-section-nav-inner">'
      +paths.map((path, i) => '<a href="'+base+path+'"'+(sections[i] === current ? ' aria-current="true"' : '')+'>'+escape(labels.destinations[i])+'</a>').join('')
      +'</div></nav>';
  }

  function tape(lang, quotes) {
    if (!quotes.length) return '';
    return '<section class="market-tape" aria-label="'+escape(copy[lang].quotes)+'"><h2>'+escape(copy[lang].quotes)+'</h2><dl>'
      +quotes.map(q => '<div class="market-tape-quote"><dt>'+q.name+'<small>'+q.basis+'</small></dt><dd><strong>'+q.value+'</strong><span class="'+q.movement+'">'+q.change+'</span></dd></div>').join('')
      +'</dl></section>';
  }

  function flowSummary(lang, rows, format, sign) {
    if (!rows.some(row => row.values.some(Number.isFinite))) return '';
    const labels = copy[lang];
    return '<section class="market-net-brief" aria-label="'+escape(labels.net)+'"><h2>'+escape(labels.net)+'</h2>'
      +'<table><thead><tr><th scope="col">'+(lang === 'en' ? 'Market' : '시장')+'</th>'
      +labels.flow.map(name => '<th scope="col">'+escape(name)+'</th>').join('')+'</tr></thead>'
      +'<tbody>'+rows.map(row => '<tr><th scope="row">'+escape(row.name)+'</th>'
      +row.values.map(value => '<td class="'+sign(value)+'">'+format(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></section>';
  }

  function chartControls(lang, count) {
    const labels = copy[lang];
    return '<div class="market-chart-controls" hidden>'
      +(count > 20 ? '<div class="market-chart-window" role="group" aria-label="'+(lang === 'en' ? 'Chart range' : '차트 기간')+'"><button type="button" data-chart-window="all" aria-pressed="true">'+labels.all+'</button><button type="button" data-chart-window="20" aria-pressed="false">'+labels.recent+'</button></div>' : '')
      +'<label><span>'+labels.date+'</span> <input type="range" min="0" max="'+(count - 1)+'" value="'+(count - 1)+'"></label>'
      +'<output class="market-chart-readout"></output></div>';
  }

  function enhanceChart(chart) {
    const svg = chart.querySelector('svg');
    const plot = chart.querySelector('.indicator-chart-plot');
    const points = [...chart.querySelectorAll('.indicator-chart-hover rect')];
    const controls = chart.querySelector('.market-chart-controls');
    if (!svg || !plot || points.length < 2 || !controls) return;
    const input = controls.querySelector('input');
    const output = controls.querySelector('output');
    const guide = chart.querySelector('.market-chart-cursor');
    const ticks = [...chart.querySelectorAll('.indicator-chart-axis span')];
    const fullWidth = svg.viewBox.baseVal.width;
    const height = svg.viewBox.baseVal.height;
    let first = 0;
    const last = points.length - 1;
    const x = index => fullWidth * index / last;
    function select(index) {
      index = Math.max(first, Math.min(last, index));
      const point = points[index];
      const description = point.querySelector('title').textContent;
      input.value = String(index);
      input.setAttribute('aria-valuetext', description);
      output.textContent = description;
      guide.style.left = ((index - first) * 100 / (last - first))+'%';
    }
    function near(pointer) {
      const rect = plot.getBoundingClientRect();
      if (rect.width) select(first + Math.round((pointer.clientX - rect.left) * (last - first) / rect.width));
    }
    plot.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') near(event); });
    plot.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse') near(event);
    });
    plot.addEventListener('click', near);
    input.addEventListener('input', () => select(Number(input.value)));
    const buttons = [...controls.querySelectorAll('[data-chart-window]')];
    buttons.forEach(button => button.addEventListener('click', () => {
      first = button.dataset.chartWindow === '20' ? Math.max(0, points.length - 20) : 0;
      svg.setAttribute('viewBox', [x(first), 0, fullWidth - x(first), height].join(' '));
      ticks[0].textContent = points[first].dataset.date;
      input.min = String(first);
      buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      select(last);
    }));
    select(last);
    controls.hidden = false;
    guide.hidden = false;
  }

  root.MARKET_UI = { navigation, tape, flowSummary, chartControls, marketCompanyIdentity, marketCompanyLabel, marketCompanyName, marketCompanyCredit, marketConcentration };
  if (typeof document !== 'undefined') {
    const ready = () => document.querySelectorAll('.indicator-chart').forEach(enhanceChart);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once:true });
    else ready();
  }
})(typeof window === 'undefined' ? globalThis : window);
