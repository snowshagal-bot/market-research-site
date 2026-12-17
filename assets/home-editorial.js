(function (root) {
  const core = ['note', 'research', 'basics'];
  const cadence = ['daily', 'weekly'];
  const paths = { note: 'notes', research: 'research', basics: 'basics', daily: 'daily', weekly: 'weekly' };
  const copy = {
    en: {
      note: 'Investment Insights', research: 'Research', basics: 'Market Basics', daily: 'Daily', weekly: 'Weekly',
      featured: 'Featured', latest: 'Latest Reports', market: 'Market Data & Tools', more: 'View all',
      briefing: 'Daily & Weekly', read: 'Read the report', guides: 'Data Guides', glossary: 'Glossary',
      tools: ['Market overview', 'Investor flows', 'Market close archive', 'Sectors and themes', 'Disclosures', 'Economic calendar']
    },
    ko: {
      note: '투자 인사이트', research: '리서치', basics: '시장 입문', daily: '데일리', weekly: '위클리',
      featured: '대표 리포트', latest: '최신 리포트', market: '마켓 데이터·도구', more: '전체 보기',
      briefing: '데일리 · 위클리', read: '리포트 읽기', guides: '데이터 길라잡이', glossary: '용어집',
      tools: ['마켓 요약', '투자자별 수급', '마감 기록', '업종·테마', '공시', '경제 캘린더']
    }
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const base = lang => lang === 'en' ? '/en' : '';
  const href = post => '/' + root.MARKET_LOCALE.normalizeReportPath(post.href).replace(/\.html?$/i, '');
  const publication = post => post.registeredAt || post.registeredDate || post.date || post.reportDate || '';
  const heading = (label, url, action, id) => '<div class="edition-heading"><h2 id="'+id+'">'+esc(label)+'</h2>'
    +(url ? '<a href="'+url+'">'+action+' <span aria-hidden="true">→</span></a>' : '')+'</div>';

  function editionPosts(input, lang) {
    const api = root.MARKET_LOCALE;
    const seen = new Set();
    return api.localePosts(input, lang)
      .filter(post => api.normalizeReportPath(post.href).startsWith('reports/'))
      .sort((a, b) => String(publication(b)).localeCompare(String(publication(a))))
      .filter(post => {
        const path = href(post);
        if (seen.has(path)) return false;
        seen.add(path);
        return true;
      });
  }

  function metadata(post, lang, text, withType) {
    // Show the edition date the report page and the archive show, not the upload day.
    const date = String(post.reportDate || post.date || post.registeredDate || publication(post)).slice(0, 10);
    const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? '<time datetime="'+date+'">'+date+'</time>' : '';
    const reading = typeof post.readingMinutes === 'number' && post.readingMinutes > 0
      ? '<span>'+post.readingMinutes+(lang === 'en' ? ' min read' : '분 읽기')+'</span>' : '';
    return '<div class="edition-meta">'+(withType && text[post.type] ? '<b>'+text[post.type]+'</b>' : '')+time+reading+'</div>';
  }

  function cover(post, lead) {
    if (!post.coverImage) return '';
    const original = '/'+String(post.coverImage).replace(/^\/+/, '');
    const thumb = /-450\.webp$/i.test(post.coverThumbnail || '') ? '/'+String(post.coverThumbnail).replace(/^\/+/, '') : '';
    const srcset = thumb ? ' srcset="'+esc(thumb)+' 450w, '+esc(original)+' 900w" sizes="'+(lead ? '(max-width: 550px) 110px, (max-width: 760px) 165px, 230px' : '(max-width: 550px) 58px, 72px')+'"' : '';
    return '<img class="edition-cover" src="'+esc(original)+'"'+srcset+' alt="" width="900" height="1350"'
      +(lead ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"')+'>';
  }

  function listItem(post, lang, text) {
    return '<li><a class="edition-list-link" href="'+esc(href(post))+'">'+metadata(post, lang, text, true)+'<strong>'+esc(post.title)+'</strong></a></li>';
  }

  function card(post, lang, text) {
    return '<article><a class="edition-card" href="'+esc(href(post))+'">'+cover(post, false)
      +'<div>'+metadata(post, lang, text, false)+'<h3>'+esc(post.title)+'</h3></div></a></article>';
  }

  function renderGuides(posts, lang) {
    const text = copy[lang];
    const guides = editionPosts(posts, lang).filter(post => post.type === 'basics' && /\/(?:en-)?basics-data-guide-/.test(href(post)));
    return guides.length ? '<ul class="edition-list guide-list">'+guides.map(post => listItem(post, lang, text)).join('')+'</ul>' : '';
  }

  function renderEdition(input, lang) {
    const text = copy[lang];
    const prefix = base(lang);
    const posts = editionPosts(input, lang);
    if (!posts.length) return '';
    const category = type => prefix+'/'+paths[type]+'/';
    const lead = posts.find(post => post.type === 'note' || post.type === 'research');
    const regular = cadence.map(type => posts.find(post => post.type === type)).filter(Boolean);
    const reserved = new Set([lead, ...regular]);
    const latest = posts.filter(post => !reserved.has(post)).slice(0, 5);
    latest.forEach(post => reserved.add(post));
    const features = core.map(type => {
      const items = posts.filter(post => post.type === type && !reserved.has(post)).slice(0, 3);
      items.forEach(post => reserved.add(post));
      return [type, items];
    });
    const snippet = lead && root.MARKET_LOCALE.editorialBlurb(lead);
    const leadMarkup = lead ? '<article class="edition-lead"><div class="edition-lead-copy"><p class="edition-kicker">'+text.featured+'</p>'
      +metadata(lead, lang, text, true)+'<h2><a href="'+esc(href(lead))+'">'+esc(lead.title)+'</a></h2>'
      +(snippet ? '<p class="edition-lead-summary">'+esc(snippet)+'</p>' : '')
      +'<a class="edition-read" href="'+esc(href(lead))+'">'+text.read+' <span aria-hidden="true">→</span></a></div>'
      +(lead.coverImage ? '<a class="edition-lead-visual" href="'+esc(href(lead))+'" tabindex="-1" aria-hidden="true">'+cover(lead, true)+'</a>' : '')
      +'</article>' : '';
    const latestMarkup = latest.length ? '<aside class="edition-latest" aria-labelledby="edition-latest">'
      +heading(text.latest, '#archive-heading', text.more, 'edition-latest')+'<ul class="edition-list">'
      +latest.map(post => listItem(post, lang, text)).join('')+'</ul></aside>' : '';
    const featuredSections = features.map(([type, items]) => '<section class="edition-section" aria-labelledby="edition-'+type+'">'
      +heading(text[type], category(type), text.more, 'edition-'+type)
      +'<div class="edition-cards">'+items.map(post => card(post, lang, text)).join('')+'</div>'
      +(type === 'basics' ? '<div class="edition-resources"><a href="'+category(type)+'#data-guides">'+text.guides+' →</a><a href="'+prefix+'/basics/glossary/">'+text.glossary+' →</a></div>' : '')
      +'</section>').join('');
    const briefings = '<section class="edition-section edition-briefing" aria-labelledby="edition-briefing">'
      +heading(text.briefing, '', '', 'edition-briefing')+'<div class="edition-cards">'
      +cadence.map(type => {
        const post = regular.find(item => item.type === type);
        return '<div class="edition-briefing-item"><a class="edition-read" href="'+category(type)+'">'+text[type]+' →</a>'
          +(post ? card(post, lang, text) : '')+'</div>';
      }).join('')+'</div></section>';
    const tools = ['/market/', '/market/investor-flows/', '/market/archive/', '/market/sectors/', '/disclosures/', '/calendar/'];
    const market = '<section class="edition-section" aria-labelledby="edition-market">'
      +heading(text.market, prefix+'/market/', text.more, 'edition-market')+'<div class="edition-resources">'
      +tools.map((path, i) => '<a href="'+prefix+path+'">'+text.tools[i]+' <span aria-hidden="true">→</span></a>').join('')
      +'</div></section>';
    return '<div class="edition-front">'+leadMarkup+latestMarkup+'</div>'+featuredSections+briefings+market;
  }

  root.HOME_EDITORIAL = { renderEdition, renderGuides };
})(typeof window !== 'undefined' ? window : globalThis);
