(function (root) {
  const paths = { note: 'notes', research: 'research', basics: 'basics', daily: 'daily' };
  // The front carries the newest four Insights and the newest Research.
  const FEATURED = [['note', 4], ['research', 1]];
  // Latest posts by tab. Weekly has no tab of its own; it is listed with Daily.
  const TABS = [
    ['all', null], ['research', ['research']], ['note', ['note']], ['basics', ['basics']], ['daily', ['daily', 'weekly']]
  ];
  const TAB_SIZE = 5;
  const copy = {
    en: {
      note: 'Investment Insights', research: 'Research', basics: 'Market Basics', daily: 'Daily', weekly: 'Weekly',
      featured: 'Featured', previous: 'Previous report', next: 'Next report', latest: 'Latest', choose: 'Choose a list',
      tabs: { all: 'All', research: 'Research', note: 'Insights', basics: 'Basics', daily: 'Daily' }, more: label => 'All '+label
    },
    ko: {
      note: '투자 인사이트', research: '리서치', basics: '시장 입문', daily: '데일리', weekly: '위클리',
      featured: '대표 리포트', previous: '이전 리포트', next: '다음 리포트', latest: '최신 글', choose: '최신 글 고르기',
      tabs: { all: '전체', research: '리서치', note: '인사이트', basics: '입문', daily: '데일리' }, more: label => label+' 전체 보기'
    }
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const base = lang => lang === 'en' ? '/en' : '';
  const href = post => '/' + root.MARKET_LOCALE.normalizeReportPath(post.href).replace(/\.html?$/i, '');
  const publication = post => post.registeredAt || post.registeredDate || post.date || post.reportDate || '';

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

  // A report cover is a page of small text; at this size only its picture reads,
  // so the frame shows the chart part (.feat-cover in assets/editorial-shell.css).
  function cover(post, first) {
    if (!post.coverImage) return '';
    const original = '/'+String(post.coverImage).replace(/^\/+/, '');
    const thumb = /-450\.webp$/i.test(post.coverThumbnail || '') ? '/'+String(post.coverThumbnail).replace(/^\/+/, '') : '';
    const srcset = thumb ? ' srcset="'+esc(thumb)+' 450w, '+esc(original)+' 900w" sizes="(max-width: 760px) 150px, 450px"' : '';
    return '<span class="feat-cover feat-cover-'+esc(post.type)+'"><img src="'+esc(original)+'"'+srcset+' alt="" width="900" height="1350"'
      +(first ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"')+'></span>';
  }

  function listItem(post, lang, text, withType = true) {
    return '<li><a class="edition-list-link" href="'+esc(href(post))+'">'+metadata(post, lang, text, withType)+'<strong>'+esc(post.title)+'</strong></a></li>';
  }

  const arrow = path => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';

  function featured(posts, lang, text) {
    if (!posts.length) return '';
    const cards = posts.map((post, i) => {
      const blurb = root.MARKET_LOCALE.editorialBlurb(post);
      return '<li><a class="feat-card" href="'+esc(href(post))+'"><span class="feat-copy">'+metadata(post, lang, text, true)
        +'<strong>'+esc(post.title)+'</strong>'+(blurb ? '<span class="feat-summary">'+esc(blurb)+'</span>' : '')+'</span>'+cover(post, i === 0)+'</a></li>';
    }).join('');
    const steps = posts.length > 1 ? '<span class="feat-steps"><button type="button" data-feat-step="-1" aria-label="'+text.previous+'" disabled>'+arrow('m15 5-7 7 7 7')
      +'</button><b data-feat-count>1 / '+posts.length+'</b><button type="button" data-feat-step="1" aria-label="'+text.next+'">'+arrow('m9 5 7 7-7 7')+'</button></span>' : '';
    return '<section class="edition-featured" aria-labelledby="edition-featured"><div class="edition-heading"><h2 id="edition-featured">'+text.featured+'</h2>'+steps+'</div>'
      +'<ul class="feat-rail" id="feat-rail" tabindex="0" aria-labelledby="edition-featured">'+cards+'</ul></section>';
  }

  function latest(posts, shown, lang, text) {
    const lists = TABS.map(([key, types]) => [key, types
      ? posts.filter(post => types.includes(post.type)).slice(0, TAB_SIZE)
      : posts.filter(post => !shown.has(post)).slice(0, TAB_SIZE)]).filter(([, items]) => items.length);
    if (!lists.length) return '';
    const first = lists[0][0];
    return '<section class="edition-latest" aria-labelledby="edition-latest"><div class="edition-heading"><h2 id="edition-latest">'+text.latest+'</h2></div>'
      +'<div class="latest-tabs" role="group" aria-label="'+text.choose+'">'
      +lists.map(([key]) => '<button type="button" data-latest="'+key+'" aria-pressed="'+(key === first)+'">'+text.tabs[key]+'</button>').join('')+'</div>'
      +lists.map(([key, items]) => '<div data-latest-panel="'+key+'"'+(key === first ? '' : ' hidden')+'><ul class="edition-list">'
        +items.map(post => listItem(post, lang, text, key === 'all' || key === 'daily')).join('')+'</ul>'
        +(paths[key] ? '<a class="edition-read" href="'+base(lang)+'/'+paths[key]+'/">'+text.more(text.tabs[key])+' <span aria-hidden="true">›</span></a>' : '')+'</div>').join('')
      +'</section>';
  }

  function renderGuides(posts, lang) {
    const text = copy[lang];
    const guides = editionPosts(posts, lang).filter(post => post.type === 'basics' && /\/(?:en-)?basics-data-guide-/.test(href(post)));
    return guides.length ? '<ul class="edition-list guide-list">'+guides.map(post => listItem(post, lang, text)).join('')+'</ul>' : '';
  }

  function renderEdition(input, lang) {
    const text = copy[lang];
    const posts = editionPosts(input, lang);
    if (!posts.length) return '';
    const lead = FEATURED.flatMap(([type, count]) => posts.filter(post => post.type === type).slice(0, count));
    return '<div class="edition-front">'+featured(lead, lang, text)+latest(posts, new Set(lead), lang, text)+'</div>';
  }

  root.HOME_EDITORIAL = { renderEdition, renderGuides };
})(typeof window !== 'undefined' ? window : globalThis);
