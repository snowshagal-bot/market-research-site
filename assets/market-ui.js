(function (root) {
  const copy = {
    ko: {
      navigation: '마켓', line: '오늘의 한 줄', tabs: ['오늘', '데일리', '위클리'], tools: ['마감 요약', '날짜별 기록', '투자자별 수급', '업종·테마', '공시', '캘린더'],
      quotes: '주요 해외 지표·환율', date: '관측일', recent: '최근 20개', all: '전체',
      net: '현물 순매수', flow: ['외국인', '기관', '개인']
    },
    en: {
      navigation: 'Market', line: "Today's takeaway", tabs: ['Today', 'Daily', 'Weekly'], tools: ['Close Summary', 'By Date', 'Investor Flows', 'Sectors & Themes', 'Disclosures', 'Calendar'],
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

  // The six data pages, each with an icon and its name.
  const tools = [
    ['today', '/market/', 'M3 3v18h18M7 15l4-4 3 2 5-6'],
    ['archive', '/market/archive/', 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2'],
    ['flows', '/market/investor-flows/', 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-5 6-5s6 1.7 6 5M16 5.3a3 3 0 0 1 0 5.4M18 15.3c1.9.7 3 2.2 3 4.7'],
    ['sectors', '/market/sectors/', 'M4 4h7v7H4zM14 4h6v4h-6zM14 11h6v9h-6zM4 14h7v6H4z'],
    ['disclosures', '/disclosures/', 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5'],
    ['calendar', '/calendar/', 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4']
  ];

  function tabRow(lang, current) {
    const base = lang === 'en' ? '/en' : '';
    return '<div class="section-tabs-inner">'+['market', 'daily', 'weekly'].map((slug, i) => {
      const here = (slug === 'market' ? 'today' : slug) === current;
      return '<a href="'+base+'/'+slug+'/"'+(here ? ' aria-current="page"' : '')+'>'+escape(copy[lang].tabs[i])+'</a>';
    }).join('')+'</div>';
  }

  /** Today · Daily · Weekly, for the Daily and Weekly lists. */
  function tabs(lang, current) {
    return '<nav class="section-tabs" aria-label="'+escape(copy[lang].navigation)+'">'+tabRow(lang, current)+'</nav>';
  }

  /** The same tabs and the data pages, for every market page. */
  function navigation(lang, current = 'today') {
    const base = lang === 'en' ? '/en' : '';
    return '<nav class="market-section-nav section-tabs'+(current === 'today' ? ' is-today' : '')+'" aria-label="'+escape(copy[lang].navigation)+'">'+tabRow(lang, current)
      +'<div class="market-wrap market-tools">'+tools.map(([key, path, icon], i) =>
        '<a href="'+base+path+'"'+(key === current ? ' aria-current="page"' : '')+'>'
        +'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icon+'"/></svg>'
        +'<span>'+escape(copy[lang].tools[i])+'</span></a>').join('')
      +'</div></nav>';
  }

  /** The session's one-liner: the line an editor typed, else the same day's Daily's own. */
  function oneLine(lang, typed, daily) {
    const text = String(typed || daily || '').replace(/\s+/g, ' ').trim();
    return text ? '<p class="mk-one-line"><b>'+escape(copy[lang].line)+'</b> '+escape(text)+'</p>' : '';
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

  root.MARKET_UI = { tabs, navigation, oneLine, tape, flowSummary, chartControls, marketCompanyIdentity, marketCompanyLabel, marketCompanyName, marketCompanyCredit, marketConcentration };
  if (typeof document !== 'undefined') {
    const ready = () => document.querySelectorAll('.indicator-chart').forEach(enhanceChart);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once:true });
    else ready();
  }
})(typeof window === 'undefined' ? globalThis : window);
