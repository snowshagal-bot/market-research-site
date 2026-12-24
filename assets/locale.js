(function(root){
  const validLanguages = ['ko', 'en'];

  const copy = {
    ko: {
      categories: {
        daily: { label: '데일리', english: 'DAILY', description: '오늘 시장의 흐름과 수급을 기록합니다.' },
        weekly: { label: '위클리', english: 'WEEKLY', description: '한 주의 시장을 복기하고 다음 변수를 살핍니다.' },
        research: { label: '리서치', english: 'RESEARCH', description: '산업·기업·정책의 구조적 변화를 깊이 읽습니다.' },
        basics: { label: '시장 입문', english: 'MARKET BASICS', description: '경제와 투자의 기본 개념을 차분히 설명합니다.' },
        note: { label: '투자 인사이트', english: 'INVESTMENT INSIGHTS', description: '데일리·위클리·리서치에 담기 애매하지만 놓치기 아까운 시장 변수와 투자 아이디어를 기록합니다.' }
      },
      themeDark: '어두운 화면으로',
      themeLight: '밝은 화면으로',
      menuOpen: '메뉴 열기',
      menuClose: '메뉴 닫기',
      representative: '대표 리포트',
      coverAlt: '커버 이미지',
      registrationOrder: '홈페이지 등록일 최신순',
      reportOrder: '리포트 기준일 최신순',
      basicsEmpty: '시장 입문 글이 아직 없습니다.',
      empty: '조건에 맞는 글이 없습니다.',
      read: '읽기',
      archiveMore: '더 보기'
    },
    en: {
      categories: {
        daily: { label: 'Daily', english: 'DAILY', description: 'Daily market direction, flows, and key signals.' },
        weekly: { label: 'Weekly', english: 'WEEKLY', description: 'A weekly review of market moves and the variables ahead.' },
        research: { label: 'Research', english: 'RESEARCH', description: 'Deeper analysis of structural shifts in industries, companies, and policy.' },
        basics: { label: 'Market Basics', english: 'MARKET BASICS', description: 'Clear explanations of economic and investing fundamentals.' },
        note: { label: 'Investment Insights', english: 'INVESTMENT INSIGHTS', description: 'Timely observations, market variables, and investment ideas.' }
      },
      themeDark: 'Dark mode',
      themeLight: 'Light mode',
      menuOpen: 'Open menu',
      menuClose: 'Close menu',
      representative: 'featured report',
      coverAlt: 'cover image',
      registrationOrder: 'Newest homepage registration first',
      reportOrder: 'Newest report date first',
      basicsEmpty: 'No Market Basics posts yet.',
      empty: 'No English reports match these filters yet.',
      read: 'Read',
      archiveMore: 'Show more'
    }
  };

  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MARKET_AVAILABILITY_COPY = {
    ko: {
      lastVerified: '마지막 검증 완료',
      date: (month, day) => `${month}월 ${day}일`,
      unavailable: date => `${date} Market Close 데이터셋은 검증 미완료로 제공하지 않습니다.`
    },
    en: {
      lastVerified: 'LAST VERIFIED CLOSE',
      date: (month, day) => `${SHORT_MONTHS[month - 1]} ${day}`,
      unavailable: date => `The ${date} Market Close dataset is unavailable pending validation.`
    }
  };

  // Keyed by the session the site expects. An entry may pin the exact
  // last-verified session it applies to (`latest`) and, when the outage is a
  // settled fact rather than pending validation, replace the generic
  // "unavailable pending validation" sentence with its own card
  // (`replacesNotice`). Once the next session is published the expectation
  // moves on and the card disappears on its own.
  const MARKET_TRANSPARENCY_NOTICES = {
    '2026-09-22': {
      latest: '2026-09-21',
      replacesNotice: true,
      ko: {
        title: '9월 22일 Market Close 안내',
        body: [
          '정규장 데이터 수집 구간 중 시스템 중단으로 9월 22일 Market Close는 발행하지 않았습니다.',
          '확인되지 않은 값을 소급해 채우지 않으며, 마지막 검증 완료 데이터인 9월 21일 종가를 표시합니다.'
        ]
      },
      en: {
        title: 'Market Close Notice — Sep 22',
        body: [
          'The Sep 22 Market Close was not published because the regular-session collection window was interrupted.',
          'Unverified values are not reconstructed retrospectively; Sep 21 remains the last verified close.'
        ]
      }
    },
    '2026-09-18': {
      ko: {
        title: '9월 18일 Market Close 안내',
        body: [
          '데이터 제공원 변경으로 인해 9월 18일 정규장 마감 데이터의 검증을 완료하지 못했습니다.',
          '검증되지 않은 값을 임의로 보완하지 않기 위해 해당 일자의 Market Close는 제공하지 않습니다.',
          '새로운 검증 절차를 적용 중이며 다음 거래일부터 정상 제공을 목표로 하고 있습니다.'
        ]
      },
      en: {
        title: 'Market Close Notice — Sep 18',
        body: [
          'Due to a change in one of our market data sources, we could not complete verification of the Sep 18 regular-session close.',
          'We do not publish unverified or reconstructed figures, so Market Close data for this date will remain unavailable.',
          'A revised verification process is being deployed for the next trading session.'
        ]
      }
    }
  };

  // A published session whose stored values keep a known limitation. The note is
  // shown only while that exact date is on screen; the payload itself is never
  // rewritten, and no other date carries it.
  const MARKET_INTEGRITY_NOTICES = {
    '2026-09-14': {
      ko: {
        title: '데이터 안내',
        body: [
          '2026년 9월 14일 Market Close는 당시 수집 방식의 한계로 일부 항목에 정규장 이후 거래가 포함되어 있습니다.',
          '정규장 기준 원천 스냅샷이 보존되지 않아 해당 값은 소급 수정하지 않았습니다.'
        ]
      },
      en: {
        title: 'Data Note',
        body: [
          'Some fields in the Sep 14, 2026 Market Close include post-close trading because of the collection method used at the time.',
          'The original regular-session snapshots were not retained, so these historical values have not been retrospectively altered.'
        ]
      }
    }
  };

  /**
   * Today's KRX session as /api/market/latest sends it (x-krx-session:
   * percent-encoded JSON from functions/_trading-calendar.js krxSessionStatus).
   * The holiday list and names live only there. Returns null for a missing or
   * malformed header, so the page keeps its ordinary display.
   */
  const KRX_SESSION_STATES = ['trading', 'holiday', 'weekend'];
  function parseKrxSessionHeader(value) {
    if (!value) return null;
    let data;
    try { data = JSON.parse(decodeURIComponent(String(value))); } catch (_) { return null; }
    return normalizeKrxSession(data);
  }

  /** The same shape check for a session that arrives already parsed (the homepage bootstrap). */
  function normalizeKrxSession(data) {
    if (!data || typeof data !== 'object') return null;
    if (!ISO_DATE.test(String(data.calendarDate || '')) || !KRX_SESSION_STATES.includes(data.state)) return null;
    const name = data.holidayName;
    const holidayName = name && typeof name.ko === 'string' && typeof name.en === 'string' && name.ko && name.en
      ? { ko: name.ko, en: name.en }
      : null;
    return {
      calendarDate: data.calendarDate,
      state: data.state,
      holidayName: data.state === 'holiday' ? holidayName : null,
      lastTradingDate: ISO_DATE.test(String(data.lastTradingDate || '')) ? data.lastTradingDate : null
    };
  }

  const KRX_SESSION_COPY = {
    ko: {
      closed: 'KRX 휴장',
      weekend: '주말',
      lastClose: '최근 종가',
      today: '오늘은 KRX 휴장일입니다.',
      basis: date => `국내 지수와 수급은 ${date} 마지막 거래일 기준입니다.`
    },
    en: {
      closed: 'KRX CLOSED',
      weekend: 'WEEKEND',
      lastClose: 'LAST CLOSE',
      today: 'The KRX is closed today.',
      basis: date => `Korean indices and investor flows reflect the ${date} last trading session.`
    }
  };

  /**
   * How a closed KRX day reads, or null on a trading day (or with no session
   * information), where the page keeps its TODAY display. It never judges
   * freshness: `latestDate` is the published close on screen, and the
   * "reflects the last trading session" sentence is added only when that close
   * is the last trading session — otherwise the stale notice explains the date.
   */
  function krxSessionDisplay(session, language, { latestDate } = {}) {
    if (!session || session.state === 'trading') return null;
    const lang = language === 'en' ? 'en' : 'ko';
    const text = KRX_SESSION_COPY[lang];
    const reason = session.state === 'holiday' && session.holidayName
      ? (lang === 'en' ? session.holidayName.en.toUpperCase() : session.holidayName.ko)
      : (session.state === 'weekend' ? text.weekend : '');
    const label = reason ? `${text.closed} · ${reason}` : text.closed;
    const last = session.lastTradingDate;
    const basis = last && latestDate === last
      ? text.basis(MARKET_AVAILABILITY_COPY[lang].date(Number(last.slice(5, 7)), Number(last.slice(8, 10))))
      : '';
    return {
      closed: true,
      state: session.state,
      label,
      lastCloseLabel: text.lastClose,
      sentences: [text.today, basis].filter(Boolean)
    };
  }

  /** The note for exactly this market date, or null for every other date. */
  function marketIntegrityNotice(marketDate, language) {
    const date = String(marketDate || '');
    if (!ISO_DATE.test(date)) return null;
    return MARKET_INTEGRITY_NOTICES[date]?.[language === 'en' ? 'en' : 'ko'] || null;
  }

  /**
   * Whether the published Market Close is behind the session the site should
   * already carry. `expectedDate` comes from /api/market/latest's
   * x-market-expected-date header, which the server derives from
   * functions/_trading-calendar.js (trading days and the publish cutoff). The
   * browser keeps no calendar of its own: without a valid expectation, or when
   * the latest date is not older than it, the page stays on TODAY.
   */
  function marketCloseAvailability(latestDate, expectedDate, language) {
    const latest = String(latestDate || '');
    const expected = String(expectedDate || '');
    if (!ISO_DATE.test(latest) || !ISO_DATE.test(expected) || latest >= expected) return { stale: false };
    const lang = language === 'en' ? 'en' : 'ko';
    const text = MARKET_AVAILABILITY_COPY[lang];
    const label = value => {
      const [, month, day] = value.split('-').map(Number);
      return text.date(month, day);
    };
    // The English badge follows the TODAY strip's own label (SEP 09); the
    // sentence keeps the plain form (Sep 9).
    const lastVerifiedDate = language === 'en'
      ? latest.slice(5).replace(/^(\d{2})-(\d{2})$/, (_, month, day) => `${SHORT_MONTHS[Number(month) - 1].toUpperCase()} ${day}`)
      : label(latest);
    const entry = MARKET_TRANSPARENCY_NOTICES[expected];
    const applies = !!entry && (!entry.latest || entry.latest === latest);
    const transparencyNotice = applies ? entry[lang] || null : null;
    return {
      stale: true,
      latestDate: latest,
      expectedDate: expected,
      tag: text.lastVerified,
      dateLabel: lastVerifiedDate,
      badge: `${text.lastVerified} · ${lastVerifiedDate}`,
      notice: transparencyNotice && entry.replacesNotice ? '' : text.unavailable(label(expected)),
      transparencyNotice
    };
  }

  // The one short line a card or preview may show about a post: the editor's
  // summary, else the report's own description, else nothing. The subtitle
  // and the Daily takeaway have roles of their own and never stand in for it.
  // Stored descriptions carry no category sentence since the historical
  // backfill (scripts/backfill-report-metadata.mjs), so none is filtered here.
  function editorialBlurb(post) {
    const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
    return text(post?.summary) || text(post?.description);
  }

  function postLanguage(post) {
    return post?.lang === 'en' ? 'en' : 'ko';
  }

  function siteLanguage(doc) {
    const declared = doc?.documentElement?.dataset?.siteLang || doc?.documentElement?.lang;
    return declared === 'en' ? 'en' : 'ko';
  }

  function groupKey(post) {
    return String(post?.translationGroup || post?.id || '');
  }

  function normalizeReportPath(value) {
    let path = String(value || '').split(/[?#]/, 1)[0];
    try { path = decodeURIComponent(path); } catch (_) {}
    return path.replace(/^\/+/, '').replace(/\\/g, '/').normalize('NFC').replace(/\.html?$/i, '');
  }

  function localePosts(posts, language) {
    const locale = validLanguages.includes(language) ? language : 'ko';
    return (Array.isArray(posts) ? posts : []).filter(post => postLanguage(post) === locale);
  }

  function sortPosts(posts) {
    return (Array.isArray(posts) ? posts : []).slice().sort((left, right) => {
      const leftDate = String(left?.reportDate || left?.date || '');
      const rightDate = String(right?.reportDate || right?.date || '');
      if (leftDate !== rightDate) return rightDate.localeCompare(leftDate);
      return String(right?.registeredAt || '').localeCompare(String(left?.registeredAt || ''));
    });
  }

  function sortPostsByRegistration(posts) {
    return (Array.isArray(posts) ? posts : []).slice().sort((left, right) => {
      const leftRegistration = String(left?.registeredAt || left?.registeredDate || '');
      const rightRegistration = String(right?.registeredAt || right?.registeredDate || '');
      if (leftRegistration !== rightRegistration) return rightRegistration.localeCompare(leftRegistration);
      const leftDate = String(left?.reportDate || left?.date || '');
      const rightDate = String(right?.reportDate || right?.date || '');
      return rightDate.localeCompare(leftDate);
    });
  }

  function latestByCore(posts, language, coreTypes = ['daily', 'weekly', 'research', 'basics']) {
    const localized = sortPosts(localePosts(posts, language));
    return coreTypes.map(type => localized.find(post => post.type === type)).filter(Boolean);
  }

  function categoryCounts(posts, language, types = ['daily', 'weekly', 'research', 'basics', 'note']) {
    const counts = Object.fromEntries(types.map(type => [type, 0]));
    localePosts(posts, language).forEach(post => {
      if (Object.hasOwn(counts, post.type)) counts[post.type] += 1;
    });
    return counts;
  }

  function searchPosts(posts, language, query = '', type = 'all') {
    const needle = String(query || '').trim().toLowerCase();
    return localePosts(posts, language).filter(post => {
      if (type !== 'all' && post.type !== type) return false;
      if (!needle) return true;
      return `${post.title || ''} ${post.subtitle || ''} ${post.typeLabel || ''} ${post.description || ''}`.toLowerCase().includes(needle);
    });
  }

  function findCurrentPost(posts, pathname) {
    const path = normalizeReportPath(pathname);
    return (Array.isArray(posts) ? posts : []).find(post => normalizeReportPath(post?.href) === path) || null;
  }

  function findCounterpart(posts, currentPostOrPath, targetLanguage) {
    if (!validLanguages.includes(targetLanguage)) return null;
    const current = typeof currentPostOrPath === 'string'
      ? findCurrentPost(posts, currentPostOrPath)
      : currentPostOrPath;
    if (!current) return null;
    const key = groupKey(current);
    if (!key) return null;
    return (Array.isArray(posts) ? posts : []).find(post => postLanguage(post) === targetLanguage && groupKey(post) === key) || null;
  }

  function homepagePath(language, category = '') {
    const base = language === 'en' ? '/en/' : '/';
    return category ? `${base}?category=${encodeURIComponent(category)}` : base;
  }

  // Keep this list aligned with the public routes in _market-indicators.js.
  const MARKET_LANGUAGE_ROUTES = new Set([
    'archive', 'sectors', 'investor-flows',
    'kospi', 'kosdaq', 'nasdaq', 'dow', 'sp500', 'nikkei225', 'shanghai', 'taiex', 'sox', 'vix', 'vkospi',
    'us10y', 'ktb3y', 'ktb10y', 'corpaa3y', 'cd91', 'deposits', 'margin-loans', 'forced-selling',
    'usdkrw', 'jpykrw', 'cnykrw', 'eurkrw', 'dxy', 'usdjpy', 'wti', 'brent', 'natgas', 'gold', 'silver', 'copper', 'bitcoin'
  ]);

  function pageLanguagePath(pathname, targetLanguage, search = '') {
    const category = new URLSearchParams(String(search || '').replace(/^\?/, '')).get('category') || '';
    const path = String(pathname || '/').replace(/\/index\.html$/i, '/');
    if (/^\/en\/about\/?$/i.test(path) || /^\/about\/?$/i.test(path)) {
      return targetLanguage === 'en' ? '/en/about/' : '/about/';
    }
    if (/^\/(?:en\/)?calendar\/(?:index\.html)?$/i.test(path) || /^\/(?:en\/)?calendar$/i.test(path)) {
      const input = new URLSearchParams(String(search || '').replace(/^\?/, ''));
      const params = new URLSearchParams();
      const year = Number(input.get('year'));
      const month = Number(input.get('month'));
      const market = String(input.get('market') || '').toUpperCase();
      if (Number.isInteger(year) && year >= 2020 && year <= 2030) params.set('year', String(year));
      if (Number.isInteger(month) && month >= 1 && month <= 12) params.set('month', String(month));
      if (['KRX', 'NYSE'].includes(market)) params.set('market', market);
      const kind = input.get('kind');
      if (['economic', 'earnings', 'corporate', 'expiry', 'trading'].includes(kind)) params.set('kind', kind);
      const base = targetLanguage === 'en' ? '/en/calendar/' : '/calendar/';
      return params.size ? `${base}?${params}` : base;
    }
    if (/^\/(?:en\/)?basics\/glossary\/?$/i.test(path)) {
      return targetLanguage === 'en' ? '/en/basics/glossary/' : '/basics/glossary/';
    }
    if (/^\/(?:en\/)?disclosures\/?$/i.test(path)) {
      const input = new URLSearchParams(search);
      const params = new URLSearchParams();
      const date = input.get('date') || '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) params.set('date', date);
      if (['1', 'true'].includes(input.get('all'))) params.set('all', '1');
      const base = targetLanguage === 'en' ? '/en/disclosures/' : '/disclosures/';
      return params.size ? `${base}?${params}` : base;
    }
    const marketSlug = path.match(/^\/(?:en\/)?market\/([a-z0-9-]+)\/?$/i)?.[1].toLowerCase();
    if (marketSlug && (MARKET_LANGUAGE_ROUTES.has(marketSlug) || /^\d{4}-\d{2}-\d{2}$/.test(marketSlug))) {
      return `${targetLanguage === 'en' ? '/en' : ''}/market/${marketSlug}/`;
    }
    if (/^\/en\/market\/?$/i.test(path) || /^\/market\/?$/i.test(path)) {
      const searchParams = new URLSearchParams(String(search || '').replace(/^\?/, ''));
      const date = searchParams.get('date');
      const view = searchParams.get('view');
      const base = targetLanguage === 'en' ? '/en/market/' : '/market/';
      if (date) return `${base}?date=${encodeURIComponent(date)}`;
      if (view === '1w' || view === '1m') return `${base}?view=${encodeURIComponent(view)}`;
      return base;
    }
    const categoryMatch = path.match(/^\/(?:en\/)?(daily|weekly|research|analysis|basics|notes)\/?$/i);
    if (categoryMatch) {
      const slug = categoryMatch[1].toLowerCase();
      return targetLanguage === 'en' ? `/en/${slug}/` : `/${slug}/`;
    }
    return homepagePath(targetLanguage, category);
  }

  function preferredHomepageRedirect(currentLanguage, pathname, search, savedLanguage) {
    if (currentLanguage !== 'ko' || pathname !== '/' || savedLanguage !== 'en') return '';
    return pageLanguagePath(pathname, 'en', search);
  }

  // ---------------------------------------------------------------------------
  // User-facing timestamps (Market `generated_at` and similar collector stamps)
  //
  // Stored values keep whatever offset the collector PC wrote, e.g.
  // `2026-09-15T19:52:01.276638+07:00`. Every reader must see the same wall
  // clock regardless of their browser timezone, so the display is pinned to
  // Asia/Seoul and the raw ISO string never reaches the page. Invalid or
  // missing input yields null so callers can print `--` or hide the line.
  // ---------------------------------------------------------------------------
  const DISPLAY_TIMEZONE = 'Asia/Seoul';
  const EN_SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(Z|z|[+-]\d{2}:?\d{2})?$/;

  // Parses an ISO-8601 timestamp without touching the host timezone. Fractional
  // seconds of any length are accepted (Python writes six digits); a value with
  // no offset is read as UTC rather than as browser-local time.
  function parseTimestamp(value) {
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (!text) return null;
    const match = ISO_TIMESTAMP.exec(text);
    if (!match) {
      const fallback = new Date(text);
      return Number.isFinite(fallback.getTime()) && /(Z|[+-]\d{2}:?\d{2})$/i.test(text) ? fallback : null;
    }
    const [, year, month, day, hour, minute, second = '0', fraction = '', offset = 'Z'] = match;
    // Date.UTC would silently roll `2026-13-45T99:99` into a real date; reject it.
    const inRange = (text, min, max) => { const n = Number(text); return Number.isInteger(n) && n >= min && n <= max; };
    if (!inRange(month, 1, 12) || !inRange(day, 1, 31) || !inRange(hour, 0, 23) || !inRange(minute, 0, 59) || !inRange(second, 0, 60)) return null;
    const millis = Number((fraction + '000').slice(0, 3));
    let utc = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second), millis);
    if (offset.toUpperCase() !== 'Z') {
      const sign = offset[0] === '-' ? -1 : 1;
      const digits = offset.slice(1).replace(':', '');
      utc -= sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4))) * 60000;
    }
    const date = new Date(utc);
    if (!Number.isFinite(date.getTime())) return null;
    // Reject impossible calendar days such as Feb 30 instead of rolling over.
    const probe = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    return probe.getUTCMonth() === Number(month) - 1 && probe.getUTCDate() === Number(day) ? date : null;
  }

  function seoulParts(date) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: DISPLAY_TIMEZONE,
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(date);
    const pick = type => Number(parts.find(part => part.type === type)?.value);
    return { year: pick('year'), month: pick('month'), day: pick('day'), hour: pick('hour') % 24, minute: pick('minute') };
  }

  // `9월 15일 21:52 KST` / `Sep 15, 21:52 KST`; the year is added only when it
  // differs from the current year in Seoul (`2025년 12월 30일 16:06 KST` /
  // `Dec 30, 2025, 16:06 KST`). `options.now` exists so tests stay deterministic.
  function formatKstTimestamp(value, language = 'ko', options = {}) {
    const date = parseTimestamp(value);
    if (!date) return null;
    const stamp = seoulParts(date);
    const reference = parseTimestamp(options.now) || new Date();
    const showYear = options.alwaysYear === true || stamp.year !== seoulParts(reference).year;
    const hhmm = `${String(stamp.hour).padStart(2, '0')}:${String(stamp.minute).padStart(2, '0')}`;
    if ((language || 'ko') === 'en') {
      const monthDay = `${EN_SHORT_MONTHS[stamp.month - 1]} ${stamp.day}`;
      return showYear ? `${monthDay}, ${stamp.year}, ${hhmm} KST` : `${monthDay}, ${hhmm} KST`;
    }
    const monthDay = `${stamp.month}월 ${stamp.day}일`;
    return showYear ? `${stamp.year}년 ${monthDay} ${hhmm} KST` : `${monthDay} ${hhmm} KST`;
  }

  // When a Market Close figure that was still trading at capture
  // (data_state "intraday": US indices futures, FX, commodities, crypto) was
  // read: the record's own capture time, retrieved_at, in KST. "16:10 KST", or
  // with the date when it is not the figure's own date ("11/21 01:10 KST").
  // '' when the record carries no capture time: a time is never guessed.
  function intradayCaptureTime(item) {
    const date = parseTimestamp(item?.retrieved_at);
    if (!date) return '';
    const stamp = seoulParts(date);
    const two = number => String(number).padStart(2, '0');
    const clock = `${two(stamp.hour)}:${two(stamp.minute)} KST`;
    const day = `${stamp.year}-${two(stamp.month)}-${two(stamp.day)}`;
    return day === String(item?.source_date || '') ? clock : `${stamp.month}/${stamp.day} ${clock}`;
  }

  // The label that goes with a collector stamp. It says when the dataset was
  // refreshed, never what the prices are "as of": that basis stays with the
  // separate `15:30 KST` close notice.
  const dataUpdatedLabel = { ko: '데이터 갱신', en: 'Data updated' };
  function formatDataUpdated(value, language = 'ko', options = {}) {
    const stamp = formatKstTimestamp(value, language, options);
    if (!stamp) return null;
    return `${dataUpdatedLabel[language === 'en' ? 'en' : 'ko']} · ${stamp}`;
  }

  /* Global Latest overlay ---------------------------------------------------
     Market Close (market_close_snapshots) is the base of every market view.
     On TODAY views only — the homepage strip and /market/ TODAY, KO and EN —
     a global instrument's displayed figures may come from Global Latest
     (/api/market/global/latest) instead, as a view projection: the published
     payload is never changed. HISTORY, 1W and 1M never call this.

     An observation replaces the snapshot's figures only when, at `now`:
     - it is well formed (finite positive value and previous close, a change
       and change_pct that agree with them, strict ISO timestamps, a real
       source_date next to as_of);
     - as_of is not in the future;
     - it is fresh by as_of, never retrieved_at: intraday within the
       instrument's window; final_close only for instruments the collector
       finalises (US indices, SOX, VIX, US10Y) and for at most four days;
     - it is newer than the snapshot's own figure (as_of after the snapshot
       item's retrieved_at), so an old close never covers a newer snapshot.
     Anything else keeps the snapshot figure; one bad item affects only itself.
  -------------------------------------------------------------------------- */
  const GLOBAL_LATEST_POLICY = Object.freeze({
    NASDAQ: { group: 'indices', intradayMinutes: 60, finalClose: true },
    DOW: { group: 'indices', intradayMinutes: 60, finalClose: true },
    SP500: { group: 'indices', intradayMinutes: 60, finalClose: true },
    SOX: { group: 'rates_fx_volatility', intradayMinutes: 60, finalClose: true },
    VIX: { group: 'rates_fx_volatility', intradayMinutes: 60, finalClose: true },
    US10Y: { group: 'rates_fx_volatility', intradayMinutes: 60, finalClose: true },
    USDKRW: { group: 'rates_fx_volatility', intradayMinutes: 90, finalClose: false },
    JPYKRW: { group: 'rates_fx_volatility', intradayMinutes: 90, finalClose: false },
    DXY: { group: 'rates_fx_volatility', intradayMinutes: 90, finalClose: false },
    WTI: { group: 'commodities_crypto', intradayMinutes: 90, finalClose: false },
    GOLD: { group: 'commodities_crypto', intradayMinutes: 90, finalClose: false },
    BITCOIN: { group: 'commodities_crypto', intradayMinutes: 60, finalClose: false }
  });
  const GLOBAL_LATEST_FUTURE_SKEW_MS = 5 * 60 * 1000;
  const GLOBAL_LATEST_FINAL_CLOSE_MAX_MS = 4 * 24 * 60 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const STRICT_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

  // The KRW pairs Global Latest carries (Yahoo quotes) whose record is a bank's posted rate.
  const KRW_PAIR_LATEST = new Set(['USDKRW', 'JPYKRW']);
  // Every KRW pair a record carries (Hana Bank's posted rate, last round before 15:30 KST).
  const KRW_PAIR_CODES = new Set(['USDKRW', 'JPYKRW', 'CNYKRW', 'EURKRW']);

  function isGlobalLatestCode(code) {
    return typeof code === 'string' && Object.prototype.hasOwnProperty.call(GLOBAL_LATEST_POLICY, code);
  }

  function strictInstant(value) {
    if (typeof value !== 'string' || !STRICT_DATE_TIME.test(value)) return null;
    const date = parseTimestamp(value);
    return date ? date.getTime() : null;
  }

  function calendarDay(value) {
    if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date.getTime() : null;
  }

  function instantOf(value) {
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const date = parseTimestamp(value);
    return date ? date.getTime() : null;
  }

  const finitePositive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
  const finiteValue = value => typeof value === 'number' && Number.isFinite(value);

  /** The snapshot's figure for a global instrument, or null. */
  function snapshotGlobalQuote(payload, code) {
    const policy = isGlobalLatestCode(code) ? GLOBAL_LATEST_POLICY[code] : null;
    const quote = policy ? payload?.[policy.group]?.[code] : null;
    return quote && typeof quote === 'object' ? quote : null;
  }

  /** { usable, reason } for one Global Latest item against the snapshot figure at `now`. */
  function globalLatestItemStatus(item, now, snapshotQuote = null) {
    const nowMs = instantOf(now);
    if (nowMs === null) return { usable: false, reason: 'no_clock' };
    if (!item || typeof item !== 'object' || !isGlobalLatestCode(item.code)) return { usable: false, reason: 'unknown_code' };
    const policy = GLOBAL_LATEST_POLICY[item.code];
    const { value, previous_close: previousClose, change, change_pct: changePct } = item;
    if (!finitePositive(value) || !finitePositive(previousClose) || !finiteValue(change) || !finiteValue(changePct)) {
      return { usable: false, reason: 'malformed' };
    }
    // The receiver's own tolerances: the change must be arithmetic on value and previous_close.
    if (Math.abs(change - (value - previousClose)) > 0.006 + Math.abs(value) * 1e-4) return { usable: false, reason: 'malformed' };
    const expectedPct = (value / previousClose - 1) * 100;
    if (Math.abs(changePct - expectedPct) > 0.01 + Math.abs(expectedPct) * 0.005) return { usable: false, reason: 'malformed' };
    if (item.data_state !== 'intraday' && item.data_state !== 'final_close') return { usable: false, reason: 'malformed' };
    const asOf = strictInstant(item.as_of);
    const retrievedAt = strictInstant(item.retrieved_at);
    const sourceDay = calendarDay(item.source_date);
    if (asOf === null || retrievedAt === null || sourceDay === null || asOf > retrievedAt) return { usable: false, reason: 'malformed' };
    // A session date is the exchange's local date, at most a day from as_of in UTC.
    const asOfDay = Math.floor(asOf / DAY_MS) * DAY_MS;
    if (Math.abs(asOfDay - sourceDay) > DAY_MS) return { usable: false, reason: 'malformed' };
    if (asOf > nowMs + GLOBAL_LATEST_FUTURE_SKEW_MS || sourceDay > nowMs + DAY_MS) return { usable: false, reason: 'future' };
    const age = nowMs - asOf;
    if (item.data_state === 'final_close') {
      if (!policy.finalClose) return { usable: false, reason: 'unexpected_final_close' };
      if (age > GLOBAL_LATEST_FINAL_CLOSE_MAX_MS) return { usable: false, reason: 'stale' };
    } else if (age > policy.intradayMinutes * 60 * 1000) {
      return { usable: false, reason: 'stale' };
    }
    // A KRW pair's record is Hana Bank's posted rate for that KST date, the figure
    // every market page shows. Once that day's record exists, a Yahoo quote from
    // the same KST date (or earlier) never covers it, so the home strip and TODAY
    // show what the session page shows; before it, the live quote stands in and
    // says it is live (2026-11-26).
    if (snapshotQuote && KRW_PAIR_LATEST.has(item.code) && ISO_DATE.test(String(snapshotQuote.source_date || ''))) {
      const kstDay = new Date(asOf + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
      if (kstDay <= snapshotQuote.source_date) return { usable: false, reason: 'record_covers_session' };
    }
    if (snapshotQuote) {
      const snapshotRetrieved = instantOf(snapshotQuote.retrieved_at);
      if (snapshotRetrieved !== null) {
        if (asOf <= snapshotRetrieved) return { usable: false, reason: 'older_than_snapshot' };
      } else if (ISO_DATE.test(String(snapshotQuote.source_date || '')) && item.source_date < snapshotQuote.source_date) {
        return { usable: false, reason: 'older_than_snapshot' };
      }
    }
    return { usable: true, reason: 'fresh' };
  }

  /**
   * The Global Latest items that may be shown over this Market Close payload
   * at `now`: { items: { CODE: item }, reasons: { CODE: reason } }. KOSPI and
   * KOSDAQ are not Global Latest instruments and can never appear. A code sent
   * twice is dropped altogether.
   */
  function globalLatestOverlay(items, payload, now) {
    const accepted = {};
    const reasons = {};
    if (!Array.isArray(items)) return { items: accepted, reasons };
    const seen = new Set();
    for (const item of items) {
      const code = item && typeof item === 'object' ? item.code : null;
      if (!isGlobalLatestCode(code)) continue;
      if (seen.has(code)) {
        delete accepted[code];
        reasons[code] = 'duplicate';
        continue;
      }
      seen.add(code);
      const status = globalLatestItemStatus(item, now, snapshotGlobalQuote(payload, code));
      reasons[code] = status.reason;
      if (status.usable) accepted[code] = item;
    }
    return { items: accepted, reasons };
  }

  /**
   * The instant to judge a fetched response at: the later of this browser's
   * clock and the server's `x-global-latest-served-at`, so a clock running
   * behind can never make an old observation look fresh.
   */
  function globalLatestNow(servedAt, clock) {
    const candidates = [instantOf(servedAt), instantOf(clock)].filter(value => value !== null);
    return candidates.length ? Math.max(...candidates) : null;
  }

  /**
   * 기초 데이터 가이드 3편 「원·달러 환율 종가는 몇 시 숫자인가」: where the
   * market pages send a reader who asks what time the USD/KRW figure is from
   * (/market/usdkrw/, the FX notes of TODAY and every session page). The English
   * pages link the English edition.
   */
  const USDKRW_GUIDE = Object.freeze({
    ko: Object.freeze({ href: '/reports/basics-data-guide-03-usdkrw-closing-rate', text: '이 숫자는 몇 시 값인가 → 환율 숫자 읽는 법' }),
    en: Object.freeze({ href: '/reports/en/basics-data-guide-03-usdkrw-closing-rate_EN', text: 'What time is this number? → How to read the USD/KRW rate' })
  });

  function usdkrwGuide(language) {
    return USDKRW_GUIDE[language === 'en' ? 'en' : 'ko'];
  }

  const GLOBAL_BASIS_COPY = {
    ko: { intraday: '장중', final_close: '종가', krx: '종가', snapshot: '마감 시점', live: '실시간(야후)', bank: '하나은행 고시', seoul: '15:30 기준가', provisional: '잠정' },
    en: { intraday: 'INTRADAY', final_close: 'CLOSE', krx: 'CLOSE', snapshot: 'KRX CLOSE', live: 'LIVE (YAHOO)', bank: 'HANA BANK RATE', seoul: '3:30 PM RATE', provisional: 'PROVISIONAL' }
  };

  function basisDate(value, language) {
    if (!ISO_DATE.test(String(value || ''))) return '';
    const [, month, day] = String(value).split('-').map(Number);
    return language === 'en' ? `${SHORT_MONTHS[month - 1].toUpperCase()} ${String(day).padStart(2, '0')}` : `${month}/${day}`;
  }

  /**
   * The small per-card basis line of the homepage strip: "9/25 · 장중",
   * "SEP 25 · CLOSE". `kind` is 'latest' (a Global Latest item), 'krx'
   * (KOSPI/KOSDAQ close) or 'snapshot' (a global figure kept from the
   * Market Close payload: its own session date, "종가" when that figure was a
   * completed close, otherwise "마감 시점" — the value as captured with the
   * KRX close). A KRW pair reads "하나은행 고시" from the record and "실시간(야후)"
   * from Global Latest, whose change is against Yahoo's own previous close.
   * `code` names the instrument when `source` (a record figure) does not.
   */
  function todayStripBasis(kind, source, language, code = source?.code) {
    const lang = language === 'en' ? 'en' : 'ko';
    const text = GLOBAL_BASIS_COPY[lang];
    const date = basisDate(source?.source_date, lang);
    if (!date) return '';
    let state;
    if (kind === 'latest') state = KRW_PAIR_CODES.has(code) && source.data_state === 'intraday' ? text.live : text[source.data_state] || '';
    else if (kind === 'krx') state = text.krx;
    else if (code === 'USDKRW' && source.basis === 'seoul_1530') state = text.seoul;
    else if (code === 'USDKRW' && source.basis === 'bank_provisional') state = text.provisional;
    else if (KRW_PAIR_CODES.has(code)) state = text.bank;
    else state = source.data_state === 'final_close' ? text.final_close : text.snapshot;
    return state ? `${date} · ${state}` : '';
  }

  function archiveCount(count, language) {
    return language === 'en' ? ` ${count}` : ` ${count}편`;
  }

  // The homepage's one market line shows these two figures of the strip session,
  // each with the date it belongs to. Drawn by the server and by site.js alike.
  const HOME_FIGURES = Object.freeze({ KOSPI: { ko: '코스피', en: 'KOSPI' }, 'USD/KRW': { ko: '원/달러', en: 'USD/KRW' } });
  function todayStripMarkup(items, language) {
    const lang = language === 'en' ? 'en' : 'ko';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    return items.filter(item => HOME_FIGURES[item.label]).map(item => {
      const date = String(item.basis || '').split(' · ')[0];
      return `<span class="today-item"><span class="today-label">${HOME_FIGURES[item.label][lang]}${date ? ` <span class="today-basis">${esc(date)}</span>` : ''}</span>`
        + `<span class="today-figure"><span class="today-value">${esc(item.value)}</span><span class="today-change ${item.direction}">${esc(item.change)}</span></span></span>`;
    }).join('');
  }

  /* --------------------------------------------------------------------------
     KRX sector and theme index names in English, keyed by KRX's own index code
     (the Korean name is the second column, for an item that carries no code).
     The English pages show these; a code not listed yet keeps its Korean name.
  -------------------------------------------------------------------------- */
  const KRX_GROUP_NAMES = Object.freeze([
    ['KGS01P', '음식료·담배', 'Food, Beverage & Tobacco'],
    ['KGS02P', '섬유·의류', 'Textiles & Apparel'],
    ['KGS03P', '종이·목재', 'Paper & Wood'],
    ['KGS04P', '화학', 'Chemicals'],
    ['KGS05P', '제약', 'Pharmaceuticals'],
    ['KGS06P', '비금속', 'Non-metallic Minerals'],
    ['KGS07P', '금속', 'Metals'],
    ['KGS08P', '기계·장비', 'Machinery & Equipment'],
    ['KGS09P', '전기전자', 'Electrical & Electronics'],
    ['KGS10P', '운송장비·부품', 'Transport Equipment & Parts'],
    ['KGS11P', '유통', 'Distribution'],
    ['KGS12P', '건설', 'Construction'],
    ['KGS13P', '운송·창고', 'Transportation & Warehousing'],
    ['KGS14P', '금융', 'Finance'],
    ['KGS16P', '증권', 'Securities'],
    ['KGS17P', '보험', 'Insurance'],
    ['KGS18P', '제조', 'Manufacturing'],
    ['KGS19P', '의료·정밀기기', 'Medical & Precision Instruments'],
    ['KGS20P', '전기·가스', 'Electricity & Gas'],
    ['KGS21P', '통신', 'Telecommunications'],
    ['KGS22P', '일반서비스', 'General Services'],
    ['KGS25P', '부동산', 'Real Estate'],
    ['KGS26P', 'IT 서비스', 'IT Services'],
    ['KGS27P', '오락·문화', 'Entertainment & Culture'],
    ['QGS01P', '일반서비스', 'General Services'],
    ['QGS02P', '제조', 'Manufacturing'],
    ['QGS03P', '건설', 'Construction'],
    ['QGS04P', '유통', 'Distribution'],
    ['QGS05P', '금융', 'Finance'],
    ['QGS09P', '음식료·담배', 'Food, Beverage & Tobacco'],
    ['QGS10P', '섬유·의류', 'Textiles & Apparel'],
    ['QGS11P', '종이·목재', 'Paper & Wood'],
    ['QGS12P', '출판·매체복제', 'Publishing & Media Reproduction'],
    ['QGS13P', '화학', 'Chemicals'],
    ['QGS14P', '비금속', 'Non-metallic Minerals'],
    ['QGS15P', '금속', 'Metals'],
    ['QGS16P', '기계·장비', 'Machinery & Equipment'],
    ['QGS17P', '전기전자', 'Electrical & Electronics'],
    ['QGS18P', '의료·정밀기기', 'Medical & Precision Instruments'],
    ['QGS19P', '운송장비·부품', 'Transport Equipment & Parts'],
    ['QGS20P', '기타제조', 'Other Manufacturing'],
    ['QGS31P', '운송·창고', 'Transportation & Warehousing'],
    ['QGS33P', '제약', 'Pharmaceuticals'],
    ['QGS34P', '오락·문화', 'Entertainment & Culture'],
    ['QGS95P', '통신', 'Telecommunications'],
    ['QGS96P', 'IT 서비스', 'IT Services'],
    ['G2T01P', 'KRX/S&P ESG 고배당지수', 'KRX/S&P ESG High Dividend Index'],
    ['GGE01P', 'KRX/S&P 탄소효율 그린뉴딜지수', 'KRX/S&P Carbon Efficient Green New Deal Index'],
    ['K2D04P', '코스피 200 금융 고배당 TOP 10 지수', 'KOSPI 200 Financials High Dividend TOP 10 Index'],
    ['K2E01P', '코스피 200 ESG 지수', 'KOSPI 200 ESG Index'],
    ['K2E02P', '코스피 200 기후변화지수', 'KOSPI 200 Climate Change Index'],
    ['KGD01P', '코스피 우선주 지수', 'KOSPI Preferred Stock Index'],
    ['KGD02P', '코스피 고배당 50', 'KOSPI High Dividend 50'],
    ['KGD03P', '코스피 배당성장 50', 'KOSPI Dividend Growth 50'],
    ['KGD06P', 'KRX-Akros 고배당주 20 지수', 'KRX-Akros High Dividend 20 Index'],
    ['KGT02P', 'KRX 프라임 오피스 리츠 지수', 'KRX Prime Office REITs Index'],
    ['KGT03P', 'KRX-Akros 금융 & 지주 고배당 지수', 'KRX-Akros Financials & Holdings High Dividend Index'],
    ['Q5E01P', '코스닥 150 거버넌스 지수', 'KOSDAQ 150 Governance Index'],
    ['QGG12P', '코스닥 TOP 10 지수', 'KOSDAQ TOP 10 Index'],
    ['QGG13P', '코스닥 TOP 15 지수', 'KOSDAQ TOP 15 Index'],
    ['X3E01P', 'KRX 300 기후변화지수', 'KRX 300 Climate Change Index'],
    ['XGD02P', 'KRX 부동산리츠인프라 지수', 'KRX Real Estate, REITs & Infrastructure Index'],
    ['XGE01P', 'KRX ESG Leaders 150', 'KRX ESG Leaders 150'],
    ['XGE02P', 'KRX Eco Leaders 100', 'KRX Eco Leaders 100'],
    ['XGE03P', 'KRX Governance Leaders 100', 'KRX Governance Leaders 100'],
    ['XGE04P', 'KRX ESG 사회책임경영지수(S)', 'KRX ESG Social Responsibility Index (S)'],
    ['XGE05P', 'KRX 기후변화 솔루션지수', 'KRX Climate Change Solutions Index'],
    ['XGT01P', 'KRX BBIG 지수', 'KRX BBIG Index'],
    ['XGT02P', 'KRX 2차전지 TOP 10 지수', 'KRX Secondary Battery TOP 10 Index'],
    ['XGT03P', 'KRX 바이오 TOP 10 지수', 'KRX Bio TOP 10 Index'],
    ['XGT04P', 'KRX 인터넷 TOP 10 지수', 'KRX Internet TOP 10 Index'],
    ['XGT05P', 'KRX 게임 TOP 10 지수', 'KRX Game TOP 10 Index'],
    ['XGT06P', 'KRX 블루칩 25', 'KRX Blue Chip 25'],
    ['XGT08P', 'KRX 전기차 Top 15', 'KRX Electric Vehicle Top 15'],
    ['XGT10P', 'KRX 반도체 Top 15', 'KRX Semiconductor Top 15'],
    ['XGT16P', 'KRX-Akros AI 전력인프라 지수', 'KRX-Akros AI Power Infrastructure Index'],
    ['XGT17P', 'KRX 코리아 소버린 AI 지수', 'KRX Korea Sovereign AI Index'],
    ['XGT18P', 'KRX AI 반도체 지수', 'KRX AI Semiconductor Index'],
    ['XGT19P', 'KRX 조선 TOP10 지수', 'KRX Shipbuilding TOP 10 Index'],
    ['XGT20P', 'KRX 기술이전 바이오 지수', 'KRX Technology Transfer Bio Index'],
    ['XGT21P', 'KRX K-AI 반도체TOP2+ 지수', 'KRX K-AI Semiconductor TOP2+ Index'],
    ['XGT22P', 'KRX K-AI 2차전지 지수', 'KRX K-AI Secondary Battery Index'],
    ['XGT23P', 'KRX K-AI 바이오테크코스닥 지수', 'KRX K-AI Biotech KOSDAQ Index'],
    ['XGT24P', 'KRX K-AI 방산TOP5+ 지수', 'KRX K-AI Defense TOP5+ Index'],
    ['XGW02T', 'KRX 삼성전자 SK하이닉스 미국채 혼합지수', 'KRX Samsung Electronics, SK hynix & US Treasury Balanced Index']
  ].map(row => Object.freeze(row)));
  const KRX_GROUP_NAMES_EN_BY_CODE = Object.freeze(Object.fromEntries(KRX_GROUP_NAMES.map(([code, , en]) => [code, en])));
  const KRX_GROUP_NAMES_EN_BY_KO = Object.freeze(Object.fromEntries(KRX_GROUP_NAMES.map(([, ko, en]) => [ko, en])));

  /** A KRX sector or theme name for `lang`: KRX's Korean name, or its English name. */
  function krxGroupName(item, lang) {
    const name = String(item?.name ?? '').trim();
    if (lang !== 'en') return name;
    const code = String(item?.index_code ?? '').trim();
    return KRX_GROUP_NAMES_EN_BY_CODE[code] || KRX_GROUP_NAMES_EN_BY_KO[name] || name;
  }

  /*
   * Market Funds (KOFIA FreeSIS, contracts/market_funds/): the card that TODAY
   * (assets/market-close.js) and the session page (functions/_market-date-page.js)
   * both draw, built here once so the two cannot drift. Amounts arrive in whole
   * KRW millions. The history page slugs match functions/_market-indicators.js.
   */
  const MARKET_FUND_PAGES = Object.freeze({ DEPOSITS: 'deposits', CREDIT: 'margin-loans', FORCED_SALE: 'forced-selling' });
  const MARKET_FUND_COPY = Object.freeze({
    ko: {
      title: '증시 자금',
      note: date => `${date} 기준 · 다음 영업일 공개`,
      names: { DEPOSITS: '투자자예탁금', CREDIT: '신용거래융자', UNPAID: '위탁매매 미수금', FORCED_SALE: '반대매매' },
      vsPrev: '전일 대비', kospi: '코스피', kosdaq: '코스닥', ratio: '미수금 대비',
      source: '금융투자협회 증시자금 추이 · 투자자예탁금은 장내파생상품 거래예수금 제외 · 대비는 직전 거래일 대비'
    },
    en: {
      title: 'Market Funds',
      note: date => `As of ${date} · Published the next business day`,
      names: { DEPOSITS: 'Investor deposits', CREDIT: 'Margin loans', UNPAID: 'Unpaid margin', FORCED_SALE: 'Forced selling' },
      vsPrev: 'vs. prior day', kospi: 'KOSPI', kosdaq: 'KOSDAQ', ratio: 'of unpaid margin',
      source: 'KOFIA market funds · Deposits exclude exchange-traded derivatives deposits · Change against the previous trading day'
    }
  });

  function marketFundNumber(value, digits, lang) {
    return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }

  /** Whole KRW millions as 조원/억원 (KRW tn/bn). */
  function marketFundAmount(millions, lang) {
    if (typeof millions !== 'number' || !Number.isFinite(millions)) return '--';
    const abs = Math.abs(millions);
    const sign = millions < 0 ? '−' : '';
    if (lang === 'en') return abs >= 1e6 ? `KRW ${sign}${marketFundNumber(abs / 1e6, 2, lang)}tn` : `KRW ${sign}${marketFundNumber(abs / 1e3, 1, lang)}bn`;
    return abs >= 1e6 ? `${sign}${marketFundNumber(abs / 1e6, 2, lang)}조원` : `${sign}${marketFundNumber(abs / 100, 0, lang)}억원`;
  }

  /** A change in KRW millions with its sign (+ / U+2212) and the sign's colour class. */
  function marketFundChange(diff, lang) {
    if (typeof diff !== 'number' || !Number.isFinite(diff)) return { text: '--', cls: 'neutral' };
    const text = marketFundAmount(Math.abs(diff), lang);
    const sign = diff > 0 ? '+' : diff < 0 ? '−' : '';
    return { text: lang === 'en' ? text.replace(/^KRW /, `KRW ${sign}`) : `${sign}${text}`, cls: diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral' };
  }

  function marketFundPath(code, lang) {
    const slug = MARKET_FUND_PAGES[code];
    return slug ? `${lang === 'en' ? '/en' : ''}/market/${slug}/` : '';
  }

  /**
   * The Market Funds card for one stored day (the /api/market/funds/date DTO),
   * or '' when the day has none of the four headline figures. `dateLabel`: the
   * day as the page writes dates (2026.11.24 / Nov 24, 2026).
   */
  function marketFundsCard(day, lang, { dateLabel = '' } = {}) {
    const key = lang === 'en' ? 'en' : 'ko';
    const copy = MARKET_FUND_COPY[key];
    const items = new Map((Array.isArray(day?.items) ? day.items : [])
      .filter(item => item && typeof item.value === 'number' && Number.isFinite(item.value))
      .map(item => [item.code, item]));
    const diff = item => (item && typeof item.previous_value === 'number' && Number.isFinite(item.previous_value) ? item.value - item.previous_value : null);
    const change = item => {
      const moved = marketFundChange(diff(item), key);
      return `${copy.vsPrev} <span class="${moved.cls}">${moved.text}</span>`;
    };
    const label = code => {
      const path = marketFundPath(code, key);
      return path ? `<a class="instrument-history-link" href="${path}">${copy.names[code]}</a>` : copy.names[code];
    };
    const stat = (code, extra = []) => {
      const item = items.get(code);
      if (!item) return '';
      const sub = [change(item), ...extra].filter(Boolean).join(' · ');
      return `<div class="mk-stat" data-fund="${code}"><span>${label(code)}</span><strong>${marketFundAmount(item.value, key)}</strong><small>${sub}</small></div>`;
    };
    const kospi = items.get('CREDIT_KOSPI');
    const kosdaq = items.get('CREDIT_KOSDAQ');
    const ratio = items.get('FORCED_SALE_RATIO');
    const stats = [
      stat('DEPOSITS'),
      stat('CREDIT', [kospi ? `${copy.kospi} ${marketFundAmount(kospi.value, key)}` : '', kosdaq ? `${copy.kosdaq} ${marketFundAmount(kosdaq.value, key)}` : '']),
      stat('UNPAID'),
      stat('FORCED_SALE', [ratio ? (key === 'en' ? `${marketFundNumber(ratio.value, 1, key)}% ${copy.ratio}` : `${copy.ratio} ${marketFundNumber(ratio.value, 1, key)}%`) : ''])
    ].filter(Boolean).join('');
    if (!stats) return '';
    return `<section class="mk-card mk-funds-card" aria-labelledby="mk-funds-title">
      <div class="mk-card-head"><h3 id="mk-funds-title">${copy.title}</h3><span class="mk-card-note">${copy.note(dateLabel || String(day?.market_date || ''))}</span></div>
      <div class="mk-stats">${stats}</div>
      <p class="mk-unit">${copy.source}</p>
    </section>`;
  }

  root.MARKET_LOCALE = {
    validLanguages,
    copy,
    postLanguage,
    editorialBlurb,
    siteLanguage,
    groupKey,
    normalizeReportPath,
    localePosts,
    sortPosts,
    sortPostsByRegistration,
    latestByCore,
    categoryCounts,
    searchPosts,
    findCurrentPost,
    findCounterpart,
    homepagePath,
    pageLanguagePath,
    preferredHomepageRedirect,
    DISPLAY_TIMEZONE,
    parseTimestamp,
    formatKstTimestamp,
    intradayCaptureTime,
    formatDataUpdated,
    dataUpdatedLabel,
    marketCloseAvailability,
    parseKrxSessionHeader,
    normalizeKrxSession,
    krxSessionDisplay,
    marketIntegrityNotice,
    GLOBAL_LATEST_POLICY,
    isGlobalLatestCode,
    globalLatestItemStatus,
    globalLatestOverlay,
    globalLatestNow,
    todayStripBasis,
    todayStripMarkup,
    archiveCount,
    usdkrwGuide,
    KRX_GROUP_NAMES,
    krxGroupName,
    MARKET_FUND_PAGES,
    marketFundAmount,
    marketFundChange,
    marketFundsCard
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* Reader Library shares this browser asset with the locale helpers so report
 * and archive pages can use it without an additional request. */
(function () {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  const locale = window.MARKET_LOCALE;
  const lang = locale.siteLanguage(document);
  const en = lang === 'en';
  const key = 'snowshagal.readerLibrary';
  const libraryHash = '#my-library';
  const limits = { saved: 200, recent: 30 };
  const text = en ? {
    title: 'Saved', saved: 'Saved Reports', recent: 'Recently Viewed', close: 'Close',
    privacy: 'Your saved reports and reading history stay in this browser.',
    save: 'Save report', removeSaved: 'Unsave report', removeRecent: 'Remove from history',
    emptySaved: 'No saved reports yet.', emptyRecent: 'No reports viewed yet.',
    record: 'Keep a list of recently viewed reports', clearSaved: 'Clear saved reports', clearRecent: 'Clear reading history',
    confirmSaved: 'Remove all saved reports from this browser?', confirmRecent: 'Clear all reading history in this browser?',
    confirm: 'Clear all', cancel: 'Cancel', korean: 'Open in Korean', english: 'Open in English',
    unavailable: 'This report is no longer in the published list.', catalogError: 'The report list could not be loaded. Reload to try again.',
    loading: 'Loading reports…', storage: 'Browser storage is unavailable.', damaged: 'Some saved data could not be read.',
    version: 'This stored version of your saved list is unsupported.', writeError: 'Changes could not be saved in this browser.',
    limit: 'Your library is full. Remove a saved report to add another.', savedOK: 'Report saved.', removedOK: 'Report removed.'
  } : {
    title: '저장한 글', saved: '저장한 리포트', recent: '최근 본 리포트', close: '닫기',
    privacy: '저장한 리포트와 열람 기록은 현재 브라우저에만 보관됩니다.',
    save: '리포트 저장', removeSaved: '저장 해제', removeRecent: '열람 기록에서 삭제',
    emptySaved: '저장한 리포트가 없습니다.', emptyRecent: '최근 본 리포트가 없습니다.',
    record: '최근 본 리포트 기록하기', clearSaved: '저장 목록 비우기', clearRecent: '열람 기록 지우기',
    confirmSaved: '이 브라우저의 저장 목록을 모두 비울까요?', confirmRecent: '이 브라우저의 열람 기록을 모두 지울까요?',
    confirm: '모두 삭제', cancel: '취소', korean: '한국어로 읽기', english: '영어로 읽기',
    unavailable: '현재 공개 게시 목록에 없는 리포트입니다.', catalogError: '리포트 목록을 불러오지 못했습니다. 새로고침해 주세요.',
    loading: '리포트를 불러오는 중입니다…', storage: '브라우저 저장소를 사용할 수 없습니다.', damaged: '일부 저장 데이터를 읽을 수 없습니다.',
    version: '현재 버전에서 이 저장 데이터를 열 수 없습니다.', writeError: '이 브라우저에 변경 사항을 저장하지 못했습니다.',
    limit: '저장 목록이 가득 찼습니다. 리포트 하나를 해제한 뒤 저장해 주세요.', savedOK: '리포트를 저장했습니다.', removedOK: '리포트를 삭제했습니다.'
  };

  // Compare decoded canonical paths. Only a single report filename under the
  // known root is eligible, even when browser storage has been modified.
  function reportPath(value) {
    if (typeof value !== 'string' || value.length > 900) return '';
    const path = locale.normalizeReportPath(value);
    if (!/^reports\/(?:en\/)?[^/\\?#\u0000-\u001f]+$/u.test(path) || /\/\.{1,2}$/.test(path)) return '';
    try { return '/' + path.split('/').map(encodeURIComponent).join('/'); }
    catch (_) { return ''; }
  }

  function reference(value) {
    if (!value || typeof value.id !== 'string' || !value.id || value.id.length > 180 || /[\u0000-\u001f]/.test(value.id)) return null;
    const path = reportPath(value.path);
    if (!path) return null;
    const title = typeof value.title === 'string' ? value.title.slice(0, 350) : '';
    return { id: value.id, path, title };
  }

  const empty = () => ({ version: 1, saved: [], recent: [], recordVisits: true });
  function read() {
    const state = empty();
    let raw;
    try { raw = localStorage.getItem(key); }
    catch (_) { return { state, warning: text.storage, writable: false }; }
    if (raw === null) return { state, writable: true };
    let value;
    try { value = JSON.parse(raw); } catch (_) {}
    if (value != null && Object.hasOwn(value, 'version') && value.version !== state.version) {
      return { state, warning: text.version, writable: false };
    }
    const shape = value?.version === 1 && Array.isArray(value.saved) && Array.isArray(value.recent);
    if (!shape) return { state, warning: text.damaged, writable: true, damaged: true };
    let damaged = typeof value.recordVisits !== 'boolean';
    state.recordVisits = value.recordVisits === true;
    for (const [list, limit] of Object.entries(limits)) {
      const seen = new Set();
      for (const entry of value[list].slice(0, limit)) {
        const item = reference(entry);
        if (!item || seen.has(item.id)) { damaged = true; continue; }
        state[list].push(item);
        seen.add(item.id);
      }
      if (value[list].length > limit) damaged = true;
    }
    return { state, writable: true, damaged, warning: damaged ? text.damaged : '' };
  }

  const types = locale.copy[lang].categories;
  let catalog = null;
  let catalogFailed = false;
  const bookmarks = new Map();
  const byId = new Map();
  const byPath = new Map();
  const pairs = new Map();

  function loadCatalog(posts) {
    if (catalog) return;
    if (!Array.isArray(posts) || !posts.length) { catalogFailed = true; refresh(); return; }
    const groups = new Map();
    for (const post of posts) {
      const item = reference({ id: post?.id, path: post?.href, title: post?.title });
      if (!item || !item.title || byId.has(item.id) || byPath.has(item.path)) continue;
      byId.set(item.id, post);
      byPath.set(item.path, post);
      const group = locale.groupKey(post);
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(post);
    }
    for (const group of groups.values()) {
      if (group.length !== 2 || !group.some(post => post.translationGroup) ||
          locale.postLanguage(group[0]) === locale.postLanguage(group[1])) continue;
      pairs.set(group[0].id, group[1]);
      pairs.set(group[1].id, group[0]);
    }
    catalog = posts;
    refresh();
  }

  const itemFor = post => reference({ id: post.id, path: post.href, title: post.title });
  const savedMatch = (item, post) => item.id === post.id || item.id === pairs.get(post.id)?.id;

  function write(change, { silent = false } = {}) {
    const { state, writable, damaged, warning } = read();
    if (!writable || (silent && damaged)) { if (!silent) announce(warning); return false; }
    const message = change(state);
    if (message === false) return false;
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch (_) { if (!silent) announce(text.writeError); return false; }
    refresh();
    if (message && !silent) announce(message);
    return true;
  }

  function toggle(post) {
    write(state => {
      if (state.saved.some(entry => savedMatch(entry, post))) {
        state.saved = state.saved.filter(entry => !savedMatch(entry, post));
        return text.removedOK;
      }
      if (state.saved.length >= limits.saved) { announce(text.limit); return false; }
      state.saved.unshift(itemFor(post));
      return text.savedOK;
    });
  }

  const bookmarkIcon = '<svg width="17" height="19" viewBox="0 0 18 20" aria-hidden="true"><path d="M4.5 2.5h9v14l-4.5-3-4.5 3z"/></svg>';
  const bookmarkCss = '.reader-bookmark{box-sizing:border-box;display:inline-grid;place-items:center;min-height:44px;min-width:44px;padding:0;background:transparent;border:0;border-radius:0;color:var(--shell-gold,var(--ed-gold,#785b32));cursor:pointer;vertical-align:middle;flex:0 0 44px}.reader-bookmark:hover{background:var(--shell-tint,var(--ed-tint,rgba(127,117,100,.12)))}.reader-bookmark:focus-visible{outline:2px solid currentColor;outline-offset:-3px}.reader-bookmark svg{fill:none;stroke:currentColor;stroke-width:1.35;stroke-linejoin:round}.reader-bookmark[aria-pressed=true] svg{fill:currentColor}.reader-bookmark[hidden]{display:none}.reader-bookmark-row{min-width:0;display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:center}.reader-bookmark-row>*{min-width:0}.reader-bookmark-card{display:flex;align-items:stretch;position:relative;min-width:0}.reader-bookmark-card>a{flex:1;min-width:0}.reader-bookmark-card .category-featured-action{padding-inline-end:36px}.reader-bookmark-card>button{position:absolute;inset-inline-end:1px;inset-block-end:1px}.search-edition .reader-bookmark-row .search-result-item{min-width:0}#category-report-list .reader-bookmark-row{border-bottom:1px solid var(--ed-rule,var(--line))}#category-report-list .reader-bookmark-row>.report-item{border-bottom:0}.related-list .reader-bookmark-row{border-bottom:1px solid var(--disc-border)}.related-list .reader-bookmark-row:last-child{border-bottom:0}';
  const styled = new WeakSet();

  function styleBookmarks(root) {
    if (styled.has(root)) return;
    const style = document.createElement('style');
    style.textContent = bookmarkCss;
    (root === document ? document.head : root).append(style);
    styled.add(root);
  }

  function bindBookmark(button, post) {
    styleBookmarks(button.getRootNode());
    button.classList.add('reader-bookmark');
    button.innerHTML = bookmarkIcon;
    button.hidden = false;
    bookmarks.set(button, post);
    button.addEventListener('click', () => toggle(post));
  }

  function updateBookmarks(state) {
    for (const [button, post] of bookmarks) {
      if (!button.isConnected) { bookmarks.delete(button); continue; }
      const saved = state.saved.some(item => savedMatch(item, post));
      const label = (saved ? text.removeSaved : text.save) + ' · ' + post.title;
      button.setAttribute('aria-pressed', String(saved));
      button.setAttribute('aria-label', label);
      button.title = saved ? text.removeSaved : text.save;
    }
  }

  function decorate(container, selector, placement = 'row') {
    if (!catalog || !container) return;
    for (const link of container.querySelectorAll(selector)) {
      if (link.dataset.libraryDecorated || link.origin !== location.origin) continue;
      const post = byPath.get(reportPath(link.pathname));
      if (!post) continue;
      const button = document.createElement('button');
      button.type = 'button';
      link.dataset.libraryDecorated = 'true';
      if (placement === 'inline') link.after(button);
      else {
        const wrapper = document.createElement('div');
        wrapper.className = placement === 'card' ? 'reader-bookmark-card' : 'reader-bookmark-row';
        link.before(wrapper);
        wrapper.append(link, button);
      }
      bindBookmark(button, post);
    }
    updateBookmarks(read().state);
  }

  let panel, lastTrigger, noticeTimer, active = 'saved';
  function makePanel() {
    const host = document.createElement('div');
    host.id = 'reader-library';
    const root = host.attachShadow({ mode: 'open' });
    document.body.append(host);
    root.innerHTML = PANEL_MARKUP;
    const find = selector => root.querySelector(selector);
    const dialog = find('dialog');
    const close = find('.close');
    const heading = find('h2');
    const list = find('ul');
    const notice = find('.notice');
    const status = find('.status');
    const clear = find('.clear');
    const preference = find('input');
    const tabs = root.querySelectorAll('[data-list]');
    const confirmation = find('.confirmation');
    const cancel = find('.cancel');
    const confirm = find('.confirm');
    panel = { host, dialog, close, heading, list, notice, status, clear, preference, tabs, confirmation, cancel, confirm, find };
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      confirmation.hidden = true;
      if (location.hash === libraryHash) history.replaceState(history.state, '', location.pathname + location.search);
      if (lastTrigger?.isConnected) lastTrigger.focus({ preventScroll: true });
    });
    for (const tab of tabs) tab.addEventListener('click', () => {
      active = tab.dataset.list;
      confirmation.hidden = true;
      renderPanel(read());
    });
    preference.addEventListener('change', () => {
      if (!write(state => { state.recordVisits = preference.checked; })) renderPanel(read(), false);
    });
    clear.addEventListener('click', () => {
      confirmation.hidden = false;
      find('.question').textContent = active === 'saved' ? text.confirmSaved : text.confirmRecent;
      cancel.focus();
    });
    cancel.addEventListener('click', () => { confirmation.hidden = true; clear.focus(); });
    confirm.addEventListener('click', () => {
      if (!write(state => { state[active] = []; })) return;
      confirmation.hidden = true;
      heading.focus();
    });
    return panel;
  }

  function announce(message) {
    const view = panel || makePanel();
    const target = view.dialog.open ? view.status : view.notice;
    applyTheme(view);
    clearTimeout(noticeTimer);
    target.textContent = message || '';
    noticeTimer = setTimeout(() => { target.textContent = ''; }, 4200);
  }

  function applyTheme(view) {
    const theme = document.documentElement.dataset.theme || document.querySelector('#mrs-nav-host')?.dataset.theme;
    view.host.dataset.theme = theme || '';
  }

  function open(trigger) {
    const view = panel || makePanel();
    if (view.dialog.open || typeof view.dialog.showModal !== 'function') return;
    view.notice.textContent = '';
    view.status.textContent = '';
    lastTrigger = trigger;
    active = 'saved';
    applyTheme(view);
    renderPanel(read());
    view.dialog.showModal();
    view.heading.focus();
  }

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  }

  function reportDate(post) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(post.registeredDate || '')) return post.registeredDate;
    const timestamp = locale.parseTimestamp(post.registeredAt);
    return timestamp ? new Date(timestamp.getTime() + 9 * 3600000).toISOString().slice(0, 10) : '';
  }

  function renderItem(entry, writable) {
    const li = element('li');
    const post = byId.get(entry.id);
    const body = element('div', 'item-copy');
    if (post) {
      const cover = post.coverThumbnail || post.coverImage;
      if (typeof cover === 'string' && /^\/?covers\/[\w.-]+\.(?:webp|png|jpe?g)$/i.test(cover)) {
        const img = element('img', 'cover');
        img.src = '/' + cover.replace(/^\/+/, '');
        img.alt = '';
        img.loading = 'lazy';
        img.width = 40;
        img.height = 56;
        li.append(img);
      }
      const link = element('a', 'report-title', post.title);
      link.href = reportPath(post.href);
      const metadata = element('div', 'item-meta', types[post.type]?.label);
      const date = reportDate(post);
      if (date) {
        const dateNode = element('time', '', date);
        dateNode.dateTime = date;
        metadata.append(dateNode);
      }
      body.append(metadata, link);
      const other = pairs.get(post.id);
      if (other && active === 'saved') {
        const alternate = element('a', 'alternate', locale.postLanguage(other) === 'en' ? text.english : text.korean);
        alternate.href = reportPath(other.href);
        alternate.hreflang = locale.postLanguage(other);
        body.append(alternate);
      }
    } else {
      if (entry.title) body.append(element('strong', 'report-title', entry.title));
      body.append(element('span', 'item-meta', text.unavailable));
    }
    li.append(body);
    const remove = element('button', 'remove', '×');
    const removeLabel = active === 'saved' ? text.removeSaved : text.removeRecent;
    remove.type = 'button';
    remove.title = removeLabel;
    remove.setAttribute('aria-label', removeLabel + (entry.title ? ' · ' + entry.title : ''));
    remove.disabled = !writable;
    remove.addEventListener('click', () => {
      const index = [...panel.list.children].indexOf(li);
      if (write(state => {
        state[active] = state[active].filter(other => post && active === 'saved' ? !savedMatch(other, post) : other.id !== entry.id);
        return text.removedOK;
      })) (panel.list.children[index]?.querySelector('.remove') ||
        panel.list.lastElementChild?.querySelector('.remove') || panel.heading).focus();
    });
    li.append(remove);
    return li;
  }

  function renderPanel({ state, writable, warning }, replaceItems = true) {
    const { tabs, list, preference, clear, find } = panel;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.list === active));
    find('.history-setting').hidden = active !== 'recent';
    preference.checked = state.recordVisits;
    preference.disabled = !writable;
    const shown = new Set();
    const entries = state[active].filter(entry => {
      if (shown.has(entry.id)) return false;
      if (active === 'saved' && pairs.has(entry.id)) shown.add(pairs.get(entry.id).id);
      return true;
    });
    clear.textContent = active === 'saved' ? text.clearSaved : text.clearRecent;
    clear.disabled = !writable || !entries.length;
    find('.warning').textContent = warning || '';
    find('.empty').textContent = entries.length && !catalog
      ? (catalogFailed ? text.catalogError : text.loading)
      : entries.length ? '' : active === 'saved' ? text.emptySaved : text.emptyRecent;
    if (replaceItems) {
      const current = list.getRootNode().activeElement;
      const focusId = current?.closest('li')?.dataset.id;
      const focusClass = current?.className;
      list.replaceChildren(...(catalog ? entries.map(entry => {
        const row = renderItem(entry, writable);
        row.dataset.id = entry.id;
        return row;
      }) : []));
      if (focusId) {
        const match = [...list.children].find(row => row.dataset.id === focusId);
        (match && [...match.querySelectorAll('a,button')].find(node => node.className === focusClass) || panel.heading).focus();
      }
    }
  }

  function refresh() {
    const store = read();
    updateBookmarks(store.state);
    if (panel?.dialog.open) renderPanel(store);
  }

  function watch(container, selector, placement) {
    if (!container) return;
    const update = () => decorate(container, selector, placement);
    update();
    new MutationObserver(update).observe(container, { childList: true });
  }

  function entryClick(event) {
    const trigger = event.target.closest?.('[data-library-open]');
    if (!trigger || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    if (typeof HTMLDialogElement === 'undefined' || typeof HTMLDialogElement.prototype.showModal !== 'function') return;
    event.preventDefault();
    open(trigger);
  }

  function initPage() {
    const posts = window.RESEARCH_POSTS;
    if (!Array.isArray(posts) || !posts.length || !document.querySelector('.editorial-header')) return;
    loadCatalog(posts);
    document.addEventListener('click', entryClick);
    watch(document.getElementById('home-edition'), '.edition-lead .edition-read', 'inline');
    watch(document.getElementById('category-featured-cards'), '.category-featured-card', 'card');
    watch(document.getElementById('category-report-list'), '.report-item');
    watch(document.getElementById('category-data-guide-list'), '.edition-list-link', 'inline');
    const fromHash = () => {
      if (location.hash === libraryHash) open(document.querySelector('.editorial-more summary'));
    };
    window.addEventListener('hashchange', fromHash);
    fromHash();
  }

  function connectReport(root, postsPromise) {
    root.addEventListener('click', entryClick);
    Promise.resolve(postsPromise).then(posts => {
      loadCatalog(posts);
      const current = byPath.get(reportPath(location.pathname));
      if (!current) return;
      const button = root.querySelector('[data-library-current]');
      if (button) {
        bindBookmark(button, current);
        refresh();
      }
      const recordIfVisible = () => {
        if (document.visibilityState !== 'visible') return;
        document.removeEventListener('visibilitychange', recordIfVisible);
        write(state => {
          if (!state.recordVisits || state.recent[0]?.id === current.id) return false;
          state.recent = [itemFor(current), ...state.recent.filter(item => item.id !== current.id)].slice(0, limits.recent);
        }, { silent: true });
      };
      const recordOnView = () => {
        if (document.visibilityState === 'visible') recordIfVisible();
        else document.addEventListener('visibilitychange', recordIfVisible);
      };
      recordOnView();
      window.addEventListener('pageshow', event => { if (event.persisted) recordOnView(); });
    }, () => { catalogFailed = true; refresh(); });
  }

  window.READER_LIBRARY = { connectReport, watch };
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) refresh();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });

  const PANEL_MARKUP = `
    <style>
      :host{all:initial;--paper:#faf7f0;--ink:#172b41;--muted:#59616a;--gold:#785b32;--rule:#d9d2c5;--tint:#f0ebe1}
      :host([data-theme=dark]){--paper:#121c28;--ink:#f2eee3;--muted:#adb7bf;--gold:#d6bd91;--rule:#354452;--tint:#202e3d}
      *{box-sizing:border-box}[hidden]{display:none!important}
      dialog,.notice{color:var(--ink);background:var(--paper);font:15px/1.5 system-ui,sans-serif;border:1px solid var(--rule)}
      dialog{position:fixed;inset:0;margin:auto;width:min(calc(100% - 24px),650px);max-width:none;max-height:calc(100dvh - 24px);padding:0;overflow:auto;overscroll-behavior:contain}
      dialog::backdrop{background:rgba(14,23,32,.62)}
      header{display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid var(--rule);padding:12px 22px}
      h2{font:700 clamp(23px,5vw,30px)/1.25 Georgia,'Noto Serif KR',serif;margin:0}
      button{color:inherit;background:transparent;font:inherit;border:0;cursor:pointer;min-height:44px;padding:0 10px}
      button:hover:not(:disabled){background:var(--tint)}button:disabled{opacity:.55;cursor:default}
      button:focus-visible,a:focus-visible,input:focus-visible,h2:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
      .close,.remove{min-width:44px;font-size:25px;line-height:1;padding:0}
      .content{padding:12px 22px 18px}.privacy,.warning,.empty,.status{color:var(--muted);font-size:13px;margin:4px 0 12px;overflow-wrap:anywhere}.warning:empty,.status:empty,.empty:empty{display:none}
      .tabs{display:flex;gap:8px;border-bottom:1px solid var(--rule)}
      .tabs button{flex:1;font-size:14px;line-height:1.2;padding:4px 8px;border-bottom:2px solid transparent}.tabs button[aria-pressed=true]{border-bottom-color:var(--gold);font-weight:750;color:var(--gold)}
      .tools{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0 10px;padding-top:4px}.clear{font-size:13px;text-decoration:underline;text-underline-offset:3px}
      .history-setting{display:flex;align-items:center;gap:7px;min-height:44px;font-size:13px}.history-setting input{accent-color:var(--gold)}
      ul{display:grid;gap:0;margin:0;padding:0;list-style:none}
      li{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--rule)}
      .cover{width:40px;height:56px;object-fit:cover;flex:none}.item-copy{flex:1;min-width:0;overflow-wrap:anywhere}
      .item-meta{display:flex;flex-wrap:wrap;gap:3px 9px;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
      .report-title{display:block;font-weight:700;color:inherit;text-decoration:none;padding-block:3px}.report-title:hover{text-decoration:underline;text-underline-offset:3px}
      .alternate{display:inline-flex;min-height:44px;align-items:center;color:var(--gold);font-size:12px;text-underline-offset:3px}
      .confirmation{padding:8px 12px;margin:6px 0 10px;border:1px solid var(--rule)}.question{margin:0}.confirm{font-weight:700;color:var(--gold)}
      .notice{position:fixed;z-index:2147483000;inset:auto 12px calc(76px + env(safe-area-inset-bottom,0px)) auto;padding:10px 14px;max-width:min(350px,calc(100vw - 24px))}
      .notice:empty{border:0;padding:0}
      @media(max-width:430px){header,.content{padding-inline:12px}}
    </style>
    <dialog aria-labelledby="library-heading" aria-describedby="library-privacy">
      <header><h2 id="library-heading" tabindex="-1">${text.title}</h2><button class="close" type="button" aria-label="${text.close}">×</button></header>
      <div class="content">
        <p class="privacy" id="library-privacy">${text.privacy}</p>
        <div class="tabs" role="group" aria-label="${text.title}"><button type="button" data-list="saved">${text.saved}</button><button type="button" data-list="recent">${text.recent}</button></div>
        <div class="tools"><label class="history-setting" hidden><input type="checkbox">${text.record}</label><button type="button" class="clear"></button></div>
        <div class="confirmation" hidden><p class="question"></p><button type="button" class="cancel">${text.cancel}</button><button type="button" class="confirm">${text.confirm}</button></div>
        <p class="warning" role="status"></p><p class="status" role="status"></p><p class="empty"></p><ul></ul>
      </div>
    </dialog><div class="notice" role="status"></div>`;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPage, { once: true });
  else initPage();
})();
