(() => {
  const scriptEl = document.currentScript;
  const active = scriptEl?.dataset.category || '';
  const locale = scriptEl?.dataset.lang === 'en' || /^\/reports\/en\//i.test(location.pathname) ? 'en' : 'ko';
  const targetLocale = locale === 'en' ? 'ko' : 'en';
  const localeApi = window.MARKET_LOCALE;
  const copy = locale === 'en' ? {
    navLabel: 'Report site menu', barLabel: 'Mobile navigation', search: 'Search', more: 'More', searchFailed: 'Search unavailable. Try again.', switchLabel: 'Read in Korean', switchText: 'KO',
    comments: 'Comments', write: 'Write a comment', close: 'Close', nickname: 'Nickname', password: 'Deletion password', body: 'Write a comment.', website: 'Website', noteText: 'No account required · The password is used only for deletion.', submit: 'Post comment', loading: 'Loading comments…', empty: 'No comments yet.', delete: 'Delete',
    loadError: 'Could not load comments.', dbTitle: 'Comments are being prepared', dbText: 'Comments will be available after the database is connected.', retry: 'Please try again later.', posting: 'Posting…', postError: 'Could not post the comment.', posted: 'Comment posted.', deletePrompt: 'Enter the deletion password.', deleteError: 'Could not delete the comment.',
    shareHeading: 'Share', sharePrompt: 'Share this report', shareAction: 'Share', shareCopy: 'Copy link',
    shareCopied: 'Link copied', shareCopyManual: 'Copy this link:', shareFailed: 'Could not share this report.',
    shareAppsHint: 'Use your device share menu for Instagram and other apps',
    prevLabel: 'Previous', nextLabel: 'Next', relatedHeading: 'Related Reading', readMinSuffix: 'min read'
  } : {
    navLabel: '리포트 사이트 메뉴', barLabel: '모바일 주 메뉴', search: '검색', more: '더보기', searchFailed: '검색을 열지 못했습니다. 다시 시도하세요.', switchLabel: '영어로 읽기', switchText: 'EN',
    comments: '댓글', write: '댓글 쓰기', close: '닫기', nickname: '닉네임', password: '삭제용 비밀번호', body: '댓글을 입력하세요.', website: '웹사이트', noteText: '회원가입 없이 작성 · 비밀번호는 삭제할 때만 사용됩니다.', submit: '댓글 등록', loading: '댓글을 불러오는 중…', empty: '아직 댓글이 없습니다.', delete: '삭제',
    loadError: '댓글을 불러오지 못했습니다.', dbTitle: '댓글 기능 준비 중', dbText: '데이터베이스 연결 후 사용할 수 있습니다.', retry: '잠시 후 다시 시도해주세요.', posting: '등록 중…', postError: '댓글을 등록하지 못했습니다.', posted: '댓글이 등록되었습니다.', deletePrompt: '댓글 삭제 비밀번호를 입력하세요.', deleteError: '댓글을 삭제하지 못했습니다.',
    shareHeading: '공유', sharePrompt: '이 리포트를 공유하기', shareAction: '공유하기', shareCopy: '링크 복사',
    shareCopied: '링크를 복사했습니다', shareCopyManual: '아래 링크를 복사하세요:', shareFailed: '공유하지 못했습니다.',
    shareAppsHint: 'Instagram·KakaoTalk 등은 기기 공유 메뉴에서 선택',
    prevLabel: '이전 글', nextLabel: '다음 글', relatedHeading: '이어서 읽기', readMinSuffix: '분'
  };
  copy.menus = locale === 'en' ? { home: 'Home', market: 'Market', analysis: 'Analysis', basics: 'Basics' }
    : { home: '홈', market: '마켓', analysis: '분석', basics: '입문' };
  const homePath = locale === 'en' ? '/en/' : '/';
  // The site's three menus; the report's own type decides which one is lit.
  const currentSection = { note: 'analysis', research: 'analysis', basics: 'basics', daily: 'market', weekly: 'market' }[active] || '';
  function sectionPath(section) {
    return section === 'home' ? homePath : `${homePath}${section}/`;
  }
  const BAR_H = 52;
  // One quiet line under the bar says what this site is to a reader who came
  // straight from search. It scrolls away with the bar.
  const INTRO = locale === 'en' ? 'How to read the market, not what to buy' : '종목 추천 대신, 시장을 읽는 법';
  const INTRO_H = 40;
  const HEAD_H = BAR_H + INTRO_H;
  function cleanReportUrl(href) {
    const str = String(href || '').trim();
    const match = str.match(/^([^?#]*)([?#].*)?$/);
    const pathPart = (match && match[1]) || '';
    const suffix = (match && match[2]) || '';
    const p = `/${pathPart.replace(/^\/+/, '')}`;
    return /^\/reports\//i.test(p) ? `${p.replace(/\.html?$/i, '')}${suffix}` : `${p}${suffix}`;
  }
  const themeMedia = matchMedia('(prefers-color-scheme: dark)');
  const shellHosts = [];

  function savedTheme() {
    try { return localStorage.getItem('site-theme') || 'system'; }
    catch (_) { return 'system'; }
  }

  function resolvedTheme() {
    const preference = savedTheme();
    return preference === 'system' ? (themeMedia.matches ? 'dark' : 'light') : preference;
  }

  function applyShellTheme() {
    const theme = resolvedTheme();
    shellHosts.forEach(host => { host.dataset.theme = theme; });
    const footer = document.getElementById('site-footer');
    if (footer) footer.dataset.theme = theme;
  }

  function appendBeforeGlobalFooter(node) {
    const footer = document.getElementById('site-footer');
    document.body.insertBefore(node, footer || null);
  }

  themeMedia.addEventListener?.('change', () => {
    if (savedTheme() === 'system') applyShellTheme();
  });
  window.addEventListener('storage', event => {
    if (event.key === 'site-theme') applyShellTheme();
  });

  function mountReportNav() {
    if (document.getElementById('mrs-nav-host')) return;

    // The middleware writes this spacer into the first HTML, so the report
    // never moves when the bar arrives. Create it only when it is missing.
    let spacer = document.getElementById('mrs-nav-spacer');
    if (!spacer) {
      spacer = document.createElement('div');
      spacer.id = 'mrs-nav-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      if (document.body.firstChild) document.body.insertBefore(spacer, document.body.firstChild);
      else document.body.appendChild(spacer);
    }
    for (const [key, value] of Object.entries({
      display: 'block', width: '100%', height: HEAD_H + 'px', minHeight: HEAD_H + 'px',
      maxHeight: HEAD_H + 'px', margin: '0', padding: '0', border: '0', flex: '0 0 ' + HEAD_H + 'px'
    })) spacer.style.setProperty(key, value, 'important');

    const host = document.createElement('div');
    host.id = 'mrs-nav-host';
    shellHosts.push(host);
    applyShellTheme();
    const hostStyles = {
      all: 'initial', position: 'relative', display: 'block', width: '100%',
      height: HEAD_H + 'px', margin: '0', padding: '0', border: '0'
    };
    for (const [key, value] of Object.entries(hostStyles)) host.style.setProperty(key, value, 'important');

    spacer.removeAttribute('aria-hidden');
    spacer.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    const menu = section => `<a href="${sectionPath(section)}"${section === currentSection ? ' aria-current="true"' : ''}>${copy.menus[section]}</a>`;
    root.innerHTML = `
      <style>
        :host{all:initial;--shell-paper:#faf7f0;--shell-tint:#f0ebe1;--shell-ink:#172b41;--shell-muted:#59616a;--shell-line:#d9d2c5;--shell-gold:#785b32}
        :host([data-theme="dark"]){--shell-paper:#121c28;--shell-tint:#202e3d;--shell-ink:#f2eee3;--shell-muted:#adb7bf;--shell-line:#354452;--shell-gold:#d6bd91}
        *{box-sizing:border-box}
        .bar{height:52px;width:100%;background:var(--shell-paper);border-bottom:1px solid var(--shell-line);font:14px/1.25 system-ui,'Noto Sans KR',sans-serif;color:var(--shell-ink)}
        .inner{width:min(1180px,100%);height:100%;margin:auto;padding:0 14px;display:flex;gap:9px;align-items:center;min-width:0}
        a,button,summary{padding:0 8px;min-height:44px;display:inline-flex;align-items:center;color:inherit;border:0;text-decoration:none;background:none;font:inherit;font-weight:650;cursor:pointer;white-space:nowrap}
        a:hover,button:hover,summary:hover{background:var(--shell-tint)}
        a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--shell-gold);outline-offset:-2px}
        .home{font:700 19px/1 Georgia,serif;letter-spacing:-.02em}
        .menus{display:flex;gap:6px;margin-left:10px}
        .menus a{padding:0 12px;font-size:15px}
        .menus a[aria-current]{color:var(--shell-gold);box-shadow:inset 0 -2px var(--shell-gold)}
        .utilities{margin-left:auto;display:flex;gap:3px;align-items:center;flex:0 0 auto}
        .language{font-size:12px}
        button[hidden]{display:none}
        .search{gap:6px}
        details{position:relative}
        details>summary{list-style:none}
        details>summary::-webkit-details-marker{display:none}
        .other-links{position:absolute;z-index:2;right:0;top:100%;width:max-content;max-width:min(250px,90vw);padding:4px 6px;background:var(--shell-paper);border:1px solid var(--shell-line);display:grid}
        .other-links a{white-space:normal}
        .intro{height:40px;background:var(--shell-paper);border-bottom:1px solid var(--shell-line);color:var(--shell-ink)}
        .intro a{display:flex;justify-content:space-between;gap:12px;width:min(1180px,100%);height:39px;min-height:0;margin:auto;padding:0 22px;font:600 14px/1.3 Georgia,'Noto Serif KR',serif;letter-spacing:-.01em}
        .intro a>span:first-child{overflow:hidden;text-overflow:ellipsis}
        .intro a>span+span{font:500 12.5px/1 system-ui,'Noto Sans KR',sans-serif;color:var(--shell-muted)}
        @media(min-width:1024px){.home{font-size:23px}}
        @media(max-width:760px){.menus{display:none}}
        @media(max-width:600px){
          .inner{gap:3px;padding:0 6px}
          a,button,summary{padding-inline:6px;font-size:13px}
          .utilities{gap:0}
          .search svg{display:none}
          .intro a{padding:0 14px}
        }
      </style>
      <nav class="bar" aria-label="${copy.navLabel}"><div class="inner">
        <a class="home" href="${homePath}" aria-label="Snowshagal ${copy.menus.home}">Snowshagal</a>
        <div class="menus">${['market', 'analysis', 'basics'].map(menu).join('')}</div>
        <div class="utilities">
          <button type="button" data-library-current hidden></button>
          <button class="search" id="report-search-trigger" type="button" aria-haspopup="dialog"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><span>${copy.search}</span></button>
          <a class="language" id="report-language-switch" href="${targetLocale === 'en' ? '/en/' : '/'}" aria-label="${copy.switchLabel}">${copy.switchText}</a>
          <details><summary>${copy.more}</summary>
            <div class="other-links">
              <a href="${homePath}#my-library" data-library-open aria-haspopup="dialog">${locale === 'en' ? 'Saved' : '저장한 글'}</a>
              <a href="${homePath}tools/">${locale === 'en' ? 'Currency Tools' : '환율 도구'}</a>
              <a href="${homePath}about/">${locale === 'en' ? 'About' : '소개'}</a>
            </div>
          </details>
        </div>
      </div></nav><div class="intro"><a href="${homePath}about/"><span>${INTRO}</span><span>${locale === 'en' ? 'About' : '소개'} ›</span></a></div>`;

    const searchTrigger = root.getElementById('report-search-trigger');
    searchTrigger?.addEventListener('click', () => {
      searchTrigger.focus({ preventScroll: true });
      openReportSearch(searchTrigger);
    });
    const more = root.querySelector('details');
    more?.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !more.open) return;
      event.preventDefault();
      more.open = false;
      more.querySelector('summary')?.focus();
    });
    // A tap anywhere outside the menu closes it (the menu lives in a shadow root).
    document.addEventListener('click', event => {
      if (more?.open && !event.composedPath().includes(more)) more.open = false;
    });

    const languageLink = root.getElementById('report-language-switch');
    languageLink?.addEventListener('click', () => {
      try { localStorage.setItem('site-language', targetLocale); } catch (_) {}
    });
    void resolveReportLanguageLink(languageLink);
    window.READER_LIBRARY?.connectReport(root, fetchAllPosts());
  }

  // The same four tabs every other page has at the bottom of a phone screen.
  // The host sits after the footer and keeps the bar's height free there.
  function mountBottomBar() {
    if (document.getElementById('mrs-bar-host')) return;
    // Nine weeklies of summer 2026 have page buttons of their own down there.
    if (document.querySelector('.pagenav,.tocbtn')) return;
    const host = document.createElement('div');
    host.id = 'mrs-bar-host';
    shellHosts.push(host);
    applyShellTheme();
    host.style.setProperty('flex', '0 0 100%', 'important');
    document.body.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    const icons = {
      home: '<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-6h6v6"/>',
      market: '<path d="M3 3v18h18M6 16l5-5 4 2 6-7m-5 0h5v5"/>',
      analysis: '<circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 5 5M7 11l2-2 2 1 2-3"/>',
      basics: '<path d="M12 20a9 9 0 0 0-9-3V5a9 9 0 0 1 9 3 9 9 0 0 1 9-3v12a9 9 0 0 0-9 3zm0 0V8"/>'
    };
    root.innerHTML = `
      <style>
        :host{all:initial;display:none;--paper:#faf7f0;--tint:#f0ebe1;--muted:#59616a;--line:#d9d2c5;--gold:#785b32}
        :host([data-theme="dark"]){--paper:#121c28;--tint:#202e3d;--muted:#adb7bf;--line:#354452;--gold:#d6bd91}
        @media(max-width:760px){:host{display:block;height:calc(59px + env(safe-area-inset-bottom,0px));background:var(--tint)}}
        @media print{:host{display:none}}
        nav{position:fixed;inset:auto 0 0;z-index:40;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:0 6px env(safe-area-inset-bottom,0px);background:var(--paper);border-top:1px solid var(--line)}
        a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:58px;color:var(--muted);font:600 12.5px/1.2 system-ui,'Noto Sans KR',sans-serif;text-decoration:none;white-space:nowrap}
        a[aria-current]{color:var(--gold);background:var(--tint)}
        a:focus-visible{outline:2px solid var(--gold);outline-offset:-2px}
      </style>
      <nav aria-label="${copy.barLabel}">${Object.keys(icons).map(section => `<a href="${sectionPath(section)}"${section === currentSection ? ' aria-current="true"' : ''}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[section]}</svg><span>${copy.menus[section]}</span></a>`).join('')}</nav>`;
  }

  function openReportSearch(trigger) {
    let host = document.getElementById('mrs-search-host');
    if (host?.openSearch) {
      host.openSearch(trigger, resolvedTheme());
      return;
    }
    if (host || !scriptEl?.dataset.searchScript) return;
    host = document.createElement('div');
    host.id = 'mrs-search-host';
    host.attachShadow({ mode: 'open' });
    document.body.appendChild(host);
    const script = document.createElement('script');
    script.src = scriptEl.dataset.searchScript;
    script.dataset.reportSearch = 'true';
    script.dataset.lang = locale;
    trigger.setAttribute('aria-busy', 'true');
    const fail = () => {
      host.remove();
      script.remove();
      trigger.removeAttribute('aria-busy');
      trigger.setAttribute('aria-label', copy.searchFailed);
    };
    script.onerror = fail;
    script.onload = () => {
      if (!host.openSearch) { fail(); return; }
      trigger.removeAttribute('aria-busy');
      trigger.removeAttribute('aria-label');
      if (trigger.getRootNode().activeElement === trigger) host.openSearch(trigger, resolvedTheme());
    };
    document.head.appendChild(script);
  }

  async function resolveReportLanguageLink(link) {
    if (!link || !localeApi) return;
    const fallback = localeApi.homepagePath(targetLocale);
    const serverHref = scriptEl?.dataset.translationHref;
    link.href = serverHref || fallback;
    // An empty value means the server checked and found no counterpart.
    if (serverHref !== undefined) return;
    const posts = await fetchAllPosts();
    const counterpart = localeApi.findCounterpart(posts, location.pathname, targetLocale);
    if (counterpart?.href) link.href = cleanReportUrl(counterpart.href);
  }

  function reportKey() {
    try { return decodeURIComponent(location.pathname); }
    catch (_) { return location.pathname; }
  }

  function mountComments() {
    if (document.getElementById('mrs-comments-host')) return;

    const host = document.createElement('section');
    host.id = 'mrs-comments-host';
    host.setAttribute('aria-label', copy.comments);
    shellHosts.push(host);
    applyShellTheme();
    const hostStyles = {
      all: 'initial', display: 'block', position: 'relative', width: '100%', maxWidth: '100%',
      clear: 'both', flex: '0 0 100%', margin: '0', padding: '0', border: '0', boxSizing: 'border-box'
    };
    for (const [key, value] of Object.entries(hostStyles)) host.style.setProperty(key, value, 'important');
    appendBeforeGlobalFooter(host);

    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host{all:initial}*{box-sizing:border-box}.wrap{background:#f7f3eb;color:#22241f;border-top:1px solid #d8d0c2;padding:54px 20px 70px;font-family:Inter,Pretendard,'Noto Sans KR','Apple SD Gothic Neo',system-ui,-apple-system,sans-serif;line-height:1.55}.inner{width:min(820px,100%);margin:0 auto}.head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:15px;border-bottom:1px solid #d8d0c2}.head h2{margin:0;font-size:21px;line-height:1.2;letter-spacing:-.035em}.head-actions{display:flex;align-items:center;gap:10px}.count{font-size:12px;color:#77776f}.compose-toggle{display:none;min-height:32px;padding:0 12px;border:1px solid #d8d0c2;border-radius:999px;background:#fbf8f1;color:#333730;font:inherit;font-size:11px;font-weight:800;cursor:pointer}.compose-toggle:hover{background:#eee8dd}.compose-toggle:disabled{opacity:.45;cursor:default}.form{padding:20px 0 22px;border-bottom:1px solid #d8d0c2}.fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}.input,.textarea{width:100%;border:1px solid #d8d0c2;border-radius:10px;background:#fbf8f1;color:#22241f;font:inherit;font-size:14px;outline:none}.input{height:42px;padding:0 12px}.textarea{min-height:96px;padding:11px 12px;resize:vertical;margin-top:10px}.input:focus,.textarea:focus{border-color:#6d786e;box-shadow:0 0 0 2px rgba(65,82,70,.07)}.form-bottom{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:10px}.note{font-size:11px;color:#7d7d75}.submit{min-height:38px;padding:0 18px;border:0;border-radius:999px;background:#222622;color:#fff;font:inherit;font-size:12px;font-weight:800;cursor:pointer}.submit:hover{background:#343934}.submit:disabled{opacity:.45;cursor:default}.hp{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;overflow:hidden!important}.status{min-height:20px;padding-top:9px;font-size:11px;color:#786c58}.list{display:grid}.empty,.loading,.unavailable{padding:28px 0;color:#88877f;font-size:13px}.comment{padding:18px 0;border-bottom:1px solid #e0d9ce}.comment-head{display:flex;align-items:center;gap:9px;margin-bottom:7px}.nickname{font-size:13px;font-weight:850;color:#242722}.date{font-size:10px;color:#949088}.delete{margin-left:auto;border:0;background:none;padding:4px 0 4px 8px;color:#969189;font:inherit;font-size:10px;cursor:pointer}.delete:hover{color:#22241f}.body{margin:0;color:#41433e;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}.unavailable{padding:22px 0}.unavailable b{display:block;color:#555750;margin-bottom:3px}.disabled-form{opacity:.45;pointer-events:none}@media(max-width:600px){.wrap{padding:34px 14px 48px}.head{padding-bottom:13px}.head h2{font-size:19px}.head-actions{gap:8px}.compose-toggle{display:inline-flex;align-items:center;justify-content:center}.form{display:none;padding:16px 0 20px}.form.open{display:block}.fields{grid-template-columns:1fr}.form-bottom{align-items:flex-start;flex-direction:column}.submit{width:100%}.textarea{min-height:105px}.input,.textarea{font-size:16px}.delete{display:inline-flex;align-items:center;min-height:40px;padding:0 0 0 14px;font-size:11px}.comment{padding:16px 0}.body{font-size:13px}.empty,.loading,.unavailable{padding:22px 0}}
      </style>
      <style>
        :host{--comments-bg:#f7f3eb;--comments-panel:#fbf8f1;--comments-hover:#eee8dd;--comments-text:#22241f;--comments-text-2:#41433e;--comments-muted:#666c67;--comments-line:#d8d0c2;--comments-primary:#222622;--comments-primary-text:#fff;--comments-focus:#344b40;--comments-status:#6d5b3e}
        :host([data-theme="dark"]){--comments-bg:#1c1f1c;--comments-panel:#222622;--comments-hover:#2b302b;--comments-text:#edf0ec;--comments-text-2:#c2c8c2;--comments-muted:#aab1aa;--comments-line:#3b423c;--comments-primary:#edf0ec;--comments-primary-text:#161816;--comments-focus:#a8c1b1;--comments-status:#d5bd96}
        .wrap{background:var(--comments-bg);color:var(--comments-text);border-top-color:var(--comments-line)}.head,.form{border-bottom-color:var(--comments-line)}.count,.note,.empty,.loading,.unavailable,.date,.delete{color:var(--comments-muted)}.compose-toggle,.input,.textarea{background:var(--comments-panel);color:var(--comments-text);border-color:var(--comments-line)}.input::placeholder,.textarea::placeholder{color:var(--comments-muted);opacity:1}.compose-toggle:hover{background:var(--comments-hover)}.input:focus,.textarea:focus{border-color:var(--comments-focus)}.submit{background:var(--comments-primary);color:var(--comments-primary-text)}.submit:hover{background:var(--comments-primary);filter:brightness(.92)}.status{color:var(--comments-status)}.comment{border-bottom-color:var(--comments-line)}.nickname{color:var(--comments-text)}.delete:hover{color:var(--comments-text)}.body,.unavailable b{color:var(--comments-text-2)}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--comments-focus);outline-offset:2px}
      </style>
      <div class="wrap"><div class="inner">
        <div class="head"><h2>${copy.comments}</h2><div class="head-actions"><span class="count" id="count">0</span><button class="compose-toggle" id="compose-toggle" type="button" aria-expanded="false">${copy.write}</button></div></div>
        <form class="form" id="comment-form">
          <div class="fields"><input class="input" id="nickname" maxlength="20" placeholder="${copy.nickname}" aria-label="${copy.nickname}" autocomplete="nickname" required><input class="input" id="password" type="password" minlength="4" maxlength="64" placeholder="${copy.password}" aria-label="${copy.password}" autocomplete="new-password" required></div>
          <textarea class="textarea" id="body" maxlength="1000" placeholder="${copy.body}" aria-label="${copy.body}" required></textarea>
          <label class="hp" aria-hidden="true">${copy.website}<input id="website" tabindex="-1" autocomplete="off"></label>
          <div class="form-bottom"><span class="note">${copy.noteText}</span><button class="submit" id="submit" type="submit">${copy.submit}</button></div>
          <div class="status" id="status" aria-live="polite"></div>
        </form>
        <div class="list" id="list"><div class="loading">${copy.loading}</div></div>
      </div></div>`;

    const $ = id => root.getElementById(id);
    const form = $('comment-form');
    const nickname = $('nickname');
    const password = $('password');
    const body = $('body');
    const website = $('website');
    const submit = $('submit');
    const status = $('status');
    const list = $('list');
    const count = $('count');
    const composeToggle = $('compose-toggle');
    const key = reportKey();
    let comments = [];

    try { nickname.value = localStorage.getItem('mrs-comment-nickname') || ''; } catch (_) {}

    function isMobile() {
      return window.matchMedia('(max-width: 600px)').matches;
    }

    function setComposer(open, focus = false) {
      if (!isMobile()) return;
      form.classList.toggle('open', open);
      composeToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      composeToggle.textContent = open ? copy.close : copy.write;
      if (open && focus) setTimeout(() => nickname.focus(), 0);
    }

    composeToggle.addEventListener('click', () => {
      const open = !form.classList.contains('open');
      setComposer(open, open);
    });

    function formatDate(value) {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return '';
      return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'ko-KR', { year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' }).format(d);
    }

    function render() {
      count.textContent = String(comments.length);
      list.innerHTML = '';
      if (!comments.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = copy.empty;
        list.appendChild(empty);
        return;
      }
      comments.forEach(comment => {
        const item = document.createElement('article');
        item.className = 'comment';
        const head = document.createElement('div');
        head.className = 'comment-head';
        const name = document.createElement('span');
        name.className = 'nickname';
        name.textContent = comment.nickname;
        const date = document.createElement('time');
        date.className = 'date';
        date.dateTime = comment.createdAt;
        date.textContent = formatDate(comment.createdAt);
        const del = document.createElement('button');
        del.className = 'delete';
        del.type = 'button';
        del.textContent = copy.delete;
        del.addEventListener('click', () => deleteComment(comment));
        const text = document.createElement('p');
        text.className = 'body';
        text.textContent = comment.body;
        head.append(name, date, del);
        item.append(head, text);
        list.appendChild(item);
      });
    }

    async function load() {
      try {
        const res = await fetch('/api/comments?report=' + encodeURIComponent(key), { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(locale === 'en' ? copy.loadError : (data.message || copy.loadError)), { code: data.error });
        comments = Array.isArray(data.comments) ? data.comments : [];
        render();
      } catch (err) {
        list.innerHTML = '';
        const box = document.createElement('div');
        box.className = 'unavailable';
        const b = document.createElement('b');
        b.textContent = err.code === 'DB_NOT_CONFIGURED' ? copy.dbTitle : copy.loadError;
        const small = document.createElement('span');
        small.textContent = err.code === 'DB_NOT_CONFIGURED' ? copy.dbText : copy.retry;
        box.append(b, small);
        list.appendChild(box);
        form.classList.add('disabled-form');
        submit.disabled = true;
        composeToggle.disabled = true;
      }
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const payload = {
        report: key,
        nickname: nickname.value.trim(),
        password: password.value,
        body: body.value.trim(),
        website: website.value
      };
      submit.disabled = true;
      submit.textContent = copy.posting;
      status.textContent = '';
      try {
        const res = await fetch('/api/comments', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(locale === 'en' ? copy.postError : (data.message || copy.postError));
        if (data.comment) comments.push(data.comment);
        try { localStorage.setItem('mrs-comment-nickname', payload.nickname); } catch (_) {}
        body.value = '';
        password.value = '';
        status.textContent = copy.posted;
        render();
        if (isMobile()) setComposer(false);
      } catch (err) {
        status.textContent = err.message || copy.postError;
      } finally {
        submit.disabled = false;
        submit.textContent = copy.submit;
      }
    });

    async function deleteComment(comment) {
      const pw = prompt(copy.deletePrompt);
      if (pw === null) return;
      try {
        const res = await fetch('/api/comments', {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: comment.id, report: key, password: pw })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(locale === 'en' ? copy.deleteError : (data.message || copy.deleteError));
        comments = comments.filter(c => c.id !== comment.id);
        render();
      } catch (err) {
        alert(err.message || copy.deleteError);
      }
    }

    load();
  }

  /* Share ---------------------------------------------------------------------
     One editorial share section per report, injected between the report body
     and the comments. The URL builders are pure and exported on
     window.REPORT_SHELL so tests can assert real output instead of grepping
     this source; Korean titles and Korean report paths are the cases that
     actually break, and only real encoding catches them.
  -------------------------------------------------------------------------- */

  // Share the canonical URL, never the address bar: a report reached through
  // ?category= or #section must still share as one stable link.
  function canonicalShareUrl(doc = document, loc = location) {
    const link = doc.querySelector('link[rel="canonical"]');
    const declared = link?.getAttribute('href');
    if (declared) {
      try { return new URL(declared, loc.href).href; } catch (_) {}
    }
    try {
      const url = new URL(loc.href);
      url.search = '';
      url.hash = '';
      return url.href;
    } catch (_) {
      return String(loc.href || '').split('#')[0].split('?')[0];
    }
  }

  function metaContent(doc, selector) {
    return (doc.querySelector(selector)?.getAttribute('content') || '').trim();
  }

  function shareTitle(doc = document) {
    return metaContent(doc, 'meta[property="og:title"]') || (doc.title || '').trim();
  }

  function shareText(doc = document) {
    return metaContent(doc, 'meta[name="description"]')
      || metaContent(doc, 'meta[property="og:description"]');
  }

  // Copy Link / X / Facebook / LinkedIn only. Everything else reaches its app
  // through the operating system share sheet.
  function shareLinks(url, title) {
    const query = (params) => new URLSearchParams(params).toString();
    return {
      x: `https://x.com/intent/tweet?${query({ text: title, url })}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?${query({ u: url })}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?${query({ url })}`
    };
  }

  // Capability, not user agent: a coarse pointer with no hover is a phone or a
  // tablet, where the system share sheet is the better experience. Desktop uses
  // the popover even where navigator.share exists.
  function prefersNativeShare(nav = typeof navigator === 'undefined' ? null : navigator) {
    if (typeof nav?.share !== 'function') return false;
    try { return matchMedia('(pointer: coarse) and (hover: none)').matches; }
    catch (_) { return false; }
  }

  async function copyText(value) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch (_) {}
    try {
      const field = document.createElement('textarea');
      field.value = value;
      field.setAttribute('readonly', '');
      field.style.setProperty('position', 'fixed', 'important');
      field.style.setProperty('top', '-1000px', 'important');
      field.style.setProperty('opacity', '0', 'important');
      document.body.appendChild(field);
      field.select();
      field.setSelectionRange(0, value.length);
      const copied = document.execCommand('copy');
      field.remove();
      if (copied) return true;
    } catch (_) {}
    return false;
  }

  // Canonical Topic Tags: uses window.TAG_REGISTRY when provided by server bootstrap or tags.js
  function getTagRegistry() {
    return (window.TAG_REGISTRY && typeof window.TAG_REGISTRY === 'object')
      ? window.TAG_REGISTRY
      : {};
  }

  function tagLabel(tagKey, loc) {
    const l = loc || locale;
    const entry = getTagRegistry()[tagKey];
    return entry ? (entry[l] || entry.ko || '') : '';
  }

  function formatTags(tags, loc) {
    if (!Array.isArray(tags) || !tags.length) return '';
    return tags.map(t => tagLabel(t, loc)).filter(Boolean).join(' · ');
  }

  function formatReadingTime(mins, loc) {
    if (typeof mins !== 'number' || mins <= 0) return '';
    const l = loc || locale;
    if (l === 'en') return `${mins} min read`;
    return `약 ${mins}분`;
  }

  function normalizeReportPath(value) {
    let path = String(value || '').split(/[?#]/, 1)[0].replace(/^\/+/, '');
    try { path = decodeURIComponent(path); } catch (_) {}
    return path.replace(/\.html?$/i, '').toLowerCase();
  }

  function postLang(post) {
    return post?.lang === 'en' ? 'en' : 'ko';
  }

  function findAdjacentReports(allPosts, currentPath, targetLang) {
    const list = Array.isArray(allPosts) ? allPosts : [];
    const normalizedTarget = normalizeReportPath(currentPath);
    const current = list.find(p => normalizeReportPath(p.href) === normalizedTarget) || null;
    if (!current) return { prev: null, next: null, current: null };

    const lang = targetLang || postLang(current);
    const category = current.type;

    const sameCategoryPosts = list.filter(p => postLang(p) === lang && p.type === category && p.href);

    sameCategoryPosts.sort((a, b) => {
      const dateA = String(a.reportDate || a.date || '');
      const dateB = String(b.reportDate || b.date || '');
      const cmp = dateA.localeCompare(dateB);
      if (cmp !== 0) return cmp;
      return String(a.registeredAt || '').localeCompare(String(b.registeredAt || ''));
    });

    const index = sameCategoryPosts.findIndex(p => p.id === current.id || normalizeReportPath(p.href) === normalizedTarget);
    if (index === -1) return { prev: null, next: null, current };

    const prev = index > 0 ? sameCategoryPosts[index - 1] : null;
    const next = index < sameCategoryPosts.length - 1 ? sameCategoryPosts[index + 1] : null;

    return { prev, next, current };
  }

  function rankRelatedReports(allPosts, currentPost, targetLang, limit = 3) {
    const list = Array.isArray(allPosts) ? allPosts : [];
    if (!currentPost) return [];

    const lang = targetLang || postLang(currentPost);
    const currentTags = Array.isArray(currentPost.tags) ? currentPost.tags : [];
    const currentId = currentPost.id;
    const currentHref = normalizeReportPath(currentPost.href);

    const candidates = list.filter(p => {
      if (postLang(p) !== lang) return false;
      if (p.id && currentId && p.id === currentId) return false;
      if (normalizeReportPath(p.href) === currentHref) return false;
      return Boolean(p.href);
    });

    const scored = candidates.map(candidate => {
      const candidateTags = Array.isArray(candidate.tags) ? candidate.tags : [];
      const sharedCount = candidateTags.filter(t => currentTags.includes(t)).length;
      let score = sharedCount * 10;
      if (candidate.type === currentPost.type) score += 2;
      return { post: candidate, score, sharedCount };
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const dateA = String(a.post.reportDate || a.post.date || '');
      const dateB = String(b.post.reportDate || b.post.date || '');
      const cmp = dateB.localeCompare(dateA);
      if (cmp !== 0) return cmp;
      return String(b.post.registeredAt || '').localeCompare(String(a.post.registeredAt || ''));
    });

    const results = [];
    const chosenIds = new Set();

    for (const item of scored) {
      if (results.length >= limit) break;
      if (item.score > 0) {
        results.push(item.post);
        chosenIds.add(item.post.id);
      }
    }

    if (results.length < limit) {
      const sameCatLatest = candidates
        .filter(p => p.type === currentPost.type && !chosenIds.has(p.id))
        .sort((a, b) => {
          const dateA = String(a.reportDate || a.date || '');
          const dateB = String(b.reportDate || b.date || '');
          const cmp = dateB.localeCompare(dateA);
          return cmp !== 0 ? cmp : String(b.registeredAt || '').localeCompare(String(a.registeredAt || ''));
        });
      for (const p of sameCatLatest) {
        if (results.length >= limit) break;
        results.push(p);
        chosenIds.add(p.id);
      }
    }

    if (results.length < limit) {
      const otherCatLatest = candidates
        .filter(p => !chosenIds.has(p.id))
        .sort((a, b) => {
          const dateA = String(a.reportDate || a.date || '');
          const dateB = String(b.reportDate || b.date || '');
          const cmp = dateB.localeCompare(dateA);
          return cmp !== 0 ? cmp : String(b.registeredAt || '').localeCompare(String(a.registeredAt || ''));
        });
      for (const p of otherCatLatest) {
        if (results.length >= limit) break;
        results.push(p);
        chosenIds.add(p.id);
      }
    }

    return results.slice(0, limit);
  }

  let cachedPostsPromise = null;
  function fetchAllPosts() {
    if (Array.isArray(window.RESEARCH_POSTS) && window.RESEARCH_POSTS.length) {
      return Promise.resolve(window.RESEARCH_POSTS);
    }
    if (!cachedPostsPromise) {
      cachedPostsPromise = fetch('/data/posts.json')
        .then(r => r.ok ? r.json() : [])
        .catch(() => []);
    }
    return cachedPostsPromise;
  }

  function mountDiscovery() {
    if (document.getElementById('mrs-discovery-host')) return;

    const host = document.createElement('section');
    host.id = 'mrs-discovery-host';
    host.setAttribute('aria-label', locale === 'en' ? 'Report Navigation and Related Reading' : '리포트 이전/다음 및 관련 글');
    shellHosts.push(host);
    applyShellTheme();

    const hostStyles = {
      all: 'initial', display: 'block', position: 'relative', width: '100%', maxWidth: '100%',
      clear: 'both', flex: '0 0 100%', margin: '0', padding: '0', border: '0', boxSizing: 'border-box'
    };
    for (const [key, value] of Object.entries(hostStyles)) host.style.setProperty(key, value, 'important');
    appendBeforeGlobalFooter(host);

    // A Daily report's link to its session's market page. The server writes it
    // into #mrs-reading-nav only when that close is published; it is read here
    // because this block replaces that nav.
    const marketSession = readMarketSessionLink();

    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host{all:initial}*{box-sizing:border-box}
        .wrap{background:#f7f3eb;color:#22241f;border-top:1px solid #d8d0c2;padding:44px 20px 52px;font-family:Inter,Pretendard,'Noto Sans KR','Apple SD Gothic Neo',system-ui,-apple-system,sans-serif;line-height:1.55}
        .inner{width:min(820px,100%);margin:0 auto}
        
        /* Previous / Next: Editorial Thin-Rule Style */
        .prevnext{display:grid;grid-template-columns:1fr 1fr;gap:32px;padding-bottom:36px;border-bottom:1px solid #d8d0c2}
        .nav-col{min-width:0}
        .nav-col.col-prev-wrap{padding-right:16px;border-right:1px solid #e0d9ce}
        .nav-col.col-next-wrap{padding-left:16px}
        .nav-col.empty-slot{display:block}
        .nav-link{display:flex;flex-direction:column;gap:6px;padding:0;background:none;border:0;text-decoration:none;color:inherit;transition:opacity .15s ease}
        .nav-link:hover .nav-title{color:#000;text-decoration:underline;text-underline-offset:3px}
        .nav-link.col-next{text-align:right;align-items:flex-end}
        .nav-link.col-prev{text-align:left;align-items:flex-start}
        .nav-dir{font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#7d7d75}
        .nav-title{font-family:Georgia,'Noto Serif KR',serif;font-size:17px;font-weight:600;line-height:1.35;color:#22241f;word-break:keep-all;overflow-wrap:anywhere}
        .nav-meta{font-size:12px;color:#7d7d75}

        /* This session's market page */
        .market-session{display:flex;flex-direction:column;gap:6px;padding-bottom:28px;margin-bottom:32px;border-bottom:1px solid #d8d0c2;text-decoration:none;color:inherit}
        .market-session[hidden]{display:none}
        .market-session:hover .nav-title{color:#000;text-decoration:underline;text-underline-offset:3px}

        /* Related Reading */
        .related{padding-top:40px}
        .related-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:20px}
        .related-heading{margin:0;font-size:12px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#7d7d75}
        .related-list{display:flex;flex-direction:column}
        .related-item{display:grid;grid-template-columns:48px minmax(0,1fr);gap:14px;align-items:start;padding:20px 0;border-bottom:1px solid #e0d9ce;text-decoration:none;color:inherit;transition:background .15s ease}
        .related-item:last-child{border-bottom:0}
        .related-item:hover .related-title{color:#000;text-decoration:underline;text-underline-offset:3px}
        .related-cover{display:block;width:48px;height:68px;object-fit:cover;border:1px solid var(--disc-border)}
        .related-item.no-cover{grid-template-columns:minmax(0,1fr)}
        .related-meta time{font-variant-numeric:tabular-nums}
        .related-content{min-width:0;display:flex;flex-direction:column;gap:5px}
        .related-title{font-family:Georgia,'Noto Serif KR',serif;font-size:17px;font-weight:600;line-height:1.35;color:#22241f;word-break:keep-all;overflow-wrap:anywhere}
        .related-summary{margin:0;font-size:13px;color:#535850;line-height:1.5;word-break:keep-all;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;line-clamp:3;overflow:hidden}
        .related-meta{font-size:12px;color:#7d7d75;display:flex;flex-wrap:wrap;align-items:center;gap:6px}
        .related-tags{color:#535850}

        @media(max-width:680px){
          .wrap{padding:32px 14px 40px}
          .prevnext{grid-template-columns:1fr;gap:20px;padding-bottom:28px}
          .nav-col.col-prev-wrap{padding-right:0;border-right:0;padding-bottom:16px;border-bottom:1px solid #e0d9ce}
          .nav-col.col-next-wrap{padding-left:0}
          .nav-link.col-next{text-align:left;align-items:flex-start}
          .nav-col.empty-slot{display:none}
          .nav-title{font-size:15.5px}
          .market-session{padding-bottom:22px;margin-bottom:24px}
          .related{padding-top:30px}
          .related-item{gap:12px;padding:16px 0}
          .related-title{font-size:15.5px}
          .related-summary{-webkit-line-clamp:2;line-clamp:2}
        }
      </style>
      <style>
        :host{--disc-bg:#faf7f0;--disc-text:#172b41;--disc-text-2:#333b43;--disc-muted:#59616a;--disc-line:#d9d2c5;--disc-border:#d9d2c5;--disc-focus:#785b32}
        :host([data-theme="dark"]){--disc-bg:#121c28;--disc-text:#f2eee3;--disc-text-2:#d1d7dd;--disc-muted:#adb7bf;--disc-line:#354452;--disc-border:#354452;--disc-focus:#d6bd91}
        .wrap{background:var(--disc-bg);color:var(--disc-text);border-top-color:var(--disc-line)}
        .prevnext,.market-session{border-bottom-color:var(--disc-line)}
        .nav-col.col-prev-wrap{border-right-color:var(--disc-border)}
        .nav-title{color:var(--disc-text)}
        .nav-dir,.nav-meta{color:var(--disc-muted)}
        .related-heading{color:var(--disc-text);font:600 26px/1.2 Georgia,serif;text-transform:none;letter-spacing:0}
        .related-item{border-bottom-color:var(--disc-border)}
        .related-title{color:var(--disc-text)}
        .related-summary,.related-tags{color:var(--disc-text-2)}
        :host([data-theme="dark"]) .nav-link:hover .nav-title,:host([data-theme="dark"]) .market-session:hover .nav-title,:host([data-theme="dark"]) .related-item:hover .related-title{color:#fff}
        @media(max-width:680px){.nav-col.col-prev-wrap{border-bottom-color:var(--disc-border)}}
        .nav-link:focus-visible,.market-session:focus-visible,.related-item:focus-visible{outline:2px solid var(--disc-focus);outline-offset:3px}
      </style>
      <div class="wrap" id="discovery-wrap" hidden>
        <div class="inner">
          <a class="market-session" id="market-session-link" hidden></a>
          <nav class="prevnext" id="prevnext-container" aria-label="${locale === 'en' ? 'Previous and Next Reports' : '이전/다음 리포트'}"></nav>
          <section class="related" id="related-container" aria-labelledby="related-heading"></section>
        </div>
      </div>
    `;

    fetchAllPosts().then(allPosts => {
      if (!allPosts || !allPosts.length) return;
      const currentPath = location.pathname;
      const { prev, next, current } = findAdjacentReports(allPosts, currentPath, locale);
      if (!current) return;

      const wrap = root.getElementById('discovery-wrap');
      const prevnextContainer = root.getElementById('prevnext-container');
      const relatedContainer = root.getElementById('related-container');

      // Render Prev / Next
      let prevnextHtml = '';
      if (prev) {
        const prevRead = formatReadingTime(prev.readingMinutes, locale);
        const prevMeta = [prev.reportDate || prev.date, prevRead].filter(Boolean).join(' · ');
        prevnextHtml += `
          <div class="nav-col col-prev-wrap">
            <a class="nav-link col-prev" href="${cleanReportUrl(prev.href)}" rel="prev">
              <span class="nav-dir">${copy.prevLabel}</span>
              <strong class="nav-title">← ${escapeHtml(prev.title)}</strong>
              <span class="nav-meta">${escapeHtml(prevMeta)}</span>
            </a>
          </div>
        `;
      } else {
        prevnextHtml += `<div class="nav-col col-prev-wrap empty-slot" aria-hidden="true"></div>`;
      }

      if (next) {
        const nextRead = formatReadingTime(next.readingMinutes, locale);
        const nextMeta = [next.reportDate || next.date, nextRead].filter(Boolean).join(' · ');
        prevnextHtml += `
          <div class="nav-col col-next-wrap">
            <a class="nav-link col-next" href="${cleanReportUrl(next.href)}" rel="next">
              <span class="nav-dir">${copy.nextLabel}</span>
              <strong class="nav-title">${escapeHtml(next.title)} →</strong>
              <span class="nav-meta">${escapeHtml(nextMeta)}</span>
            </a>
          </div>
        `;
      } else {
        prevnextHtml += `<div class="nav-col col-next-wrap empty-slot" aria-hidden="true"></div>`;
      }

      if (prev || next) {
        prevnextContainer.innerHTML = prevnextHtml;
      } else {
        prevnextContainer.hidden = true;
      }

      // Render Related Reading
      const related = rankRelatedReports(allPosts, current, locale, 3);
      if (related && related.length) {
        const itemsHtml = related.map(item => {
          const coverPath = '/'+String(item.coverThumbnail || item.coverImage || '').replace(/^\/+/, '');
          const cover = coverPath.startsWith('/covers/') ? coverPath : '';
          const date = String(item.registeredDate || item.registeredAt || item.reportDate || item.date || '').slice(0, 10);
          // Summary, else description, else nothing (assets/locale.js).
          const summary = localeApi?.editorialBlurb?.(item) || '';
          const readTime = formatReadingTime(item.readingMinutes, locale);
          const tags = formatTags(item.tags, locale);
          const metaParts = [readTime, tags].filter(Boolean);
          return `
            <a class="related-item${cover ? '' : ' no-cover'}" href="${escapeHtml(cleanReportUrl(item.href))}">
              ${cover ? `<img class="related-cover" src="${escapeHtml(cover)}" alt="" width="48" height="68" loading="lazy" decoding="async">` : ''}
              <div class="related-content">
                <strong class="related-title">${escapeHtml(item.title)}</strong>
                ${summary ? `<p class="related-summary">${escapeHtml(summary)}</p>` : ''}
                <div class="related-meta">
                  ${date ? `<time datetime="${escapeHtml(date)}">${escapeHtml(date)}</time>` : ''}
                  ${metaParts.length ? `<span>${escapeHtml(metaParts.join(' · '))}</span>` : ''}
                </div>
              </div>
            </a>
          `;
        }).join('');

        relatedContainer.innerHTML = `
          <div class="related-head">
            <h3 class="related-heading" id="related-heading">${copy.relatedHeading}</h3>
          </div>
          <div class="related-list">
            ${itemsHtml}
          </div>
        `;
        window.READER_LIBRARY?.watch(relatedContainer.querySelector('.related-list'), '.related-item');
      } else {
        relatedContainer.hidden = true;
      }

      if (marketSession) {
        const marketLink = root.getElementById('market-session-link');
        marketLink.setAttribute('href', marketSession.href);
        marketLink.innerHTML = `<span class="nav-dir">${escapeHtml(marketSession.label)}</span><strong class="nav-title">${escapeHtml(marketSession.title)} →</strong>`;
        marketLink.hidden = false;
      }

      if (prev || next || (related && related.length) || marketSession) {
        wrap.hidden = false;
        document.getElementById('mrs-reading-nav')?.remove();
      }
    });
  }

  // { href, label, title } of the server-written session link, or null. Only a
  // same-site /market/YYYY-MM-DD/ path is taken.
  function readMarketSessionLink() {
    const link = document.getElementById('mrs-reading-nav')?.querySelector?.('a[data-market-session]');
    const href = String(link?.getAttribute?.('href') || '');
    if (!/^(?:\/en)?\/market\/\d{4}-\d{2}-\d{2}\/$/.test(href)) return null;
    const text = selector => String(link.querySelector?.(selector)?.textContent || '').trim();
    const title = text('strong');
    return title ? { href, label: text('span'), title } : null;
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  }

  window.REPORT_SHELL = { canonicalShareUrl, shareTitle, shareText, shareLinks, prefersNativeShare };
  window.REPORT_DISCOVERY = { findAdjacentReports, rankRelatedReports, normalizeReportPath, formatTags, tagLabel };

  const SHARE_ICONS = {
    copy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M17.5 3h3.2l-7 8 8.2 10h-6.4l-5-6.1L4.7 21H1.5l7.5-8.6L1.2 3h6.6l4.5 5.6L17.5 3Zm-1.1 16h1.8L7.7 4.9H5.8l10.6 14.1Z"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.7-3.9 1.1 0 2.2.2 2.2.2v2.4h-1.2c-1.2 0-1.6.8-1.6 1.6V12h2.7l-.4 2.9h-2.3v7A10 10 0 0 0 22 12Z"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9h4v12H3V9Zm7 0h3.8v1.7h.1c.5-1 1.8-2 3.7-2 3.9 0 4.6 2.6 4.6 5.9V21h-4v-5.6c0-1.3 0-3-1.9-3s-2.2 1.4-2.2 2.9V21h-4V9Z"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m8 8 4-4 4 4"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>'
  };

  function mountShare() {
    if (document.getElementById('mrs-share-host')) return;

    const host = document.createElement('section');
    host.id = 'mrs-share-host';
    host.setAttribute('aria-label', copy.shareHeading);
    shellHosts.push(host);
    applyShellTheme();
    const hostStyles = {
      all: 'initial', display: 'block', position: 'relative', width: '100%', maxWidth: '100%',
      clear: 'both', flex: '0 0 100%', margin: '0', padding: '0', border: '0', boxSizing: 'border-box'
    };
    for (const [key, value] of Object.entries(hostStyles)) host.style.setProperty(key, value, 'important');
    appendBeforeGlobalFooter(host);

    const root = host.attachShadow({ mode: 'open' });
    const native = prefersNativeShare();

    root.innerHTML = `
      <style>
        :host{all:initial}*{box-sizing:border-box}.wrap{background:#f7f3eb;color:#22241f;border-top:1px solid #d8d0c2;padding:30px 20px;font-family:Inter,Pretendard,'Noto Sans KR','Apple SD Gothic Neo',system-ui,-apple-system,sans-serif;line-height:1.55}.inner{width:min(820px,100%);margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap}.lede{min-width:0}.eyebrow{display:block;font-size:10px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#7d7d75}.prompt{margin:5px 0 0;font-size:14px;font-weight:700;letter-spacing:-.02em;color:#535850}.actions{position:relative;display:flex;align-items:center;gap:10px;flex-wrap:wrap}.btn{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 14px;border:1px solid #d8d0c2;border-radius:999px;background:#fbf8f1;color:#535850;font:inherit;font-size:12px;font-weight:800;letter-spacing:-.01em;cursor:pointer;text-decoration:none;white-space:nowrap}.btn:hover{background:#eee8dd;color:#22241f}.pop{position:absolute;right:0;bottom:calc(100% + 8px);z-index:5;min-width:186px;padding:6px;border:1px solid #d8d0c2;border-radius:12px;background:#fbf8f1;box-shadow:0 12px 34px rgba(20,24,21,.11);display:grid;gap:1px}.pop[hidden]{display:none}.pop a,.pop button{display:flex;align-items:center;gap:9px;width:100%;min-height:36px;padding:0 10px;border:0;border-radius:8px;background:none;color:#535850;font:inherit;font-size:12.5px;font-weight:700;text-align:left;text-decoration:none;cursor:pointer}.pop a:hover,.pop button:hover{background:#eee8dd;color:#22241f}.pop svg{flex:0 0 auto;opacity:.8}.sep{height:1px;margin:4px 2px;background:#d8d0c2}.hint{flex-basis:100%;margin:0;font-size:11px;color:#7d7d75}.status{width:min(820px,100%);margin:10px auto 0;min-height:17px;font-size:11px;color:#7d7d75}.status input{width:100%;margin-top:5px;padding:7px 9px;border:1px solid #d8d0c2;border-radius:8px;background:#fbf8f1;color:#22241f;font:inherit;font-size:11px}@media(max-width:600px){.wrap{padding:24px 14px}.inner{align-items:flex-start;flex-direction:column;gap:12px}.actions{width:100%}.btn{flex:1 1 auto;justify-content:center}.pop{right:auto;left:0;width:100%}.status input{font-size:16px}}
      </style>
      <style>
        :host{--sh-bg:#f7f3eb;--sh-panel:#fbf8f1;--sh-hover:#eee8dd;--sh-text:#22241f;--sh-text-2:#535850;--sh-muted:#7d7d75;--sh-line:#d8d0c2;--sh-focus:#344b40}:host([data-theme="dark"]){--sh-bg:#1c1f1c;--sh-panel:#222622;--sh-hover:#2b302b;--sh-text:#edf0ec;--sh-text-2:#b9c0ba;--sh-muted:#8f968f;--sh-line:#3b423c;--sh-focus:#a8c1b1}.wrap{background:var(--sh-bg);color:var(--sh-text);border-top-color:var(--sh-line)}.eyebrow,.hint,.status{color:var(--sh-muted)}.prompt{color:var(--sh-text-2)}.btn{background:var(--sh-panel);color:var(--sh-text-2);border-color:var(--sh-line)}.btn:hover{background:var(--sh-hover);color:var(--sh-text)}.pop{background:var(--sh-panel);border-color:var(--sh-line)}:host([data-theme="dark"]) .pop{box-shadow:0 12px 34px rgba(0,0,0,.4)}.pop a,.pop button{color:var(--sh-text-2)}.pop a:hover,.pop button:hover{background:var(--sh-hover);color:var(--sh-text)}.sep{background:var(--sh-line)}.status input{background:var(--sh-panel);color:var(--sh-text);border-color:var(--sh-line)}.btn:focus-visible,.pop a:focus-visible,.pop button:focus-visible{outline:2px solid var(--sh-focus);outline-offset:2px}
      </style>
      <div class="wrap">
        <div class="inner">
          <div class="lede">
            <span class="eyebrow">${copy.shareHeading}</span>
            <p class="prompt">${copy.sharePrompt}</p>
          </div>
          <div class="actions">
            ${native ? `
              <button class="btn" type="button" id="share-native">${SHARE_ICONS.share}<span>${copy.shareAction}</span></button>
              <button class="btn" type="button" id="share-copy-solo">${SHARE_ICONS.copy}<span>${copy.shareCopy}</span></button>
              <p class="hint">${copy.shareAppsHint}</p>
            ` : `
              <button class="btn" type="button" id="share-trigger" aria-expanded="false" aria-controls="share-popover">${SHARE_ICONS.share}<span>${copy.shareAction}</span></button>
              <div class="pop" id="share-popover" role="group" aria-label="${copy.shareHeading}" hidden>
                <button type="button" data-share-copy>${SHARE_ICONS.copy}<span>${copy.shareCopy}</span></button>
                <div class="sep" aria-hidden="true"></div>
                <a data-share-net="x" href="#" target="_blank" rel="noopener noreferrer">${SHARE_ICONS.x}<span>X</span></a>
                <a data-share-net="facebook" href="#" target="_blank" rel="noopener noreferrer">${SHARE_ICONS.facebook}<span>Facebook</span></a>
                <a data-share-net="linkedin" href="#" target="_blank" rel="noopener noreferrer">${SHARE_ICONS.linkedin}<span>LinkedIn</span></a>
              </div>
            `}
          </div>
        </div>
        <p class="status" role="status" aria-live="polite"></p>
      </div>`;

    const statusEl = root.querySelector('.status');
    let statusTimer = 0;
    function setStatus(message) {
      clearTimeout(statusTimer);
      statusEl.textContent = message;
      if (message) statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 2400);
    }
    function showUrlForManualCopy(url) {
      clearTimeout(statusTimer);
      statusEl.textContent = copy.shareCopyManual;
      const field = document.createElement('input');
      field.type = 'text';
      field.readOnly = true;
      field.value = url;
      field.setAttribute('aria-label', copy.shareCopyManual);
      statusEl.appendChild(field);
      field.select();
    }

    async function runCopy() {
      const url = canonicalShareUrl();
      if (await copyText(url)) setStatus(copy.shareCopied);
      else showUrlForManualCopy(url);
    }

    root.getElementById('share-native')?.addEventListener('click', async () => {
      const url = canonicalShareUrl();
      const title = shareTitle();
      const text = shareText();
      const payload = { title, url };
      // Only add text when it says something the title does not, so targets that
      // concatenate the fields do not repeat themselves.
      if (text && text !== title) payload.text = text;
      try {
        await navigator.share(payload);
      } catch (error) {
        // Cancelling a share is not a failure.
        if (error?.name !== 'AbortError') setStatus(copy.shareFailed);
      }
    });
    root.getElementById('share-copy-solo')?.addEventListener('click', runCopy);

    const trigger = root.getElementById('share-trigger');
    const popover = root.getElementById('share-popover');
    if (trigger && popover) {
      const items = () => Array.from(popover.querySelectorAll('a,button'));

      function openPopover() {
        const url = canonicalShareUrl();
        const links = shareLinks(url, shareTitle());
        popover.querySelectorAll('[data-share-net]').forEach(link => {
          link.href = links[link.dataset.shareNet] || url;
        });
        popover.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        items()[0]?.focus();
      }

      function closePopover({ returnFocus = true } = {}) {
        if (popover.hidden) return;
        const hadFocus = root.activeElement && popover.contains(root.activeElement);
        popover.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        if (returnFocus || hadFocus) trigger.focus();
      }

      trigger.addEventListener('click', () => {
        if (popover.hidden) openPopover();
        else closePopover();
      });

      popover.querySelector('[data-share-copy]')?.addEventListener('click', async () => {
        closePopover();
        await runCopy();
      });
      popover.querySelectorAll('[data-share-net]').forEach(link => {
        link.addEventListener('click', () => { closePopover({ returnFocus: false }); });
      });

      root.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || popover.hidden) return;
        event.stopPropagation();
        closePopover();
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closePopover({ returnFocus: false });
      });
      document.addEventListener('click', event => {
        if (popover.hidden) return;
        const path = event.composedPath ? event.composedPath() : [];
        if (path.includes(popover) || path.includes(trigger)) return;
        closePopover({ returnFocus: false });
      });
    }
  }

  function mount() {
    mountReportNav();
    mountBottomBar();
    mountDiscovery();
    mountShare();
    mountComments();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
