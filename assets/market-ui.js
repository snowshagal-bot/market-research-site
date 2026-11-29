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
    plot.addEventListener('pointerup', event => { if (event.pointerType === 'touch' || event.pointerType === 'pen') near(event); });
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

  root.MARKET_UI = { navigation, tape, flowSummary, chartControls };
  if (typeof document !== 'undefined') {
    const ready = () => document.querySelectorAll('.indicator-chart').forEach(enhanceChart);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once:true });
    else ready();
  }
})(typeof window === 'undefined' ? globalThis : window);
