(() => {
  const MAX_TAKEAWAY_LENGTH = 400;
  // The asset version this tab loaded (admin.js?v=…), compared with the
  // deployed page before publishing; see adminIsStale.
  const LOADED_ADMIN_VERSION = /admin\.js\?v=([\w-]+)/.exec(document.currentScript?.src || '')?.[1] || '';
  const $ = (id) => document.getElementById(id);
  const fileInput = $('html-file');
  const dropZone = $('drop-zone');
  const fileInfo = $('file-info');
  const status = $('parse-status');
  const previewWrap = $('preview-wrap');
  const type = $('post-type');
  const categoryStatus = $('category-status');
  const categoryOptions = [...document.querySelectorAll('input[name="post-category"]')];
  const postLanguage = $('post-language');
  const languageOptions = [...document.querySelectorAll('input[name="post-language-choice"]')];
  const translationSource = $('translation-source');
  const translationSourceStatus = $('translation-source-status');
  const date = $('post-date');
  const registeredDate = $('registered-date');
  const title = $('post-title');
  const seoTitleInput = $('post-seo-title');
  const seoTitleSource = $('seo-title-source');
  const seoTitleHint = $('seo-title-hint');
  const subtitle = $('post-subtitle');
  const description = $('post-description');
  const postSummary = $('post-summary');
  const tagOptionsContainer = $('tag-options');
  const tagsCount = $('tags-count');
  const tagsStatus = $('tags-status');
  const selectedTagsContainer = $('selected-tags-container');
  const selectedTagsList = $('selected-tags-list');
  const tagSearchInput = $('tag-search-input');
  const openCustomTagBtn = $('open-custom-tag-btn');
  const customTagDialog = $('custom-tag-dialog');
  const customTagClose = $('custom-tag-close');
  const customTagCancel = $('custom-tag-cancel');
  const customTagSubmit = $('custom-tag-submit');
  const customTagBackdrop = $('custom-tag-backdrop');
  const newTagKo = $('new-tag-ko');
  const newTagEn = $('new-tag-en');
  const newTagGroup = $('new-tag-group');
  const newTagIdPreview = $('new-tag-id-preview');
  const customTagError = $('custom-tag-error');
  let selectedTagIds = new Set();
  let pendingCustomTags = [];
  const filename = $('post-filename');
  const takeawayStatus = $('takeaway-status');
  const descriptionSource = $('description-source');
  const summarySource = $('summary-source');
  const coverInput = $('cover-file');
  const shareImageInput = $('share-image-file');
  const shareImageInfo = $('share-image-info');
  const shareImageHint = $('share-image-hint');
  const shareImagePreview = $('share-image-preview');
  const coverInfo = $('cover-info');
  const generateCoverBtn = $('generate-cover-btn');
  const coverGeneratorStatus = $('cover-generator-status');
  const coverPreviewCanvas = $('cover-preview-canvas');
  const coverPreviewImage = $('cover-preview-image');
  const coverPreviewEmpty = $('cover-preview-empty');
  const coverPreviewMeta = $('cover-preview-meta');
  const coverPreviewName = $('cover-preview-name');
  const coverPreviewDimensions = $('cover-preview-dimensions');
  const coverPreviewSize = $('cover-preview-size');
  const coverPreviewCaption = $('cover-preview-caption');
  const coverPreviewNote = $('cover-preview-note');
  const coverPreviewModes = [...document.querySelectorAll('[data-cover-preview-mode]')];
  let csrfToken = '';
  const publishBtn = $('publish-btn');
  const themeBtn = document.querySelector('[data-theme-toggle]');
  const overlay = $('publish-overlay');
  const overlayTitle = $('publish-state-title');
  const overlayText = $('publish-state-text');
  const overlayDetail = $('publish-state-detail');
  const overlayLinks = $('publish-links');
  const overlayErrorActions = $('publish-error-actions');
  const overlayErrorClose = $('publish-error-close');
  const nextReportButton = $('publish-next-report');
  const reportLink = $('published-report-link');
  const homeLink = $('published-home-link');
  const html = document.documentElement;
  const themeMedia = matchMedia('(prefers-color-scheme: dark)');
  let selectedFile = null;
  let selectedCover = null;
  let selectedHtmlText = '';
  let selectedHtmlDocument = null;
  // Read from the report, never typed. Kept whatever the category is, and
  // only sent when the category is still Daily at publish time.
  let detectedTakeaway = '';
  // Where the description, summary and one-liner of the chosen report were
  // read from, shown beside each field; null until a report is chosen.
  let takeawayReading = null;
  let descriptionReading = null;
  let summaryReading = null;
  let seoTitleReading = null;
  // A finished 1200x630 image the editor chose for sharing, already prepared
  // (SHARE_CARD.prepareShareImage); null means the cover's card is composed.
  let selectedShareImage = null;
  let shareImagePending = false;
  let shareImageVersion = 0;
  let shareImagePreviewUrl = '';
  let generatingCover = false;
  let coverGenerationVersion = 0;
  let coverDecodePending = false;
  let coverDecodeVersion = 0;
  let reportSelectionVersion = 0;
  let coverPreviewUrl = '';
  let publishing = false;
  const PUBLIC_ORIGIN = 'https://snowshagal.com';
  const localeApi = window.MARKET_LOCALE;

  const defaultShareImageInfo = '고르지 않으면 대표 커버로 공유 카드를 자동으로 만듭니다.';
  const defaultSeoTitleHint = '검색어(회사·지표·용어)를 앞에, 콜론 뒤에 제목: 예) 외국인 순매도 국적별 분석: 214조원, 누가 팔았나. 끝에 " | Snowshagal"이 자동으로 붙습니다. 홈페이지 카드와 리포트 제목은 위 「제목」을 씁니다.';
  const marketSeoTitleHint = '데일리·위클리는 그날 마감 수치로 검색 제목을 자동으로 만듭니다(한국어·영문 모두). 이 칸은 쓰지 않습니다.';
  const defaultCoverInfo = 'JPG, PNG, WebP · 최대 4MB · 원본 리포트 HTML과 별도로 저장됩니다.';
  const defaultCoverGeneratorStatus = '업로드한 리포트 HTML의 첫 화면을 기준으로 생성합니다. 결과는 게시 전에 미리보고 교체할 수 있습니다.';
  const defaultCoverPreviewNote = '커버 미선택 · 게시 후 홈페이지에서는 fallback cover 사용';
  const coverModeLabels = {
    1280: 'PC 1280',
    430: '모바일 430',
    360: '모바일 360'
  };

  function savedTheme() {
    try { return localStorage.getItem('site-theme') || 'system'; }
    catch (_) { return 'system'; }
  }

  function applyTheme(preference) {
    const actual = preference === 'system' ? (themeMedia.matches ? 'dark' : 'light') : preference;
    html.dataset.theme = actual;
    html.dataset.themePreference = preference;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', actual === 'dark' ? '#161816' : '#f5f0e6');
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', actual === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
      themeBtn.textContent = actual === 'dark' ? '☀' : '◐';
    }
  }

  applyTheme(savedTheme());
  themeMedia.addEventListener?.('change', () => {
    if (savedTheme() === 'system') applyTheme('system');
  });

  const labels = {
    daily: '데일리',
    weekly: '위클리',
    research: '비정기',
    basics: '시장 입문',
    note: '투자 인사이트'
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[character]);
  }

  function normalizedLanguage(post) {
    return localeApi?.postLanguage(post) || (post?.lang === 'en' ? 'en' : 'ko');
  }

  function translationKey(post) {
    return localeApi?.groupKey(post) || String(post?.translationGroup || post?.id || '');
  }

  function pairedTranslationPost() {
    if (!translationSource?.value || !postLanguage) return null;
    const targetLanguage = postLanguage.value === 'en' ? 'ko' : 'en';
    return (window.RESEARCH_POSTS || []).find(post => (
      normalizedLanguage(post) === targetLanguage && translationKey(post) === translationSource.value
    )) || null;
  }

  function pairedReportDate(post = pairedTranslationPost()) {
    const value = String(post?.reportDate || post?.date || '');
    return /^20\d{2}-\d{2}-\d{2}$/.test(value) ? value : '';
  }

  const tagRegistry = (window.TAG_REGISTRY && typeof window.TAG_REGISTRY === 'object')
    ? { ...window.TAG_REGISTRY }
    : {};

  const GROUP_ORDER = ['market', 'sector', 'macro', 'company-policy', 'region'];
  const GROUP_TITLES = {
    market: '시장',
    sector: '업종',
    macro: '매크로·자산',
    'company-policy': '기업·정책',
    region: '국가·지역'
  };

  function slugifyTag(label) {
    return String(label || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function renderTagSelector() {
    if (!tagOptionsContainer) return;
    if (Object.keys(tagRegistry).length === 0) {
      tagOptionsContainer.innerHTML = '<div class="tag-empty-search" style="padding:14px 0;font-size:12px;color:var(--danger)">태그 레지스트리를 불러오지 못했습니다. 페이지를 새로고침해 주세요.</div>';
      updateTagSelection();
      return;
    }
    const query = (tagSearchInput?.value || '').trim().toLowerCase();

    // Group items
    const grouped = {
      market: [],
      sector: [],
      macro: [],
      'company-policy': [],
      region: []
    };

    for (const [id, info] of Object.entries(tagRegistry)) {
      const g = info.group && grouped[info.group] ? info.group : 'market';
      const ko = info.ko || id;
      const en = info.en || id;
      const matches = !query ||
        id.toLowerCase().includes(query) ||
        ko.toLowerCase().includes(query) ||
        en.toLowerCase().includes(query);

      if (matches) {
        grouped[g].push({ id, ko, en, group: g });
      }
    }

    const hasAny = GROUP_ORDER.some(g => grouped[g].length > 0);
    if (!hasAny) {
      tagOptionsContainer.innerHTML = `<div class="tag-empty-search" style="padding:14px 0;font-size:12px;color:var(--muted)">'${escapeHtml(query)}' 검색 결과가 없습니다.</div>`;
      updateTagSelection();
      return;
    }

    tagOptionsContainer.innerHTML = GROUP_ORDER.map(g => {
      const items = grouped[g];
      if (!items || items.length === 0) return '';
      const chipsHtml = items.map(item => `
        <label class="tag-chip" data-tag-id="${escapeHtml(item.id)}">
          <input type="checkbox" name="post-tags" value="${escapeHtml(item.id)}" ${selectedTagIds.has(item.id) ? 'checked' : ''}>
          <span>${escapeHtml(item.ko)}</span>
        </label>
      `).join('');

      return `
        <div class="tag-group-section" data-group="${g}">
          <h4 class="tag-group-title">${GROUP_TITLES[g]}</h4>
          <div class="tag-options">${chipsHtml}</div>
        </div>
      `;
    }).join('');

    if (typeof tagOptionsContainer.querySelectorAll === 'function') {
      tagOptionsContainer.querySelectorAll('input[name="post-tags"]').forEach(cb => {
        cb.addEventListener('change', () => {
          if (cb.checked) {
            if (selectedTagIds.size < 5) {
              selectedTagIds.add(cb.value);
            } else {
              cb.checked = false;
            }
          } else {
            selectedTagIds.delete(cb.value);
          }
          updateTagSelection();
        });
      });
    }

    updateTagSelection();
  }

  function getSelectedTags() {
    return Array.from(selectedTagIds);
  }

  function setSelectedTags(tags = []) {
    selectedTagIds = new Set((Array.isArray(tags) ? tags : []).map(t => String(t).trim().toLowerCase()).filter(Boolean));
    if (tagOptionsContainer && typeof tagOptionsContainer.querySelectorAll === 'function') {
      tagOptionsContainer.querySelectorAll('input[name="post-tags"]').forEach(cb => {
        cb.checked = selectedTagIds.has(cb.value);
      });
    }
    updateTagSelection();
  }

  function updateTagSelection() {
    const count = selectedTagIds.size;
    if (tagsCount) tagsCount.textContent = `${count}/5`;

    if (tagOptionsContainer && typeof tagOptionsContainer.querySelectorAll === 'function') {
      tagOptionsContainer.querySelectorAll('input[name="post-tags"]').forEach(cb => {
        cb.checked = selectedTagIds.has(cb.value);
        if (!cb.checked) {
          cb.disabled = count >= 5;
        } else {
          cb.disabled = false;
        }
      });
    }

    renderSelectedTagsBadges(Array.from(selectedTagIds));
  }

  function renderSelectedTagsBadges(selectedIds) {
    if (!selectedTagsContainer || !selectedTagsList) return;
    if (!selectedIds || selectedIds.length === 0) {
      selectedTagsContainer.hidden = true;
      selectedTagsList.innerHTML = '';
      return;
    }

    selectedTagsContainer.hidden = false;
    selectedTagsList.innerHTML = selectedIds.map(id => {
      const info = tagRegistry[id];
      const label = info?.ko || id;
      return `
        <span class="selected-tag-badge">
          <span>${escapeHtml(label)}</span>
          <button type="button" class="selected-tag-remove" data-remove-tag="${escapeHtml(id)}" aria-label="${escapeHtml(label)} 선택 해제">×</button>
        </span>
      `;
    }).join('');

    selectedTagsList.querySelectorAll('[data-remove-tag]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tagId = btn.getAttribute('data-remove-tag');
        removeSelectedTag(tagId);
      });
    });
  }

  function removeSelectedTag(tagId) {
    selectedTagIds.delete(tagId);
    updateTagSelection();
  }

  function openCustomTagModal() {
    if (!customTagDialog) return;
    if (newTagKo) newTagKo.value = '';
    if (newTagEn) newTagEn.value = '';
    // No default group: a tag left on a preset group lands in the wrong place
    // (most custom tags once sat under 시장 that way), so one must be chosen.
    if (newTagGroup) newTagGroup.value = '';
    if (newTagIdPreview) newTagIdPreview.textContent = '-';
    if (customTagError) {
      customTagError.hidden = true;
      customTagError.textContent = '';
    }
    customTagDialog.hidden = false;
    setTimeout(() => newTagKo?.focus(), 50);
  }

  function closeCustomTagModal() {
    if (!customTagDialog) return;
    customTagDialog.hidden = true;
    openCustomTagBtn?.focus();
  }

  function updateNewTagSlugPreview() {
    if (!newTagEn || !newTagIdPreview) return;
    const slug = slugifyTag(newTagEn.value);
    newTagIdPreview.textContent = slug || '-';
  }

  function submitCustomTag(event, compositionEnded = false) {
    if (!newTagKo || !newTagEn || !newTagGroup) return;
    // Whether a syllable a Korean keyboard is still composing is already in
    // the field when the button is pressed depends on the platform. Taking
    // focus off the field ends the composition first, and the label is read on
    // the next turn, so what is stored is what was on screen.
    const active = document.activeElement;
    if (!compositionEnded && (active === newTagKo || active === newTagEn)) {
      active.blur();
      setTimeout(() => submitCustomTag(event, true), 0);
      return;
    }
    // The normalization the server stores: NFC, one space between words.
    const ko = newTagKo.value.normalize('NFC').replace(/\s+/g, ' ').trim();
    const en = newTagEn.value.normalize('NFC').replace(/\s+/g, ' ').trim();
    const group = newTagGroup.value;
    const slug = slugifyTag(en);

    function showErr(msg) {
      if (customTagError) {
        customTagError.hidden = false;
        customTagError.textContent = msg;
      }
    }

    if (!ko) return showErr('한국어 태그 이름을 입력하세요.');
    if (!en) return showErr('English 태그 이름을 입력하세요.');
    if (!GROUP_ORDER.includes(group)) return showErr('분류를 고르세요.');
    if (ko.length > 40) return showErr('한국어 태그 이름은 최대 40자까지 가능합니다.');
    if (en.length > 60) return showErr('English 태그 이름은 최대 60자까지 가능합니다.');
    if (/<[^>]*>/i.test(ko) || /<[^>]*>/i.test(en)) return showErr('태그 이름에 HTML 태그는 사용할 수 없습니다.');
    if (!slug) return showErr('English 이름에서 영문 슬러그를 생성할 수 없습니다.');
    if (slug.length < 2 || slug.length > 48) return showErr(`태그 ID 길이는 2~48자여야 합니다 (현재 ${slug.length}자).`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return showErr('태그 ID는 영문 소문자, 숫자, 하이픈만 사용할 수 있습니다.');

    // Duplicate checks
    if (tagRegistry[slug]) {
      return showErr(`이미 등록된 태그 ID입니다: '${slug}'`);
    }
    // Spacing is ignored, as on the server: 시장입문 is the existing 시장 입문.
    const labelKey = (label) => String(label).normalize('NFC').toLowerCase().replace(/\s+/g, '');
    const normKo = labelKey(ko);
    const normEn = labelKey(en);
    for (const [existingId, item] of Object.entries(tagRegistry)) {
      if (item.ko && labelKey(item.ko) === normKo) {
        return showErr(`동일한 한국어 태그가 이미 존재합니다: '${item.ko}' (${existingId}) · 띄어쓰기만 다른 이름도 같은 태그로 봅니다. 목록에서 골라 주세요.`);
      }
      if (item.en && labelKey(item.en) === normEn) {
        return showErr(`동일한 English 태그가 이미 존재합니다: '${item.en}' (${existingId}) · 띄어쓰기만 다른 이름도 같은 태그로 봅니다. 목록에서 골라 주세요.`);
      }
    }

    if (pendingCustomTags.length >= 5) {
      return showErr('한 번에 등록할 수 있는 새 태그는 최대 5개입니다.');
    }

    if (selectedTagIds.size >= 5) {
      return showErr('이미 5개의 태그가 선택되어 있습니다. 기존 태그를 하나 해제한 후 추가하세요.');
    }

    // Register into local state
    const newTagDef = { id: slug, ko, en, group };
    tagRegistry[slug] = { ko, en, group };
    pendingCustomTags.push(newTagDef);

    // Re-render and select
    if (tagSearchInput) tagSearchInput.value = '';
    renderTagSelector();
    selectedTagIds.add(slug);
    updateTagSelection();

    closeCustomTagModal();
  }

  function syncPairedReportDate() {
    const pair = pairedTranslationPost();
    if (!pair) {
      updatePublishState();
      return;
    }
    const pairDate = pairedReportDate(pair);
    if (!pairDate) {
      status.textContent = '선택한 번역 짝의 리포트 기준일을 확인할 수 없습니다.';
      updatePublishState();
      return;
    }
    date.value = pairDate;
    const pairTags = Array.isArray(pair.tags) ? pair.tags : [];
    setSelectedTags(pairTags);
    if (tagsStatus) {
      if (pairTags.length > 0) {
        const localizedNames = pairTags.map(t => tagRegistry[t]?.ko || t).join(', ');
        tagsStatus.textContent = `번역 짝의 주제 태그(${localizedNames})를 자동 반영했습니다.`;
      } else {
        tagsStatus.textContent = '번역 짝에 설정된 주제 태그가 없어 선택을 초기화했습니다.';
      }
    }
    if (translationSourceStatus) {
      translationSourceStatus.textContent = `번역 짝의 리포트 기준일 ${pairDate}을 자동 적용했습니다.`;
    }
    updatePublishState();
  }

  // A translation pair is the same report in the other language, so the list
  // offers only posts of the other language AND the same category. A Daily
  // and a Weekly dated the same day are different reports; pairing them once
  // broke hreflang for four pages (#126), and the server now rejects it too.
  //
  // A pair also holds one post per language (#126). A report that already has
  // its partner in this language is listed but cannot be chosen: on 2026-11-11
  // the 11-11 EN Daily was paired with the 11-10 KO Daily, which already had
  // its own EN edition, because the 11-11 KO Daily was not in the list yet.
  function populateTranslationSources() {
    if (!translationSource || !postLanguage) return;
    const ownLanguage = postLanguage.value === 'en' ? 'en' : 'ko';
    const targetLanguage = ownLanguage === 'en' ? 'ko' : 'en';
    const category = type?.value || '';
    const posts = window.RESEARCH_POSTS || [];
    const items = posts.filter(post => (
      normalizedLanguage(post) === targetLanguage && (!category || post?.type === category)
    ));
    const taken = new Set(posts.filter(post => normalizedLanguage(post) === ownLanguage).map(translationKey));
    const ownLabel = ownLanguage === 'en' ? 'English' : '한국어';
    const previous = translationSource.value;
    translationSource.innerHTML = `<option value="">연결하지 않음</option>${items.map(post => {
      const paired = taken.has(translationKey(post));
      return `<option value="${escapeHtml(translationKey(post))}"${paired ? ' disabled' : ''}>${escapeHtml(post.title || post.id)} · ${escapeHtml(post.reportDate || post.date || '')}${paired ? ` · 이미 ${ownLabel} 짝 있음` : ''}</option>`;
    }).join('')}`;
    translationSource.value = items.some(post => translationKey(post) === previous) && !taken.has(previous) ? previous : '';
    if (translationSourceStatus) {
      const targetLabel = targetLanguage === 'en' ? 'English' : '한국어';
      const categoryLabel = category ? `${labels[category] || category} ` : '';
      const takenCount = items.filter(post => taken.has(translationKey(post))).length;
      const takenNote = takenCount ? ` 이미 ${ownLabel} 짝이 있는 ${takenCount}개는 고를 수 없습니다.` : '';
      translationSourceStatus.textContent = items.length
        ? `${targetLabel} ${categoryLabel}게시물 ${items.length}개 중 번역 짝을 선택할 수 있습니다.${takenNote}`
        : `연결할 기존 ${targetLabel} ${categoryLabel}게시물이 없습니다. 연결 없이 게시할 수 있습니다.`;
    }
  }

  // The list above is read from /data/posts.js when the page opens. A report
  // published since then, in this tab or another, is missing from it until
  // the page is reloaded, so the list is read again whenever a report is
  // chosen. An empty or failed answer never replaces the list the page has.
  async function refreshResearchPosts() {
    try {
      const response = await fetch(`/data/posts.json?pairs=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const posts = await response.json();
      if (!Array.isArray(posts) || posts.length === 0) return;
      window.RESEARCH_POSTS = posts;
      populateTranslationSources();
    } catch (_) {}
  }

  function setLanguage(value) {
    if (!postLanguage || !['ko', 'en'].includes(value)) return;
    postLanguage.value = value;
    languageOptions.forEach(option => { option.checked = option.value === value; });
    populateTranslationSources();
  }

  function isPreviewHost(hostname) {
    return Boolean(hostname) && hostname !== 'snowshagal.com' && hostname !== 'admin.snowshagal.com';
  }

  async function loadAuth() {
    try {
      const res = await fetch('/api/auth/session');
      const data = await res.json().catch(() => ({}));
      if (data?.ok && data.authenticated) {
        csrfToken = data.csrfToken || '';
      }
    } catch (_) {}
  }
  loadAuth();

  function detectType(name, doc, text) {
    const allowedTypes = ['daily', 'weekly', 'research', 'basics', 'note'];
    const declaredType = doc.querySelector('meta[name="report-type"]')?.content?.trim().toLowerCase();
    if (allowedTypes.includes(declaredType)) return declaredType;

    const strongSignals = `${name} ${doc.title || ''}`;
    if (/시장\s*입문|시장\s*공부|경제\s*공부|주식\s*공부|market\s*basics|investing\s*basics|explainer/i.test(strongSignals)) return 'basics';
    if (/위클리|weekly/i.test(strongSignals)) return 'weekly';
    if (/주식리포트|데일리|daily(?:\s+market)?|kospi\s+daily/i.test(strongSignals)) return 'daily';
    if (/비정기|소버린|technology\s*&\s*policy|research\s+(?:report|brief|analysis)/i.test(strongSignals) || /^research(?:[-_\s]*(?:report|brief|analysis))?\.html?$/i.test(name)) return 'research';
    if (/투자\s*(?:노트|인사이트)|investment\s*(?:notes?|insights?)|끄적|essay|(?:^|[\s_.-])notes?(?=$|[\s_.-])/i.test(strongSignals)) return 'note';

    const bodySignals = text.slice(0, 4000);
    if (/시장\s*입문|시장\s*공부|경제\s*공부|주식\s*공부|market\s*basics|investing\s*basics|explainer/i.test(bodySignals)) return 'basics';
    if (/위클리|weekly/i.test(bodySignals)) return 'weekly';
    if (/주식리포트|데일리|daily\s+market|kospi\s+daily/i.test(bodySignals)) return 'daily';
    if (/비정기|소버린|technology\s*&\s*policy|research\s+(?:report|brief|analysis)/i.test(bodySignals)) return 'research';
    if (/투자\s*(?:노트|인사이트)|investment\s*(?:notes?|insights?)|끄적|essay|(?:^|[\s_.-])notes?(?=$|[\s_.-])/i.test(bodySignals)) return 'note';
    return '';
  }

  // The report date, from what the report says about itself first: its own
  // report-date meta, its article metadata, the date in its file name
  // (20261104_… as well as 2026-11-04_…), then a 발행/Published line. Only
  // after those is the first date in the title or the opening HTML taken, and
  // never one later than tomorrow: NO.25 was read as 2027-01-03, the new
  // Congress's opening day quoted in its description, and listed as a future post.
  function detectDate(name, doc, text, now) {
    const meta = doc.querySelector('meta[name="report-date"]')?.content?.trim();
    if (meta && /^\d{4}-\d{2}-\d{2}$/.test(meta)) return meta;
    const latest = new Date((now || new Date()).getTime() + 36 * 3600 * 1000).toISOString().slice(0, 10);
    const declared = [doc.querySelector('meta[property="article:published_time"]')?.content || ''];
    Array.from(doc.querySelectorAll?.('script[type="application/ld+json"]') || []).forEach(script => {
      const published = /"datePublished"\s*:\s*"([^"]+)"/.exec(script.textContent || '');
      if (published) declared.push(published[1]);
    });
    for (const value of declared) {
      const iso = /^(20\d{2})-(\d{2})-(\d{2})/.exec(value.trim());
      const found = iso && formatDate(iso[1], iso[2], iso[3]);
      if (found && found <= latest) return found;
    }
    const compact = /(?:^|\D)(20\d{2})(\d{2})(\d{2})(?!\d)/.exec(name);
    if (compact) {
      const found = formatDate(compact[1], compact[2], compact[3]);
      if (found && found <= latest) return found;
    }
    // A byline as the reports write it — "발행 2026.11.04", "Published Nov. 4,
    // 2026" — and not prose such as "published June 10, 2026" or "국채 발행 2026년".
    const issued = /(?:발행일?|게시일?)\s*[:：]?\s*(20\d{2}\.\s?\d{1,2}\.\s?\d{1,2})|\b(?:Published|Issued):?\s+([A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s*20\d{2})/.exec(doc.body?.textContent || '');
    const sources = [name, ...(issued ? [issued[1] || issued[2]] : []), doc.title || '', text.slice(0, 5000)];
    return firstDate(sources, latest);
  }

  function formatDate(year, month, day) {
    const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (parsed.getUTCFullYear() !== Number(year) || parsed.getUTCMonth() + 1 !== Number(month) || parsed.getUTCDate() !== Number(day)) return '';
    return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  }

  function firstDate(sources, latest) {
    const months = {
      january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4,
      may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8,
      september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11,
      december: 12, dec: 12
    };
    const readings = [
      [/(20\d{2})[.\-_\/년\s]+(\d{1,2})[.\-_\/월\s]+(\d{1,2})/g, m => formatDate(m[1], m[2], m[3])],
      [/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(20\d{2})\b/gi, m => formatDate(m[3], months[m[1].toLowerCase()], m[2])],
      [/\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?\s*,?\s*(20\d{2})\b/gi, m => formatDate(m[3], months[m[2].toLowerCase()], m[1])]
    ];
    for (const s of sources) {
      for (const [pattern, read] of readings) {
        for (const m of s.matchAll(pattern)) {
          const found = read(m);
          if (found && found <= latest) return found;
        }
      }
    }
    return '';
  }

  function cleanTitle(s) {
    if (!s) return '';
    return s.replace(/\u2060/g, '').replace(/\s*[|·｜]\s*(market research|daily market report|weekly).*$/i,'').replace(/_커버통합|\.html?$/gi,'').replace(/_/g,' ').trim();
  }

  // Two things put a cover's second row on its own line, and neither leaves
  // anything behind in textContent: a <br>, and a child the cover's own
  // stylesheet turns into a block. Read straight off the element, a title set
  // on two rows arrives with the rows run together — "붙잡힌 시장가라앉은 지수".
  //
  // Only the pairs below are read as rows. Each is display:block in the
  // stylesheet of every report that uses it: `.cover-title i` and `.cv-one i`
  // are display:block with font-style:normal, so the italic is a row and not
  // emphasis, and `.cvtitle span` is display:block. This is deliberately a
  // list and not a rule about elements — the gloss in "고도 (高度)를 기다리며"
  // is a span inside .cover-title, and it is inline, so it stays as it reads.
  //
  // The later covers add three: `.cv-title` sets its title as `span.l1` and
  // `span.l2`, `.dcv-h1` as `span.dcv-line`, and `.dcv-ol` sets the Daily
  // one-liner as `<i>` rows, each display:block in the report's stylesheet.
  // Only direct children count, so `<em>자</em>가` inside `span.l2` — an
  // inline-block accent on part of one word — still reads "자가".
  //
  // A title also reads as rows wherever the report's own stylesheet says so
  // (blockSelectors below): the covers from late October stack `.l1`/`.l2`/`.l3`
  // in a plain `.cover h1`, or add a `.h1b` deck line, and declare each one
  // display:block. A class the stylesheet does not make a block stays inline.
  const COVER_ROWS = [
    ['.cover-title', 'i'],
    ['.cover-oneline', 'i'],
    ['.cover-idx', 'i'],
    ['.cv-one', 'i'],
    ['.cvtitle', 'span'],
    ['.cv-title', 'span'],
    ['.dcv-h1', 'span'],
    ['.dcv-ol', 'i']
  ];

  // The selectors a report's own stylesheet sets display:block, read from
  // its <style> blocks: `.cover h1 .l1{display:block}`, `.h1b{…display:
  // block…}`, `h1>span{display:block}`. Only tags, classes and the
  // descendant and child combinators are kept; a pseudo-element
  // (`.x::before`), a state (`.x:hover`) or a sibling selector is not
  // something a title's own elements can be checked against here.
  function blockSelectors(doc) {
    const css = Array.from(doc?.querySelectorAll?.('style') || [])
      .map(style => style.textContent || '').join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = new Set();
    const rule = /([^{}]+)\{([^{}]*)\}/g;
    let found;
    while ((found = rule.exec(css))) {
      if (!/(^|;)\s*display\s*:\s*block\s*(!important\s*)?(;|$)/i.test(found[2].trim())) continue;
      found[1].split(',').map(selector => selector.trim().replace(/\s+/g, ' '))
        .filter(selector => /^[\w.-][\w.\s>-]*$/.test(selector) && !selector.endsWith('>'))
        .forEach(selector => selectors.add(selector));
    }
    return Array.from(selectors);
  }

  // Where, under `element`, each element one of `selectors` matches sits, as a
  // path of child indexes. It is matched in the document so a selector that
  // names the title's ancestors still applies, and read back on a copy.
  // Innermost first, so a row inside a row is spaced before its parent.
  function blockRowPaths(element, selectors) {
    const paths = [];
    const isRow = node => selectors.some(selector => {
      try { return node.matches(selector); } catch (_) { return false; }
    });
    const visit = (node, path) => {
      Array.from(node.childNodes || []).forEach((child, index) => {
        if (child.nodeType !== 1) return;
        const at = path.concat(index);
        visit(child, at);
        if (typeof child.matches === 'function' && isRow(child)) paths.push(at);
      });
    };
    visit(element, []);
    return paths;
  }

  function brokenLineText(element, { blocks = null } = {}) {
    if (!element) return '';
    const rows = blocks?.length ? blockRowPaths(element, blocks) : [];
    const clone = element.cloneNode ? element.cloneNode(true) : null;
    if (!clone || typeof clone.querySelectorAll !== 'function') return element.textContent || '';
    clone.querySelectorAll('br').forEach(br => { br.replaceWith(' '); });
    rows.forEach(path => {
      const row = path.reduce((node, index) => node?.childNodes?.[index], clone);
      if (row) row.replaceWith(` ${row.textContent} `);
    });
    if (typeof clone.matches === 'function') {
      const pair = COVER_ROWS.find(([parent]) => clone.matches(parent));
      // Direct children only, and only the one tag this cover family uses for
      // its rows. Anything else inside the title is left exactly as it is.
      if (pair) {
        Array.from(clone.children || []).forEach(child => {
          if (String(child.tagName || '').toLowerCase() === pair[1]) {
            child.replaceWith(` ${child.textContent} `);
          }
        });
      }
    }
    return clone.textContent || '';
  }

  function detectTitle(name, doc) {
    const meta = doc.querySelector('meta[name="report-title"]')?.content?.replace(/\u2060/g, '').trim();
    if (meta) return meta;
    const blocks = blockSelectors(doc);
    const candidates = [
      doc.querySelector('.cv-h1'),
      // The Daily cover's title. The page below it has an h1 of its own, so
      // the cover is named rather than left to "the first h1".
      doc.querySelector('.dcv-h1'),
      doc.querySelector('.cv-title'),
      doc.querySelector('.cover-title'),
      doc.querySelector('.cover-frame .cover-copy h1, .cover-frame .cover-copy h2, .cover-frame h1, .cover-frame h2'),
      doc.querySelector('.mag-cover h1, .mag-cover .cv-h1, .mag-cover .cv-title'),
      doc.querySelector('.cover-screen h1, .cover-page h1, .report-cover h1, .cover h1, .opener h1'),
      doc.querySelector('h1'),
      doc.querySelector('.title')
    ]
      // A class named for the title can also be the box around it: the
      // 2026-11-01 cover's `div.cv-title` holds a kicker, the h1, a subtitle
      // and a table of figures. A box that is not a heading but holds an h1
      // gives that h1.
      .map(node => (node && !/^h[1-6]$/i.test(node.tagName || '') && node.querySelector?.('h1')) || node)
      .map(node => cleanTitle(brokenLineText(node, { blocks })))
      .concat(cleanTitle(doc.title || ''))
      .filter(Boolean);
    if (candidates.length) return candidates[0].replace(/\s+/g,' ');
    return cleanTitle(name);
  }

  function detectSubtitle(doc) {
    const meta = doc.querySelector('meta[name="report-subtitle"]')?.content?.trim();
    if (meta) return meta;
    const node = doc.querySelector('.subtitle,.cover-subtitle,[class*="subtitle"]');
    return node ? brokenLineText(node).replace(/\s+/g,' ').trim().slice(0,120) : '';
  }

  // Description, summary and one-liner are three different fields, each read
  // only from a place the report marks as that field. Nothing is inferred
  // from the title or the body, and every reading says where it came from so
  // the publish form can show it before anything is sent.

  // The report's own description for search and sharing. The category
  // sentences the publisher used to fill in by itself are not descriptions;
  // one found in a report is set aside and the field stays empty.
  function readDescription(doc) {
    const meta = doc?.querySelector('meta[name="description"]');
    const value = String(meta?.content || '').trim();
    if (!value) return { text: '', source: 'none' };
    if (window.REPORT_METADATA.isCategoryBoilerplate(value)) return { text: '', source: 'rejected-boilerplate' };
    return { text: value, source: 'meta-description' };
  }

  // The report's own search title: its <title>, without the brand the site
  // adds back. A <title> that only repeats the headline is not a title of its
  // own — the category rule then writes one — so the field stays empty.
  function readSeoTitle(doc, editorialTitle) {
    const rules = window.REPORT_METADATA;
    const text = rules.seoTitleText(doc?.querySelector('title')?.textContent);
    if (!text) return { text: '', source: 'none' };
    // A <title> that is the headline plus the brand or series label is kept,
    // so the page title reads "headline | Snowshagal" like every other one
    // since 2026-11-12, not the dated category rule.
    if (text === rules.normalizeMetadataText(editorialTitle)) return { text, source: 'same-as-title' };
    return { text, source: 'report-title' };
  }

  // The image the report names for sharing, by file name only: the file
  // itself is on the editor's computer, not at that address yet.
  function declaredShareImageName(doc) {
    const content = String(doc?.querySelector('meta[property="og:image"]')?.content || '').trim();
    if (!content) return '';
    try {
      const path = new URL(content, PUBLIC_ORIGIN).pathname;
      if (path.startsWith('/covers/share/') || path === '/assets/social/snowshagal-home.jpg') return '';
      return decodeURIComponent(path.split('/').pop() || '');
    } catch (_) {
      return '';
    }
  }

  function summaryText(value) {
    // A declared summary can still be written across lines in the attribute,
    // and it travels into a search result on one, so it is collapsed too.
    // The zero-width characters a cover keeps around its middle dots as break
    // hints are dropped the same way the one-liner drops them.
    return String(value || '')
      .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);
  }

  // A summary is the report's own short account of itself. `.cover-oneline`
  // is not read here: it is the old covers' one-liner, a takeaway.
  function readSummary(doc, reportType) {
    const declared = summaryText(doc?.querySelector('meta[name="report-summary"]')?.content);
    if (declared) return { text: declared, source: 'report-summary' };
    const marked = doc?.querySelector('[data-report-summary]');
    if (marked) {
      // The attribute either carries the summary or just marks the element.
      const text = summaryText(marked.getAttribute?.('data-report-summary')) || summaryText(brokenLineText(marked));
      if (text) return { text, source: 'data-report-summary' };
    }
    // The Daily's own one-sentence account of the session sits in its hero,
    // as a div.quote or a p.quote. Other reports use .quote for quotations,
    // and none of them sits in a hero; both limits hold regardless.
    if (reportType === 'daily') {
      const text = summaryText(brokenLineText(doc?.querySelector('section.hero .quote')));
      if (text) return { text, source: 'daily-hero-quote' };
    }
    for (const selector of ['.opener .stand', '.cover-summary', '.cover-description']) {
      // Covers set these across rows exactly as they set a title, so the rows
      // are read apart rather than run together.
      const text = summaryText(brokenLineText(doc?.querySelector(selector)));
      if (text) return { text, source: 'legacy-marker', selector };
    }
    return { text: '', source: 'none' };
  }

  function detectSummary(doc, reportType) {
    return readSummary(doc, reportType).text;
  }

  // The TODAY one-liner is a sentence the report marks as such, not a summary
  // of it. Nothing here guesses: the title, the description and the opening
  // sentence are all off limits, so a report with no marked line simply has no
  // one-liner and the homepage hides that row rather than showing words the
  // editor never chose.
  function normalizeTakeaway(value) {
    return String(value || '')
      // Zero-width characters sit inside the cover copy as break hints.
      .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_TAKEAWAY_LENGTH);
  }

  // A cover can set its line across two rows with <br>, the same way it sets a
  // title, so the line is read the same way and then held to its own length.
  function elementTakeaway(element) {
    return normalizeTakeaway(brokenLineText(element));
  }

  function readTakeaway(doc) {
    const declared = normalizeTakeaway(doc?.querySelector('meta[name="report-takeaway"]')?.content);
    if (declared) return { text: declared, source: 'report-takeaway' };
    const marked = doc?.querySelector('[data-report-takeaway]');
    if (marked) {
      // The attribute either carries the line or just marks the element.
      const text = normalizeTakeaway(marked.getAttribute?.('data-report-takeaway')) || elementTakeaway(marked);
      if (text) return { text, source: 'data-report-takeaway' };
    }
    // Where the covers put it. The Daily cover since 2026-09-09 labels the
    // line and sets it as .dcv-one .oc; the first September covers set it as
    // .dcv-one .dcv-ol, one <i> row per line. Editorial Ledger v2 gave it its
    // own field under an ONE LINE TODAY label; the older covers wrote it
    // beside the scroll nudge, and those reports are still published.
    for (const [selector, source] of [
      ['.dcv-one .oc', 'dcv-one-oc'],
      ['.dcv-one .dcv-ol', 'dcv-ol'],
      ['.cv-line', 'legacy-marker'],
      ['.cover-hint .cv-one', 'legacy-marker'],
      ['.cover-oneline', 'legacy-marker']
    ]) {
      const text = elementTakeaway(doc?.querySelector(selector));
      if (text) return { text, source, selector };
    }
    return { text: '', source: 'none' };
  }

  function detectTakeaway(doc) {
    return readTakeaway(doc).text;
  }

  // Where each field was read, as the publish form names it.
  const SOURCE_LABELS = {
    seoTitle: {
      'report-title': '출처 · 리포트 <title> (끝의 브랜드 표기는 사이트가 붙입니다)',
      'same-as-title': '출처 · 리포트 <title> (제목과 같습니다 · 끝의 브랜드·시리즈 표기는 빼고 사이트가 "| Snowshagal"을 붙입니다)',
      none: '출처 없음 · 비워 두면 사이트 규칙으로 만듭니다',
      manual: '직접 입력'
    },
    description: {
      'meta-description': '출처 · 리포트 meta description',
      'rejected-boilerplate': '출처 없음 · 리포트의 meta description이 카테고리 기본 문장이라 제외했습니다',
      none: '출처 없음 · 비워 두면 설명 없이 게시됩니다',
      manual: '직접 입력'
    },
    summary: {
      'report-summary': '출처 · report-summary 메타',
      'data-report-summary': '출처 · data-report-summary',
      'daily-hero-quote': '출처 · Daily 상단 요약 문장 (section.hero .quote)',
      'legacy-marker': '출처 · 표지 요약',
      none: '출처 없음 · 비워 두면 요약 없이 게시됩니다',
      manual: '직접 입력'
    },
    takeaway: {
      'report-takeaway': 'report-takeaway 메타',
      'data-report-takeaway': 'data-report-takeaway',
      'dcv-one-oc': '표지 .dcv-one .oc',
      'dcv-ol': '표지 .dcv-one .dcv-ol',
      'legacy-marker': '표지'
    }
  };

  function sourceLabel(field, reading) {
    const label = SOURCE_LABELS[field][reading?.source] || '';
    return reading?.selector && reading.source === 'legacy-marker' ? `${label} (${reading.selector})` : label;
  }

  function renderSourceLabels() {
    for (const [node, field, reading] of [[seoTitleSource, 'seoTitle', seoTitleReading], [descriptionSource, 'description', descriptionReading], [summarySource, 'summary', summaryReading]]) {
      if (!node) continue;
      node.textContent = reading ? sourceLabel(field, reading) : '';
      node.hidden = !reading;
    }
  }

  // Read-only: there is no box to fill in here. The Daily carries the line, or
  // the homepage hides the row.
  function renderTakeawayStatus() {
    if (!takeawayStatus) return;
    if (!selectedHtmlDocument || type.value !== 'daily') {
      takeawayStatus.textContent = '';
      takeawayStatus.hidden = true;
      return;
    }
    takeawayStatus.hidden = false;
    takeawayStatus.textContent = detectedTakeaway
      ? `TODAY 한 줄 자동 감지 · "${detectedTakeaway}" · ${sourceLabel('takeaway', takeawayReading)}`
      : 'TODAY 한 줄 감지 없음 · 홈페이지에서는 한 줄이 숨겨집니다.';
  }

  function safeFilename(original) {
    return original.replace(/[\\/:*?"<>|]/g,'-').replace(/\s+/g,' ').trim();
  }

  // Only Research, Note and Basics take a search title of their own; the
  // field keeps its value while it is switched off, in case the category
  // changes back, and is not sent.
  function renderSeoTitleField() {
    if (!seoTitleInput) return;
    const accepts = !type.value || window.REPORT_METADATA.acceptsSeoTitle(type.value);
    seoTitleInput.disabled = !accepts;
    if (seoTitleHint) seoTitleHint.textContent = accepts ? defaultSeoTitleHint : marketSeoTitleHint;
  }

  function revokeShareImagePreview() {
    if (!shareImagePreviewUrl) return;
    URL.revokeObjectURL(shareImagePreviewUrl);
    shareImagePreviewUrl = '';
  }

  function resetShareImage() {
    shareImageVersion += 1;
    shareImagePending = false;
    selectedShareImage = null;
    revokeShareImagePreview();
    if (shareImageInput) shareImageInput.value = '';
    if (shareImagePreview) {
      shareImagePreview.hidden = true;
      shareImagePreview.removeAttribute('src');
    }
    if (shareImageInfo) shareImageInfo.textContent = defaultShareImageInfo;
  }

  async function chooseShareImage(file) {
    const version = ++shareImageVersion;
    selectedShareImage = null;
    revokeShareImagePreview();
    shareImagePreview.hidden = true;
    shareImagePreview.removeAttribute('src');
    if (!file) {
      shareImagePending = false;
      shareImageInfo.textContent = defaultShareImageInfo;
      updatePublishState();
      return;
    }
    const error = validateCover(file, '공유 이미지');
    if (error) {
      shareImagePending = false;
      shareImageInput.value = '';
      shareImageInfo.textContent = error;
      updatePublishState();
      return;
    }
    shareImagePending = true;
    shareImageInfo.textContent = '공유 이미지를 확인하는 중…';
    updatePublishState();
    try {
      const prepared = await window.SHARE_CARD.prepareShareImage(file);
      if (version !== shareImageVersion) return;
      selectedShareImage = prepared;
      shareImagePreviewUrl = URL.createObjectURL(prepared.blob);
      shareImagePreview.src = shareImagePreviewUrl;
      shareImagePreview.hidden = false;
      shareImageInfo.textContent = prepared.blob === file
        ? `${file.name} · 1200×630 JPEG · 그대로 사용합니다.`
        : `${file.name} · 원본 ${prepared.width}×${prepared.height} → 1200×630 JPEG로 맞춥니다${prepared.cropped ? ' · 비율이 달라 가장자리가 잘립니다' : ''}.`;
    } catch (_) {
      if (version !== shareImageVersion) return;
      shareImageInput.value = '';
      shareImageInfo.textContent = '이미지를 읽을 수 없습니다. 다른 파일을 선택해 주세요.';
    } finally {
      if (version === shareImageVersion) {
        shareImagePending = false;
        updatePublishState();
      }
    }
  }

  function validateCover(file, label = '대표 커버 이미지') {
    if (!file) return '';
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    const allowed = {
      'image/jpeg': ['jpg', 'jpeg'],
      'image/png': ['png'],
      'image/webp': ['webp']
    };
    if (!allowed[file.type]?.includes(extension)) return 'JPG, PNG, WebP 이미지만 선택할 수 있습니다.';
    if (file.size > 4 * 1024 * 1024) return `${label}는 4MB 이하여야 합니다.`;
    return '';
  }

  function setCategory(value, source = '') {
    type.value = value;
    categoryOptions.forEach(option => { option.checked = option.value === value; });
    // The category never writes into the description or the summary: what the
    // report carried, or what the editor typed, stays as it is.
    populateTranslationSources();
    if (categoryStatus) {
      if (source === 'auto' && value) categoryStatus.textContent = `자동 인식: ${labels[value]} · 필요하면 직접 변경하세요.`;
      else if (source === 'manual' && value) categoryStatus.textContent = `직접 선택: ${labels[value]}`;
      else if (source === 'auto') categoryStatus.textContent = '카테고리를 자동으로 판단하지 못했습니다. 직접 선택해 주세요.';
    }
    // Switching away from Daily withdraws the one-liner along with it.
    renderTakeawayStatus();
    renderSeoTitleField();
    updatePublishState();
  }

  function formatFileSize(bytes) {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  function revokeCoverPreviewUrl() {
    if (!coverPreviewUrl) return;
    URL.revokeObjectURL(coverPreviewUrl);
    coverPreviewUrl = '';
  }

  function resetCoverPreview(message = '대표 커버를 선택하면 홈페이지에서 보이는 영역을 확인할 수 있습니다.', invalidateDecode = true) {
    if (invalidateDecode) {
      coverDecodeVersion += 1;
      coverDecodePending = false;
      selectedCover = null;
    }
    revokeCoverPreviewUrl();
    coverPreviewImage?.removeAttribute('src');
    if (coverPreviewImage) coverPreviewImage.hidden = true;
    if (coverPreviewEmpty) {
      coverPreviewEmpty.textContent = message;
      coverPreviewEmpty.hidden = false;
    }
    if (coverPreviewMeta) coverPreviewMeta.hidden = true;
    if (coverPreviewName) coverPreviewName.textContent = '';
    if (coverPreviewDimensions) coverPreviewDimensions.textContent = '';
    if (coverPreviewSize) coverPreviewSize.textContent = '';
    if (coverPreviewNote) coverPreviewNote.textContent = defaultCoverPreviewNote;
    updatePublishState();
  }

  function showCoverPreview(file, reportVersion = reportSelectionVersion) {
    if (reportVersion !== reportSelectionVersion) return;
    const decodeVersion = ++coverDecodeVersion;
    selectedCover = null;
    coverDecodePending = Boolean(file && coverPreviewImage);
    resetCoverPreview(undefined, false);
    if (!file || !coverPreviewImage) {
      coverDecodePending = false;
      updatePublishState();
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    coverPreviewUrl = objectUrl;
    coverPreviewName.textContent = file.name;
    coverPreviewDimensions.textContent = '확인 중…';
    coverPreviewSize.textContent = formatFileSize(file.size);
    coverPreviewNote.textContent = '커버 이미지 확인 중…';
    coverPreviewMeta.hidden = false;
    coverPreviewImage.onload = () => {
      if (decodeVersion !== coverDecodeVersion || reportVersion !== reportSelectionVersion || coverPreviewUrl !== objectUrl) return;
      selectedCover = file;
      coverDecodePending = false;
      coverPreviewDimensions.textContent = `${coverPreviewImage.naturalWidth} × ${coverPreviewImage.naturalHeight}px`;
      coverPreviewNote.textContent = '선택한 커버가 홈페이지에 사용됩니다.';
      updatePublishState();
    };
    coverPreviewImage.onerror = () => {
      if (decodeVersion !== coverDecodeVersion || reportVersion !== reportSelectionVersion || coverPreviewUrl !== objectUrl) return;
      selectedCover = null;
      coverDecodePending = false;
      coverInput.value = '';
      coverInfo.textContent = '이미지를 읽을 수 없습니다. 다른 JPG, PNG 또는 WebP 파일을 선택해 주세요.';
      resetCoverPreview(undefined, false);
    };
    coverPreviewImage.src = objectUrl;
    coverPreviewImage.hidden = false;
    coverPreviewEmpty.hidden = true;
  }

  function setCoverPreviewMode(mode) {
    if (!coverModeLabels[mode] || !coverPreviewCanvas) return;
    coverPreviewCanvas.dataset.coverMode = mode;
    coverPreviewCaption.textContent = `홈페이지 커버 표시 영역 · ${coverModeLabels[mode]}`;
    coverPreviewModes.forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.coverPreviewMode === mode));
    });
  }

  function resetPreview() {
    const old = previewWrap.querySelector('iframe');
    if (old?.dataset.url) URL.revokeObjectURL(old.dataset.url);
    previewWrap.innerHTML = '<div class="preview-empty">파일을 넣으면 이곳에 원본 리포트가 표시됩니다.</div>';
  }

  function updatePublishState() {
    const ready = selectedFile && type.value && /^\d{4}-\d{2}-\d{2}$/.test(date.value) && title.value.trim() && filename.value.trim();
    publishBtn.disabled = publishing || generatingCover || coverDecodePending || shareImagePending || !ready;
    if (generateCoverBtn) generateCoverBtn.disabled = generatingCover || coverDecodePending || !selectedFile || !selectedHtmlText || !selectedHtmlDocument;
  }

  async function generateCover() {
    if (generatingCover || !selectedHtmlText || !selectedHtmlDocument || !window.MARKET_COVER_GENERATOR) return;
    const generationVersion = ++coverGenerationVersion;
    const generationReportVersion = reportSelectionVersion;
    generatingCover = true;
    updatePublishState();
    generateCoverBtn.textContent = '커버 생성 중…';
    coverGeneratorStatus.classList.remove('warn');
    coverGeneratorStatus.textContent = 'HTML 첫 화면을 분석하고 커버 이미지를 만들고 있습니다.';
    try {
      const result = await window.MARKET_COVER_GENERATOR.generate({
        html: selectedHtmlText,
        adminKey: csrfToken,
        template: {
          category: labels[type.value] || '리포트',
          date: date.value,
          title: title.value.trim(),
          metaSummary: detectSummary(selectedHtmlDocument, type.value),
          summary: postSummary.value.trim(),
          description: description.value.trim()
        }
      });
      if (generationVersion !== coverGenerationVersion || generationReportVersion !== reportSelectionVersion) return;
      coverInput.value = '';
      coverInfo.textContent = `${result.file.name} · ${(result.file.size / 1024).toFixed(1)} KB`;
      showCoverPreview(result.file, generationReportVersion);
      // A template is never a quiet success: it says what was tried and why the
      // capture did not happen, in the warning colour.
      const attempted = result.attemptedMode === 'first-screen'
        ? '첫 화면 480×720'
        : result.attemptedSelector;
      // A capture far from 2:3 is a success that still needs a look: it says
      // so in the warning colour (Insight NO.56 went out with its whole
      // opening shrunk into the cover on 2026-12-04).
      const ratioWarning = result.method === 'template' ? '' : String(result.ratioWarning || '');
      if (result.method === 'template' || ratioWarning) coverGeneratorStatus.classList.add('warn');
      else coverGeneratorStatus.classList.remove('warn');
      coverGeneratorStatus.textContent = result.method === 'template'
        ? `표지 캡처 실패 · 표준 템플릿 커버로 대신 만들었습니다${attempted ? ` · 시도: ${attempted}` : ''}${result.captureError ? ` · 이유: ${result.captureError}` : ''}. 다시 시도하거나 수동 커버를 올려 주세요.`
        : `브라우저 렌더링으로 커버를 생성했습니다${result.mode === 'first-screen' ? ' · 첫 화면 480×720' : (result.selector ? ` · ${result.selector}` : '')}.${ratioWarning ? ` ${ratioWarning}` : ''}`;
      if (result.method === 'template' && result.captureError) console.warn('cover capture fallback:', result.captureError);
    } catch (error) {
      if (generationVersion !== coverGenerationVersion || generationReportVersion !== reportSelectionVersion) return;
      coverDecodeVersion += 1;
      coverDecodePending = false;
      const reason = String(error?.message || '').trim();
      const detail = [error?.code, error?.status ? `HTTP ${error.status}` : ''].filter(Boolean).join(' · ');
      coverGeneratorStatus.classList.add('warn');
      coverGeneratorStatus.textContent = `커버 자동 생성에 실패했습니다${reason ? ` · ${reason}` : ''}${detail ? ` (${detail})` : ''}. 수동 커버를 업로드하거나 다시 시도해 주세요.`;
    } finally {
      if (generationVersion !== coverGenerationVersion || generationReportVersion !== reportSelectionVersion) return;
      generatingCover = false;
      generateCoverBtn.textContent = 'HTML에서 커버 자동 생성';
      updatePublishState();
    }
  }

  function showOverlay(titleText, bodyText, detailText = '') {
    if (!overlay) return;
    overlay.classList.add('on');
    overlay.classList.remove('done', 'error');
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlayTitle.textContent = titleText;
    overlayText.textContent = bodyText;
    overlayDetail.textContent = detailText;
    if (overlayErrorActions) overlayErrorActions.hidden = true;
    overlayLinks.hidden = true;
  }

  function showPublishError(message, { authentication = false } = {}) {
    if (!overlay) return;
    overlay.classList.add('on', 'error');
    overlay.classList.remove('done');
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-live', 'assertive');
    overlayTitle.textContent = '게시되지 않았습니다.';
    overlayText.textContent = message;
    overlayDetail.textContent = authentication
      ? '관리자 로그인 세션이 만료되었거나 권한이 없습니다. 다시 로그인한 후 시도해 주세요.'
      : '입력한 리포트와 게시 정보는 유지했습니다. 안내를 확인한 후 다시 시도해 주세요.';
    overlayLinks.hidden = true;
    if (overlayErrorActions) overlayErrorActions.hidden = false;
    if (overlayErrorClose) overlayErrorClose.textContent = authentication ? '로그인 확인' : '확인';
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function waitForDeployment(postId, reportUrl, postType, registered, language, linkWarnings = []) {
    const categoryPath = language === 'en'
      ? `/en/?category=${encodeURIComponent(postType)}`
      : `/?category=${encodeURIComponent(postType)}`;
    const categoryUrl = `${PUBLIC_ORIGIN}${categoryPath}`;
    homeLink.href = categoryUrl;
    reportLink.href = reportUrl ? new URL(reportUrl, PUBLIC_ORIGIN).href : '#';
    overlayTitle.textContent = '홈페이지 반영 중';
    overlayText.textContent = 'GitHub 게시가 끝났습니다. Cloudflare가 새 버전을 배포하고 있습니다.';
    const warnings = new Set(linkWarnings.map(warning => warning.check));
    const warningLabels = [
      ['links.broken-report', '목적지를 찾을 수 없는 리포트 링크'],
      ['links.redirected-report', '이전 주소를 거치는 링크'],
      ['links.korean-edition', '영문 글의 국문 링크'],
      ['links.korean-hub', '영문 글의 국문 허브 링크'],
      ['links.pending-report', '발행 예정 문서 링크'],
      ['hreflang.review-pair', '번역 짝 후보']
    ].filter(([check]) => warnings.has(check)).map(([, label]) => label);
    const detail = `홈페이지 등록일 ${registered}${warningLabels.length ? ` · 검토 필요 (${linkWarnings.length}건) ${warningLabels.join(', ')}` : ''}`;
    if (linkWarnings.length) console.warn('게시 리포트 링크 검토', linkWarnings);
    overlayDetail.textContent = `${detail} · 새 배포 확인 중`;

    for (let attempt = 1; attempt <= 40; attempt++) {
      try {
        const res = await fetch(`/data/posts.json?deploycheck=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const posts = await res.json();
          if (Array.isArray(posts) && posts.some(p => p.id === postId)) {
            overlay.classList.add('done');
            overlayTitle.textContent = '홈페이지 반영 완료';
            overlayText.textContent = `${labels[postType] || '리포트'} 목록에 새 글이 등록됐습니다. 다음 리포트를 계속 등록하거나 게시된 화면을 확인할 수 있습니다.`;
            overlayDetail.textContent = detail;
            overlayLinks.hidden = false;
            return;
          }
        }
      } catch (_) {}

      if (attempt % 4 === 0) {
        overlayDetail.textContent = `${detail} · Cloudflare 배포 확인 중…`;
      }
      await sleep(2500);
    }

    overlayTitle.textContent = '게시는 완료됐습니다';
    overlayText.textContent = 'Cloudflare 반영 확인이 예상보다 늦어지고 있습니다. 게시 자체는 완료됐습니다. 다음 리포트를 계속 등록하거나 게시된 화면을 확인할 수 있습니다.';
    overlayDetail.textContent = detail;
    overlayLinks.hidden = false;
  }

  async function parseFile(file) {
    if (!file || !/\.html?$/i.test(file.name)) {
      status.textContent = 'HTML 파일만 선택할 수 있습니다.';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      status.textContent = '현재 게시기는 5MB 이하 HTML 파일만 지원합니다.';
      return;
    }
    const reportVersion = ++reportSelectionVersion;
    const refreshingPosts = refreshResearchPosts();
    coverGenerationVersion += 1;
    generatingCover = false;
    generateCoverBtn.textContent = 'HTML에서 커버 자동 생성';
    coverGeneratorStatus.classList.remove('warn');
    coverGeneratorStatus.textContent = defaultCoverGeneratorStatus;
    coverInput.value = '';
    coverInfo.textContent = defaultCoverInfo;
    resetCoverPreview();
    resetShareImage();
    selectedFile = file;
    selectedHtmlText = '';
    selectedHtmlDocument = null;
    detectedTakeaway = '';
    takeawayReading = null;
    descriptionReading = null;
    summaryReading = null;
    seoTitleReading = null;
    if (shareImageHint) shareImageHint.hidden = true;
    renderTakeawayStatus();
    renderSourceLabels();
    registeredDate.value = '게시 시 자동 기록';
    status.textContent = 'HTML을 분석하는 중…';
    const text = await file.text();
    if (reportVersion !== reportSelectionVersion) return;
    const doc = new DOMParser().parseFromString(text, 'text/html');
    selectedHtmlText = text;
    selectedHtmlDocument = doc;
    const detectedType = detectType(file.name, doc, text);
    const detectedDate = detectDate(file.name, doc, text);
    const detectedTitle = detectTitle(file.name, doc);
    const detectedSubtitle = detectSubtitle(doc);
    seoTitleReading = readSeoTitle(doc, detectedTitle);
    descriptionReading = readDescription(doc);
    summaryReading = readSummary(doc, detectedType);
    takeawayReading = readTakeaway(doc);
    detectedTakeaway = takeawayReading.text;

    setCategory(detectedType, 'auto');
    date.value = detectedDate;
    if (translationSource?.value) syncPairedReportDate();
    title.value = detectedTitle;
    if (seoTitleInput) seoTitleInput.value = seoTitleReading.text;
    const declaredShareImage = declaredShareImageName(doc);
    if (shareImageHint) {
      shareImageHint.textContent = declaredShareImage
        ? `리포트가 지정한 공유 이미지 · ${declaredShareImage} · 이 파일을 선택하면 그대로 씁니다.`
        : '';
      shareImageHint.hidden = !declaredShareImage;
    }
    subtitle.value = detectedSubtitle;
    description.value = descriptionReading.text;
    postSummary.value = summaryReading.text;
    renderTakeawayStatus();
    renderSourceLabels();
    filename.value = safeFilename(file.name);

    fileInfo.classList.add('on');
    fileInfo.innerHTML = `<b>${file.name}</b><br>${(file.size/1024).toFixed(1)} KB · ${detectedType ? labels[detectedType] : '카테고리 확인 필요'} · ${date.value ? `리포트 기준일 ${date.value}` : '리포트 기준일 확인 필요'}`;

    resetPreview();
    const iframe = document.createElement('iframe');
    iframe.srcdoc = text;
    iframe.title = '리포트 원본 미리보기';
    iframe.setAttribute('sandbox', 'allow-scripts');
    previewWrap.innerHTML = '';
    previewWrap.appendChild(iframe);

    status.textContent = !date.value
      ? '리포트 기준일을 자동으로 찾지 못했습니다. 날짜를 직접 확인해 주세요.'
      : detectedType ? '자동 분석 완료. 게시 전에 항목을 확인하세요.' : '분석 완료. 카테고리는 직접 선택하세요.';
    await refreshingPosts;
    if (reportVersion !== reportSelectionVersion) return;
    updatePublishState();
  }

  // Whether the admin page deployed now loads a different admin.js than this
  // tab did. A tab left open across a deploy keeps reading reports with the
  // code it loaded: the 11-03 K-beauty title was published with the title
  // reader replaced the night before, rows run together. Unknown is not stale.
  async function adminIsStale() {
    if (!LOADED_ADMIN_VERSION) return false;
    try {
      const response = await fetch('/admin/', { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) return false;
      const deployed = /\/assets\/admin\.js\?v=([\w-]+)/.exec(await response.text())?.[1];
      return Boolean(deployed) && deployed !== LOADED_ADMIN_VERSION;
    } catch (_) {
      return false;
    }
  }

  async function publish() {
    if (publishing || publishBtn.disabled || !selectedFile) return;
    if (isPreviewHost(location.hostname)) {
      status.textContent = 'Preview와 로컬 환경에서는 실제 게시를 실행할 수 없습니다.';
      return;
    }
    if (await adminIsStale()) {
      status.classList.add('error');
      status.textContent = '관리 화면이 새 버전으로 바뀌었습니다. 이 탭은 이전 코드로 제목과 날짜를 읽었으니, 새로고침한 뒤 리포트를 다시 올려 주세요.';
      return;
    }
    const postType = type.value;
    const language = postLanguage?.value === 'en' ? 'en' : 'ko';
    const languageLabel = language === 'en' ? 'English' : '한국어';
    if (translationSource?.value) {
      const pair = pairedTranslationPost();
      const pairDate = pairedReportDate(pair);
      if (!pair || !pairDate) {
        status.textContent = '선택한 번역 짝의 연결 정보와 기준일을 확인해 주세요.';
        return;
      }
      if (date.value !== pairDate) {
        status.textContent = `리포트 기준일은 번역 짝과 같은 ${pairDate}이어야 합니다.`;
        return;
      }
    }
    const shareNote = selectedShareImage ? '\n공유 이미지: 직접 선택한 이미지' : '';
    const coverWarning = selectedCover ? '' : '\n\n대표 커버가 선택되지 않았습니다. 게시 후 홈페이지에서는 fallback cover가 사용됩니다.';
    const summary = `${date.value} · ${labels[postType]} · ${languageLabel}\n${title.value.trim()}${shareNote}${coverWarning}\n\n이 내용으로 홈페이지에 게시할까요?`;
    if (!confirm(summary)) return;

    publishing = true;
    updatePublishState();
    publishBtn.textContent = '게시 중…';
    status.classList.remove('error');
    status.textContent = 'HTML과 게시 목록을 GitHub에 반영하는 중…';
    showOverlay('게시 처리 중', '리포트 HTML과 홈페이지 목록을 GitHub에 저장하고 있습니다.', '창을 닫지 않아도 됩니다.');

    const form = new FormData();
    form.append('file', selectedFile, filename.value.trim());
    form.append('type', postType);
    form.append('reportDate', date.value);
    form.append('title', title.value.trim());
    if (seoTitleInput && window.REPORT_METADATA.acceptsSeoTitle(postType)) form.append('seoTitle', seoTitleInput.value.trim());
    form.append('subtitle', subtitle.value.trim());
    form.append('description', description.value.trim());
    form.append('summary', postSummary.value.trim());
    // Daily only, and only when the report actually carried a line.
    if (postType === 'daily' && detectedTakeaway) form.append('takeaway', detectedTakeaway);
    form.append('filename', filename.value.trim());
    form.append('lang', language);
    if (translationSource?.value) form.append('translationGroup', translationSource.value);
    const selectedTags = getSelectedTags();
    selectedTags.forEach(tagId => form.append('tags', tagId));
    const activeCustomTags = pendingCustomTags.filter(tag => selectedTagIds.has(tag.id));
    if (activeCustomTags.length > 0) {
      form.append('newTags', JSON.stringify(activeCustomTags));
    }
    if (selectedShareImage) {
      // The editor's own share image stands in for the composed card.
      form.append('shareCard', selectedShareImage.blob, 'share-card.jpg');
      form.append('shareCardSource', 'custom');
    }
    if (selectedCover) {
      form.append('cover', selectedCover, selectedCover.name);
      // The 1200x630 social card is composed from the same cover, so an
      // unfurler never has to crop the portrait artwork. A failure here must
      // not block publishing: the report falls back to the brand card.
      if (!selectedShareImage) {
        try {
          const card = await window.SHARE_CARD.renderShareCard(selectedCover, { category: postType, date: date.value });
          form.append('shareCard', card, 'share-card.jpg');
        } catch (error) {
          console.warn('share card generation failed; falling back to the brand card', error);
        }
      }
      // The 450px thumbnail the homepage cards draw from, made here from the
      // same cover so a new report never goes out without one. If it cannot
      // be made the cards fall back to the original, which still displays.
      try {
        const thumbnail = await window.SHARE_CARD.renderCoverThumbnail(selectedCover);
        form.append('coverThumbnail', thumbnail, 'cover-450.webp');
      } catch (error) {
        console.warn('cover thumbnail generation failed; the homepage will use the original cover', error);
      }
    }

    try {
      const headers = {};
      if (csrfToken) headers['x-csrf-token'] = csrfToken;
      const res = await fetch('/api/publish', {
        method: 'POST',
        headers,
        body: form
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const authentication = res.status === 401 || res.status === 403 || data.error === 'UNAUTHORIZED';
        const message = authentication
          ? '관리자 인증이 필요하거나 권한이 없습니다.'
          : (data.message || data.error || `게시 실패 (${res.status})`);
        const error = new Error(message);
        error.authentication = authentication;
        throw error;
      }

      registeredDate.value = data.registeredDate || '등록 완료';
      const takeawayNote = postType === 'daily' && detectedTakeaway ? ' · TODAY 한 줄 자동 연동됨' : '';
      status.textContent = `게시 완료 · 등록일 ${data.registeredDate}${takeawayNote}. Cloudflare 재배포 확인 중…`;
      publishBtn.textContent = '게시 완료';
      publishBtn.disabled = true;
      pendingCustomTags = [];
      await waitForDeployment(data.id, data.reportUrl, postType, data.registeredDate || '등록 완료', language, data.linkWarnings);
    } catch (err) {
      const message = err.message || '게시 중 오류가 발생했습니다.';
      showPublishError(message, { authentication: Boolean(err.authentication) });
      status.textContent = err.authentication ? `게시되지 않음 · ${message}` : message;
      status.classList.add('error');
      publishBtn.textContent = '게시';
      publishing = false;
      updatePublishState();
      return;
    }
    publishing = false;
  }

  ['dragenter','dragover'].forEach(evt => dropZone.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.add('drag'); }));
  ['dragleave','drop'].forEach(evt => dropZone.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.remove('drag'); }));
  dropZone.addEventListener('drop', e => { const f = e.dataTransfer?.files?.[0]; if (f) parseFile(f); });
  dropZone.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    fileInput.click();
  });
  fileInput.addEventListener('change', () => parseFile(fileInput.files?.[0]));
  coverInput?.addEventListener('change', () => {
    const file = coverInput.files?.[0] || null;
    const error = validateCover(file);
    if (error) {
      selectedCover = null;
      coverInput.value = '';
      coverInfo.textContent = error;
      resetCoverPreview();
      return;
    }
    coverInfo.textContent = file
      ? `${file.name} · ${(file.size / 1024).toFixed(1)} KB`
      : defaultCoverInfo;
    if (file) showCoverPreview(file);
    else resetCoverPreview();
  });
  generateCoverBtn?.addEventListener('click', generateCover);
  shareImageInput?.addEventListener('change', () => chooseShareImage(shareImageInput.files?.[0] || null));
  seoTitleInput?.addEventListener('input', () => {
    if (!seoTitleReading) return;
    seoTitleReading = { text: seoTitleInput.value, source: 'manual' };
    renderSourceLabels();
  });
  coverPreviewModes.forEach(button => {
    button.addEventListener('click', () => setCoverPreviewMode(button.dataset.coverPreviewMode));
  });
  [date,title,subtitle,description,postSummary].forEach(el => el?.addEventListener('input', updatePublishState));
  // Once the editor types into the description or the summary, the value is
  // theirs and the label says so; nothing later writes over it.
  description?.addEventListener('input', () => {
    if (!descriptionReading) return;
    descriptionReading = { text: description.value, source: 'manual' };
    renderSourceLabels();
  });
  postSummary?.addEventListener('input', () => {
    if (!summaryReading) return;
    summaryReading = { text: postSummary.value, source: 'manual' };
    renderSourceLabels();
  });
  categoryOptions.forEach((option, index) => {
    option.addEventListener('change', () => {
      if (option.checked) setCategory(option.value, 'manual');
    });
    option.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      let nextIndex = index;
      if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = categoryOptions.length - 1;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + categoryOptions.length) % categoryOptions.length;
      else nextIndex = (index + 1) % categoryOptions.length;
      const nextOption = categoryOptions[nextIndex];
      nextOption.checked = true;
      nextOption.focus();
      setCategory(nextOption.value, 'manual');
    });
  });
  languageOptions.forEach(option => {
    option.addEventListener('change', () => {
      if (option.checked) setLanguage(option.value);
    });
  });
  translationSource?.addEventListener('change', syncPairedReportDate);
  tagSearchInput?.addEventListener('input', () => renderTagSelector());
  openCustomTagBtn?.addEventListener('click', openCustomTagModal);
  customTagClose?.addEventListener('click', closeCustomTagModal);
  customTagCancel?.addEventListener('click', closeCustomTagModal);
  customTagBackdrop?.addEventListener('click', closeCustomTagModal);
  customTagSubmit?.addEventListener('click', submitCustomTag);
  newTagEn?.addEventListener('input', updateNewTagSlugPreview);
  document.addEventListener?.('keydown', event => {
    if (event.key === 'Escape' && customTagDialog && !customTagDialog.hidden) {
      closeCustomTagModal();
    }
  });
  overlayErrorClose?.addEventListener('click', () => {
    overlay?.classList.remove('on', 'error');
    publishBtn?.focus();
  });
  nextReportButton?.addEventListener('click', () => location.reload());
  publishBtn?.addEventListener('click', publish);

  themeBtn?.addEventListener('click', () => {
    const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('site-theme', next); } catch (_) {}
    applyTheme(next);
  });

  window.addEventListener('pagehide', revokeCoverPreviewUrl);

  renderTagSelector();
  setLanguage(postLanguage?.value || 'ko');
  if (isPreviewHost(location.hostname)) status.textContent = 'Preview와 로컬 환경에서는 실제 게시가 비활성화됩니다.';
  updatePublishState();

  const pendingReportFile = window.__SNOWSHAGAL_PENDING_REPORT_FILE__ || null;
  window.__SNOWSHAGAL_PENDING_REPORT_FILE__ = null;
  window.__SNOWSHAGAL_ADMIN_READY__ = true;
  if (pendingReportFile) void parseFile(pendingReportFile);
})();
