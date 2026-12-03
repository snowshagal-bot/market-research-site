(() => {
  const $ = (id) => document.getElementById(id);
  const TYPE_LABELS = { daily: '데일리', weekly: '위클리', research: '비정기', basics: '시장 입문', note: '투자 인사이트' };
  const DEPLOY_POLL_INTERVAL_MS = 2500;
  const DEPLOY_POLL_MAX_ATTEMPTS = 36;
  const html = document.documentElement;
  const themeButton = document.querySelector('[data-theme-toggle]');
  const themeMedia = matchMedia('(prefers-color-scheme: dark)');
  const list = $('post-list');
  const count = $('post-count');
  const search = $('manage-search');
  const filters = [...document.querySelectorAll('[data-filter]')];
  const languageFilters = [...document.querySelectorAll('[data-language-filter]')];
  const editorEmpty = $('editor-empty');
  const form = $('editor-form');
  const status = $('manage-status');
  let csrfToken = '';
  const htmlInput = $('replacement-html');
  const htmlStatus = $('html-status');
  const htmlPreview = $('html-preview');
  const htmlFrame = $('html-preview-frame');
  const coverInput = $('replacement-cover');
  const coverFileField = $('cover-file-field');
  const coverStatus = $('cover-status');
  const coverImage = $('manage-cover-image');
  const coverFallback = $('manage-cover-fallback');
  const coverMeta = $('cover-meta');
  const coverName = $('cover-name');
  const coverDimensions = $('cover-dimensions');
  const coverSize = $('cover-size');
  const currentCoverLabel = $('current-cover-label');
  const previewModes = [...document.querySelectorAll('[data-preview-mode]')];
  const startDelete = $('start-delete');
  const deleteConfirmation = $('delete-confirmation');
  const deleteExpectedTitle = $('delete-expected-title');
  const deleteTitleConfirm = $('delete-title-confirm');
  const confirmDelete = $('confirm-delete');
  const resultOverlay = $('manage-result-overlay');
  const resultTitle = $('manage-result-title');
  const resultText = $('manage-result-text');
  const resultDetail = $('manage-result-detail');
  const resultHome = $('manage-result-home');
  const resultContinue = $('manage-result-continue');
  const manageTagOptions = $('manage-tag-options');
  const manageTagsCount = $('manage-tags-count');
  const takeawayField = $('manage-takeaway-field');
  const takeawayInput = $('manage-takeaway');
  const typeSelect = $('manage-type');
  const seoTitleInput = $('manage-seo-title');
  const seoTitleHint = $('manage-seo-title-hint');
  const shareImageInput = $('replacement-share-image');
  const shareImageFileField = $('share-image-file-field');
  const shareImageStatus = $('share-image-status');
  const shareImagePreview = $('manage-share-image');
  const shareImageAutoOption = $('share-image-auto-option');
  const currentShareImageLabel = $('current-share-image-label');
  const SEO_TITLE_HINT = '끝에 " | Snowshagal"이 자동으로 붙습니다. 비워 두면 사이트 규칙으로 만듭니다.';
  const MARKET_SEO_TITLE_HINT = '데일리·위클리는 그날 마감 수치로 검색 제목을 자동으로 만듭니다(한국어·영문 모두). 저장하면 이 칸의 값은 지워집니다.';
  const SHARE_IMAGE_STATUS = 'JPG, PNG, WebP · 최대 4MB · 1200×630이 아니면 가운데 기준으로 맞춥니다.';
  const tagRegistry = (window.TAG_REGISTRY && typeof window.TAG_REGISTRY === 'object')
    ? { ...window.TAG_REGISTRY }
    : {};

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderManageTagSelector() {
    if (!manageTagOptions) return;
    if (Object.keys(tagRegistry).length === 0) {
      manageTagOptions.innerHTML = '<p class="error-message">태그 목록을 불러오지 못했습니다.</p>';
      updateManageTagSelection();
      return;
    }
    manageTagOptions.innerHTML = Object.entries(tagRegistry).map(([id, info]) => `
      <label class="tag-chip">
        <input type="checkbox" name="manage-tags" value="${escapeHtml(id)}">
        <span>${escapeHtml(info.ko || id)}</span>
      </label>
    `).join('');

    if (typeof manageTagOptions.querySelectorAll === 'function') {
      manageTagOptions.querySelectorAll('input[name="manage-tags"]').forEach(cb => {
        cb.addEventListener('change', () => updateManageTagSelection());
      });
    }
    updateManageTagSelection();
  }

  function getSelectedManageTags() {
    if (!manageTagOptions || typeof manageTagOptions.querySelectorAll !== 'function') return [];
    return [...manageTagOptions.querySelectorAll('input[name="manage-tags"]:checked')].map(cb => cb.value);
  }

  function setSelectedManageTags(tags = []) {
    if (!manageTagOptions || typeof manageTagOptions.querySelectorAll !== 'function') return;
    const tagSet = new Set(tags);
    manageTagOptions.querySelectorAll('input[name="manage-tags"]').forEach(cb => {
      cb.checked = tagSet.has(cb.value);
    });
    updateManageTagSelection();
  }

  function updateManageTagSelection() {
    const selected = getSelectedManageTags();
    const count = selected.length;
    if (manageTagsCount) manageTagsCount.textContent = `${count}/5`;

    if (manageTagOptions && typeof manageTagOptions.querySelectorAll === 'function') {
      manageTagOptions.querySelectorAll('input[name="manage-tags"]').forEach(cb => {
        if (!cb.checked) {
          cb.disabled = count >= 5;
        } else {
          cb.disabled = false;
        }
      });
    }
  }

  function updateTakeawayVisibility(type) {
    if (!takeawayField) return;
    takeawayField.hidden = type !== 'daily';
  }

  // The rule is assets/report-metadata.js's; the server enforces it either way.
  function acceptsSeoTitle(type) {
    return window.REPORT_METADATA?.acceptsSeoTitle ? window.REPORT_METADATA.acceptsSeoTitle(type) : true;
  }

  function updateSeoTitleField(type) {
    if (!seoTitleInput) return;
    const accepts = !type || acceptsSeoTitle(type);
    seoTitleInput.disabled = !accepts;
    if (seoTitleHint) seoTitleHint.textContent = accepts ? SEO_TITLE_HINT : MARKET_SEO_TITLE_HINT;
  }

  let posts = [];
  let activeFilter = 'all';
  let activeLanguage = 'all';
  let selectedPost = null;
  let selectedHtml = null;
  let selectedCover = null;
  let coverObjectUrl = '';
  let coverDecodePending = false;
  let coverDecodeVersion = 0;
  // A finished share image the editor chose (SHARE_CARD.prepareShareImage).
  let selectedShareImage = null;
  let shareImagePending = false;
  let shareImageVersion = 0;
  let shareImageObjectUrl = '';
  let saving = false;
  let deploymentCheckVersion = 0;
  let redirectTimer = 0;
  let activeOperation = null;

  function savedTheme() {
    try { return localStorage.getItem('site-theme') || 'system'; } catch (_) { return 'system'; }
  }

  function applyTheme(preference) {
    const actual = preference === 'system' ? (themeMedia.matches ? 'dark' : 'light') : preference;
    html.dataset.theme = actual;
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', actual === 'dark' ? '#161816' : '#f5f0e6');
    if (themeButton) {
      themeButton.textContent = actual === 'dark' ? '☀' : '◐';
      themeButton.setAttribute('aria-label', actual === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
    }
  }

  function sortPosts(items) {
    return [...items].sort((left, right) => {
      const byDate = String(right.reportDate || right.date || '').localeCompare(String(left.reportDate || left.date || ''));
      return byDate || String(right.registeredAt || '').localeCompare(String(left.registeredAt || ''));
    });
  }

  function filteredPosts(items, query, filter, language = 'all') {
    const normalized = query.trim().toLocaleLowerCase('ko');
    return sortPosts(items).filter((post) => {
      if (filter !== 'all' && post.type !== filter) return false;
      const postLanguage = post.lang === 'en' ? 'en' : 'ko';
      if (language !== 'all' && postLanguage !== language) return false;
      if (!normalized) return true;
      const languageTerms = postLanguage === 'en' ? 'english en 영문 영어' : 'korean ko 한국어 한글';
      return `${post.title || ''} ${post.href || ''} ${languageTerms}`.toLocaleLowerCase('ko').includes(normalized);
    });
  }

  function isPreviewHost(hostname) {
    return Boolean(hostname) && hostname !== 'snowshagal.com' && hostname !== 'admin.snowshagal.com';
  }

  function formatBytes(bytes) {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  function validateHtml(file, source) {
    if (!file || !/\.html?$/i.test(file.name)) return 'HTML 파일만 선택할 수 있습니다.';
    if (file.size > 5 * 1024 * 1024) return 'HTML 파일은 5MB 이하여야 합니다.';
    if (!/<!doctype\s+html/i.test(source) || !/<html(?:\s|>)/i.test(source) || !/<\/html>/i.test(source)) return '독립 실행형 HTML 파일인지 확인해 주세요.';
    return '';
  }

  function validateCover(file, label = '커버 이미지') {
    if (!file) return `새 ${label}를 선택해 주세요.`;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const allowed = { 'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'] };
    if (!allowed[file.type]?.includes(ext)) return 'JPG, PNG 또는 WebP 파일을 선택해 주세요.';
    if (file.size > 4 * 1024 * 1024) return `${label}는 4MB 이하여야 합니다.`;
    return '';
  }

  function revokeHtmlUrl() {
    htmlFrame.removeAttribute('src');
    htmlFrame.srcdoc = '';
    htmlPreview.hidden = true;
  }

  function revokeCoverUrl() {
    if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
    coverObjectUrl = '';
  }

  function revokeShareImageUrl() {
    if (shareImageObjectUrl) URL.revokeObjectURL(shareImageObjectUrl);
    shareImageObjectUrl = '';
  }

  function shareImageAction() {
    return document.querySelector('input[name="share-image-action"]:checked')?.value || 'keep';
  }

  // What the post shares today: the image the editor chose, the card its
  // cover made, or nothing (the site's brand image).
  function showExistingShareImage() {
    revokeShareImageUrl();
    if (!shareImagePreview) return;
    const card = selectedPost?.shareCardImage || '';
    const custom = selectedPost?.shareCardSource === 'custom';
    if (currentShareImageLabel) {
      currentShareImageLabel.textContent = card ? (custom ? '직접 고른 이미지' : '커버로 만든 자동 카드') : '없음 · 사이트 기본 이미지 사용';
    }
    if (shareImageAutoOption) shareImageAutoOption.hidden = !(card && custom);
    if (card) {
      const version = encodeURIComponent(selectedPost.updatedAt || selectedPost.registeredAt || '');
      shareImagePreview.src = `../../${card}${version ? `?v=${version}` : ''}`;
      shareImagePreview.hidden = false;
    } else {
      shareImagePreview.removeAttribute('src');
      shareImagePreview.hidden = true;
    }
  }

  function resetShareImage() {
    shareImageVersion += 1;
    shareImagePending = false;
    selectedShareImage = null;
    if (shareImageInput) shareImageInput.value = '';
    if (shareImageStatus) shareImageStatus.textContent = SHARE_IMAGE_STATUS;
    showExistingShareImage();
  }

  function syncShareImageAction() {
    const action = shareImageAction();
    if (shareImageFileField) shareImageFileField.hidden = action !== 'replace';
    if (action !== 'replace') resetShareImage();
    if (action === 'auto' && shareImagePreview) {
      shareImagePreview.hidden = true;
      if (currentShareImageLabel) {
        currentShareImageLabel.textContent = selectedPost?.coverImage ? '저장하면 커버로 공유 카드를 다시 만듭니다' : '커버가 없어 저장 후 사이트 기본 이미지 사용';
      }
    }
    updateSaveButton();
  }

  async function chooseShareImage(file) {
    const version = ++shareImageVersion;
    selectedShareImage = null;
    if (!file) {
      shareImagePending = false;
      shareImageStatus.textContent = SHARE_IMAGE_STATUS;
      showExistingShareImage();
      updateSaveButton();
      return;
    }
    const error = validateCover(file, '공유 이미지');
    if (error) {
      shareImagePending = false;
      shareImageInput.value = '';
      shareImageStatus.textContent = error;
      showExistingShareImage();
      updateSaveButton();
      return;
    }
    shareImagePending = true;
    shareImageStatus.textContent = '이미지 확인 중…';
    updateSaveButton();
    try {
      const prepared = await window.SHARE_CARD.prepareShareImage(file);
      if (version !== shareImageVersion) return;
      selectedShareImage = prepared;
      revokeShareImageUrl();
      shareImageObjectUrl = URL.createObjectURL(prepared.blob);
      shareImagePreview.src = shareImageObjectUrl;
      shareImagePreview.hidden = false;
      shareImageStatus.textContent = prepared.blob === file
        ? `${file.name} · 1200×630 JPEG · 그대로 사용합니다.`
        : `${file.name} · 원본 ${prepared.width}×${prepared.height} → 1200×630 JPEG로 맞춥니다${prepared.cropped ? ' · 비율이 달라 가장자리가 잘립니다' : ''}.`;
    } catch (_) {
      if (version !== shareImageVersion) return;
      shareImageInput.value = '';
      shareImageStatus.textContent = '이미지를 읽을 수 없습니다. 다른 JPG, PNG 또는 WebP 파일을 선택해 주세요.';
      showExistingShareImage();
    } finally {
      if (version === shareImageVersion) {
        shareImagePending = false;
        updateSaveButton();
      }
    }
  }

  function resetReplacementFiles() {
    coverDecodeVersion += 1;
    coverDecodePending = false;
    selectedHtml = null;
    selectedCover = null;
    htmlInput.value = '';
    coverInput.value = '';
    revokeHtmlUrl();
    revokeCoverUrl();
    htmlStatus.textContent = '기존 공개 URL에 그대로 저장됩니다.';
    coverStatus.textContent = 'JPG, PNG, WebP · 최대 4MB';
    updateSaveButton();
  }

  function renderList() {
    const visible = filteredPosts(posts, search.value, activeFilter, activeLanguage);
    count.textContent = `${visible.length}개`;
    list.innerHTML = '';
    if (!visible.length) {
      list.innerHTML = '<p class="empty-message">조건에 맞는 게시물이 없습니다.</p>';
      return;
    }
    visible.forEach((post) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'post-item';
      button.dataset.postId = post.id;
      button.setAttribute('aria-current', String(post.id === selectedPost?.id));
      const languageLabel = post.lang === 'en' ? 'English' : (post.lang ? '한국어' : '한국어 · legacy');
      button.innerHTML = `<span class="post-item-top"><span>${TYPE_LABELS[post.type] || post.type} · ${post.reportDate || post.date || ''}</span><span class="cover-badge">${languageLabel} · ${post.coverImage ? '커버 있음' : 'fallback'}</span></span><strong></strong><small></small><span class="post-item-top"><span>등록 ${post.registeredDate || '-'}</span></span>`;
      button.querySelector('strong').textContent = post.title || '(제목 없음)';
      button.querySelector('small').textContent = post.href || '';
      button.addEventListener('click', () => selectPost(post.id));
      list.appendChild(button);
    });
  }

  function showCoverSource(src, name, fileSize = '') {
    coverFallback.hidden = true;
    coverImage.hidden = false;
    coverImage.alt = `${selectedPost?.title || '게시물'} 홈페이지 커버 미리보기`;
    coverName.textContent = name;
    coverDimensions.textContent = '확인 중…';
    coverSize.textContent = fileSize || '기존 파일';
    coverMeta.hidden = false;
    coverImage.onload = () => { coverDimensions.textContent = `${coverImage.naturalWidth} × ${coverImage.naturalHeight}px`; };
    coverImage.onerror = () => {
      coverImage.hidden = true;
      coverFallback.hidden = false;
      coverFallback.textContent = '커버 이미지를 불러올 수 없습니다.';
      coverMeta.hidden = true;
    };
    coverImage.src = src;
  }

  function showExistingCover() {
    revokeCoverUrl();
    if (selectedPost?.coverImage) {
      showCoverSource(`../../${selectedPost.coverImage}`, selectedPost.coverImage.split('/').pop());
      currentCoverLabel.textContent = selectedPost.coverImage;
    } else {
      coverImage.removeAttribute('src');
      coverImage.hidden = true;
      coverFallback.hidden = false;
      coverFallback.textContent = '현재 커버 없음 · 홈페이지 fallback cover 사용';
      coverMeta.hidden = true;
      currentCoverLabel.textContent = '현재 커버 없음';
    }
  }

  function coverAction() {
    return document.querySelector('input[name="cover-action"]:checked')?.value || 'keep';
  }

  function updateSaveButton() {
    $('save-post').disabled = saving || coverDecodePending || shareImagePending;
  }

  function syncCoverAction() {
    const action = coverAction();
    coverFileField.hidden = action !== 'replace';
    if (action !== 'replace') {
      coverDecodeVersion += 1;
      coverDecodePending = false;
      selectedCover = null;
      coverInput.value = '';
      coverStatus.textContent = 'JPG, PNG, WebP · 최대 4MB';
      showExistingCover();
    } else if (!selectedCover) {
      showExistingCover();
      coverStatus.textContent = '새 커버 이미지를 선택해 주세요.';
    }
    if (action === 'remove') {
      coverImage.hidden = true;
      coverFallback.hidden = false;
      coverFallback.textContent = '저장 후 홈페이지 fallback cover 사용';
      coverMeta.hidden = true;
    }
    updateSaveButton();
  }

  function selectPost(id) {
    const next = posts.find((post) => post.id === id);
    if (!next) return;
    selectedPost = next;
    resetReplacementFiles();
    editorEmpty.hidden = true;
    form.hidden = false;
    $('manage-id').value = next.id || '';
    $('manage-href').value = next.href || '';
    $('manage-registered-date').value = next.registeredDate || '';
    $('manage-registered-at').value = next.registeredAt || '';
    $('manage-language').value = next.lang === 'en' ? 'English (en)' : (next.lang ? '한국어 (ko)' : '한국어 (ko · legacy 기본값)');
    $('manage-translation-group').value = next.translationGroup || '연결 없음';
    $('manage-type').value = next.type || '';
    $('manage-date').value = next.reportDate || next.date || '';
    $('manage-title').value = next.title || '';
    if (seoTitleInput) seoTitleInput.value = next.seoTitle || '';
    updateSeoTitleField(next.type || '');
    $('manage-subtitle').value = next.subtitle || '';
    $('manage-description').value = next.description || '';
    $('manage-summary').value = next.summary || '';
    if (takeawayInput) takeawayInput.value = (next.type === 'daily' && next.takeaway) ? next.takeaway : '';
    updateTakeawayVisibility(next.type || '');
    $('current-report-link').href = `https://snowshagal.com/${String(next.href || '').replace(/^\/+/, '')}`;
    setSelectedManageTags(next.tags || []);
    document.querySelector('input[name="cover-action"][value="keep"]').checked = true;
    const keepShareImage = document.querySelector('input[name="share-image-action"][value="keep"]');
    if (keepShareImage) keepShareImage.checked = true;
    if (shareImageFileField) shareImageFileField.hidden = true;
    resetShareImage();
    deleteConfirmation.hidden = true;
    deleteTitleConfirm.value = '';
    deleteExpectedTitle.textContent = next.title || '';
    confirmDelete.disabled = true;
    status.textContent = isPreviewHost(location.hostname) ? 'Preview에서는 실제 저장·삭제가 비활성화됩니다.' : '';
    showExistingCover();
    renderList();
  }

  async function chooseHtml(file) {
    revokeHtmlUrl();
    selectedHtml = null;
    if (!file) { htmlStatus.textContent = '기존 공개 URL에 그대로 저장됩니다.'; return; }
    const source = await file.text();
    const error = validateHtml(file, source);
    if (error) { htmlInput.value = ''; htmlStatus.textContent = error; return; }
    selectedHtml = file;
    htmlFrame.srcdoc = source;
    htmlPreview.hidden = false;
    htmlStatus.textContent = `${file.name} · ${formatBytes(file.size)} · 기존 URL에 교체`;
  }

  function chooseCover(file) {
    const decodeVersion = ++coverDecodeVersion;
    revokeCoverUrl();
    selectedCover = null;
    coverDecodePending = false;
    const error = validateCover(file);
    if (error) {
      coverInput.value = '';
      coverStatus.textContent = error;
      showExistingCover();
      updateSaveButton();
      return;
    }

    coverDecodePending = true;
    coverStatus.textContent = '이미지 확인 중…';
    updateSaveButton();
    const objectUrl = URL.createObjectURL(file);
    coverObjectUrl = objectUrl;
    coverFallback.hidden = true;
    coverImage.hidden = false;
    coverImage.alt = `${selectedPost?.title || '게시물'} 홈페이지 커버 미리보기`;
    coverName.textContent = file.name;
    coverDimensions.textContent = '확인 중…';
    coverSize.textContent = formatBytes(file.size);
    coverMeta.hidden = false;
    coverImage.onload = () => {
      if (decodeVersion !== coverDecodeVersion || coverObjectUrl !== objectUrl) return;
      coverDimensions.textContent = `${coverImage.naturalWidth} × ${coverImage.naturalHeight}px`;
      selectedCover = file;
      coverDecodePending = false;
      coverStatus.textContent = `${file.name} · ${formatBytes(file.size)}`;
      updateSaveButton();
    };
    coverImage.onerror = () => {
      if (decodeVersion !== coverDecodeVersion || coverObjectUrl !== objectUrl) return;
      selectedCover = null;
      coverDecodePending = false;
      coverInput.value = '';
      revokeCoverUrl();
      coverStatus.textContent = '이미지를 읽을 수 없습니다. 다른 JPG, PNG 또는 WebP 파일을 선택해 주세요.';
      showExistingCover();
      updateSaveButton();
    };
    coverImage.src = objectUrl;
  }

  async function buildUpdateForm() {
    const body = new FormData();
    body.append('action', 'update');
    body.append('id', selectedPost.id);
    const currentType = $('manage-type').value;
    body.append('type', currentType);
    body.append('reportDate', $('manage-date').value);
    body.append('title', $('manage-title').value.trim());
    if (seoTitleInput) body.append('seoTitle', acceptsSeoTitle(currentType) ? seoTitleInput.value.trim() : '');
    body.append('subtitle', $('manage-subtitle').value.trim());
    body.append('description', $('manage-description').value.trim());
    body.append('summary', $('manage-summary').value.trim());
    if (currentType === 'daily') {
      const takeawayVal = takeawayInput ? takeawayInput.value.replace(/\s+/g, ' ').trim().slice(0, 400) : '';
      body.append('takeaway', takeawayVal);
    } else {
      body.append('takeaway', '');
    }
    body.append('coverAction', coverAction());
    const selectedTags = getSelectedManageTags();
    selectedTags.forEach(tagId => body.append('tags', tagId));
    if (selectedTags.length === 0) {
      body.append('tags', '');
    }
    if (selectedHtml) body.append('file', selectedHtml, selectedHtml.name);
    const shareAction = shareImageAction();
    body.append('shareImageAction', shareAction);
    if (shareAction === 'replace' && selectedShareImage) body.append('shareImage', selectedShareImage.blob, 'share-image.jpg');
    // A chosen share image is left alone by the cover; any other card follows it.
    const cardFollowsCover = shareAction === 'auto' || (shareAction === 'keep' && selectedPost.shareCardSource !== 'custom');
    if (shareAction === 'auto' && coverAction() === 'keep' && selectedPost.coverImage) {
      try {
        const card = await window.SHARE_CARD.renderShareCard(`../../${selectedPost.coverImage}`, { category: currentType, date: $('manage-date').value });
        body.append('shareCard', card, 'share-card.jpg');
      } catch (error) {
        console.warn('share card generation failed; the report will use the brand card', error);
      }
    }
    if (coverAction() === 'replace' && selectedCover) {
      body.append('cover', selectedCover, selectedCover.name);
      // Keep the social card in step with the cover it is composed from.
      if (cardFollowsCover) {
        try {
          const card = await window.SHARE_CARD.renderShareCard(selectedCover, { category: $('manage-type').value, date: $('manage-date').value });
          body.append('shareCard', card, 'share-card.jpg');
        } catch (error) {
          console.warn('share card generation failed; the previous card is kept', error);
        }
      }
      // And the 450px thumbnail the homepage cards use, from the same cover.
      try {
        const thumbnail = await window.SHARE_CARD.renderCoverThumbnail(selectedCover);
        body.append('coverThumbnail', thumbnail, 'cover-450.webp');
      } catch (error) {
        console.warn('cover thumbnail generation failed; the homepage will use the original cover', error);
      }
    }
    return body;
  }

  async function mutate(body) {
    if (isPreviewHost(location.hostname)) throw new Error('Preview에서는 실제 저장·삭제를 실행할 수 없습니다.');
    const headers = {};
    if (csrfToken) headers['x-csrf-token'] = csrfToken;
    window.ADMIN_PUBLICATION?.headers('/api/manage', headers);
    const response = await fetch('/api/manage', { method: 'POST', headers, body });
    window.ADMIN_PUBLICATION?.received('/api/manage', response);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || `처리 실패 (${response.status})`);
    if (response.status === 202) return window.ADMIN_PUBLICATION.wait('/api/manage', data.requestId, message => { status.textContent = message; });
    return data;
  }

  window.ADMIN_PUBLICATION?.resume('/api/manage', message => { status.textContent = message; });

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function cancelRedirect() {
    if (redirectTimer) clearTimeout(redirectTimer);
    redirectTimer = 0;
  }

  function showResultOverlay(operation) {
    cancelRedirect();
    resultOverlay.hidden = false;
    resultOverlay.classList.remove('done', 'delayed');
    resultTitle.textContent = operation.action === 'delete' ? '삭제되었습니다.' : '저장되었습니다.';
    resultText.textContent = '홈페이지 반영을 확인하고 있습니다.';
    resultDetail.textContent = `GitHub commit ${operation.commit.slice(0, 7)}`;
    if (operation.linkWarnings?.length) {
      const hubs = operation.linkWarnings.filter(warning => warning.check === 'links.korean-hub').length;
      resultDetail.textContent += ` · 링크 검토 ${operation.linkWarnings.length}건${hubs ? ` (국문 허브 ${hubs}건)` : ''}`;
      console.warn('교정 리포트 링크 검토', operation.linkWarnings);
    }
    resultHome.textContent = '홈페이지로 이동';
    resultHome.href = 'https://snowshagal.com/';
    resultContinue.textContent = '관리 계속하기';
  }

  function deploymentPostMatches(actual, expected) {
    if (!actual || !expected || actual.id !== expected.id) return false;
    const keys = new Set([...Object.keys(expected), 'updatedAt', 'coverImage', 'title']);
    return [...keys].every((key) => JSON.stringify(actual[key]) === JSON.stringify(expected[key]));
  }

  async function coverIsAvailable(post) {
    if (!post.coverImage) return true;
    const path = String(post.coverImage).replace(/^\/+/, '');
    const response = await fetch(`/${path}?t=${Date.now()}`, { cache: 'no-store' });
    return response.status === 200;
  }

  function completeDeployment(operation) {
    if (activeOperation !== operation) return;
    resultOverlay.classList.add('done');
    resultOverlay.classList.remove('delayed');
    resultTitle.textContent = operation.action === 'delete' ? '삭제가 홈페이지에 반영되었습니다.' : '홈페이지 반영이 완료되었습니다.';
    resultText.textContent = '잠시 후 홈페이지로 이동합니다.';
    resultHome.textContent = '홈페이지로 이동';
    redirectTimer = setTimeout(() => { location.href = 'https://snowshagal.com/'; }, 1500);
  }

  function delayDeployment(operation) {
    if (activeOperation !== operation) return;
    resultOverlay.classList.remove('done');
    resultOverlay.classList.add('delayed');
    resultTitle.textContent = '저장은 완료됐지만 홈페이지 반영 확인이 지연되고 있습니다.';
    resultText.textContent = 'Cloudflare 배포는 계속 진행될 수 있습니다. 아래에서 홈페이지를 확인하거나 관리를 계속할 수 있습니다.';
    resultHome.textContent = '홈페이지 확인';
  }

  async function waitForDeployment(operation, { maxAttempts = DEPLOY_POLL_MAX_ATTEMPTS, intervalMs = DEPLOY_POLL_INTERVAL_MS } = {}) {
    const checkVersion = ++deploymentCheckVersion;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (checkVersion !== deploymentCheckVersion || activeOperation !== operation) return 'cancelled';
      try {
        const response = await fetch(`/data/posts.json?t=${Date.now()}`, { cache: 'no-store' });
        if (response.ok) {
          const deployedPosts = await response.json();
          if (Array.isArray(deployedPosts)) {
            const deployedPost = deployedPosts.find((post) => post.id === operation.id);
            const reflected = operation.action === 'delete'
              ? !deployedPost
              : deploymentPostMatches(deployedPost, operation.post) && await coverIsAvailable(operation.post);
            if (reflected) {
              if (checkVersion !== deploymentCheckVersion || activeOperation !== operation) return 'cancelled';
              completeDeployment(operation);
              return 'complete';
            }
          }
        }
      } catch (_) {}
      if (attempt < maxAttempts && intervalMs > 0) await sleep(intervalMs);
    }
    if (checkVersion !== deploymentCheckVersion || activeOperation !== operation) return 'cancelled';
    delayDeployment(operation);
    return 'timeout';
  }

  function beginDeploymentCheck(operation, options) {
    activeOperation = operation;
    showResultOverlay(operation);
    return waitForDeployment(operation, options);
  }

  async function continueManagement() {
    const operation = activeOperation;
    if (!operation) return;
    deploymentCheckVersion += 1;
    cancelRedirect();
    activeOperation = null;
    resultOverlay.hidden = true;
    resultOverlay.classList.remove('done', 'delayed');
    if (operation.action === 'update') {
      await loadPosts(operation.id);
      return;
    }
    selectedPost = null;
    form.hidden = true;
    editorEmpty.hidden = false;
    editorEmpty.textContent = '왼쪽 목록에서 수정할 게시물을 선택해 주세요.';
    await loadPosts();
  }

  async function save(event) {
    event.preventDefault();
    if (!selectedPost || saving) return;
    if (coverDecodePending) {
      status.textContent = '커버 이미지 확인이 끝날 때까지 기다려 주세요.';
      return;
    }
    if (!$('manage-title').value.trim() || !$('manage-date').value || !$('manage-type').value) {
      status.textContent = '카테고리, 리포트 기준일과 제목을 확인해 주세요.';
      return;
    }
    if (coverAction() === 'replace' && !selectedCover) {
      status.textContent = '교체할 커버 이미지를 선택해 주세요.';
      return;
    }
    if (shareImagePending) {
      status.textContent = '공유 이미지 확인이 끝날 때까지 기다려 주세요.';
      return;
    }
    if (shareImageAction() === 'replace' && !selectedShareImage) {
      status.textContent = '교체할 공유 이미지를 선택해 주세요.';
      return;
    }
    if (!confirm('변경사항을 main에 한 커밋으로 저장할까요?')) return;
    saving = true;
    updateSaveButton();
    status.textContent = '변경사항을 저장하는 중입니다…';
    try {
      const data = await mutate(await buildUpdateForm());
      const pairNote = Array.isArray(data.pairedTagUpdates) && data.pairedTagUpdates.length
        ? ` · 번역 짝(${data.pairedTagUpdates.join(', ')})의 태그도 함께 맞췄습니다`
        : '';
      status.textContent = `GitHub 저장 완료 · commit ${data.commit.slice(0, 7)}${pairNote}`;
      void beginDeploymentCheck({ action: 'update', id: data.post.id, post: data.post, commit: data.commit, linkWarnings: data.linkWarnings });
    } catch (error) {
      status.textContent = error.message || '저장하지 못했습니다.';
    } finally {
      saving = false;
      updateSaveButton();
    }
  }

  async function deletePost() {
    if (!selectedPost || saving || deleteTitleConfirm.value !== selectedPost.title) return;
    const body = new FormData();
    body.append('action', 'delete');
    body.append('id', selectedPost.id);
    body.append('confirmTitle', deleteTitleConfirm.value);
    saving = true;
    confirmDelete.disabled = true;
    status.textContent = '게시물을 삭제하는 중입니다…';
    try {
      const deletedId = selectedPost.id;
      const data = await mutate(body);
      status.textContent = `GitHub 삭제 완료 · commit ${data.commit.slice(0, 7)}`;
      void beginDeploymentCheck({ action: 'delete', id: deletedId, post: null, commit: data.commit });
    } catch (error) {
      status.textContent = error.message || '삭제하지 못했습니다.';
      confirmDelete.disabled = false;
    } finally {
      saving = false;
    }
  }

  async function loadPosts(selectId = '') {
    try {
      const response = await fetch('../../data/posts.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`목록 요청 실패 (${response.status})`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('게시물 목록 형식이 올바르지 않습니다.');
      posts = sortPosts(data);
      renderList();
      if (selectId && posts.some((post) => post.id === selectId)) selectPost(selectId);
    } catch (error) {
      list.innerHTML = `<p class="empty-message"></p>`;
      list.querySelector('p').textContent = error.message || '게시물 목록을 불러오지 못했습니다.';
    }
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
  applyTheme(savedTheme());
  themeMedia.addEventListener?.('change', () => { if (savedTheme() === 'system') applyTheme('system'); });
  themeButton?.addEventListener('click', () => {
    const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('site-theme', next); } catch (_) {}
    applyTheme(next);
  });
  search.addEventListener('input', renderList);
  filters.forEach((button) => button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    filters.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    renderList();
  }));
  languageFilters.forEach((button) => button.addEventListener('click', () => {
    activeLanguage = button.dataset.languageFilter;
    languageFilters.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    renderList();
  }));
  htmlInput.addEventListener('change', () => chooseHtml(htmlInput.files?.[0] || null));
  coverInput.addEventListener('change', () => chooseCover(coverInput.files?.[0] || null));
  typeSelect?.addEventListener('change', () => {
    updateTakeawayVisibility(typeSelect.value);
    updateSeoTitleField(typeSelect.value);
  });
  shareImageInput?.addEventListener('change', () => chooseShareImage(shareImageInput.files?.[0] || null));
  document.querySelectorAll('input[name="share-image-action"]').forEach((input) => input.addEventListener('change', syncShareImageAction));
  document.querySelectorAll('input[name="cover-action"]').forEach((input) => input.addEventListener('change', syncCoverAction));
  previewModes.forEach((button) => button.addEventListener('click', () => {
    $('manage-cover-preview').dataset.previewMode = button.dataset.previewMode;
    previewModes.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
  }));
  form.addEventListener('submit', save);
  startDelete.addEventListener('click', () => {
    if (!selectedPost || !confirm(`“${selectedPost.title}” 게시물 삭제 절차를 시작할까요?`)) return;
    deleteConfirmation.hidden = false;
    deleteTitleConfirm.value = '';
    confirmDelete.disabled = true;
    deleteTitleConfirm.focus();
  });
  deleteTitleConfirm.addEventListener('input', () => { confirmDelete.disabled = !selectedPost || deleteTitleConfirm.value !== selectedPost.title; });
  confirmDelete.addEventListener('click', deletePost);
  resultContinue.addEventListener('click', continueManagement);
  window.addEventListener('pagehide', () => {
    deploymentCheckVersion += 1;
    cancelRedirect();
    revokeHtmlUrl();
    revokeCoverUrl();
    revokeShareImageUrl();
  });

  window.__adminManageTest = {
    sortPosts,
    filteredPosts,
    validateHtml,
    validateCover,
    isPreviewHost,
    chooseCover,
    chooseShareImage,
    updateSeoTitleField,
    buildUpdateForm,
    save,
    deletePost,
    selectPost,
    updateTakeawayVisibility,
    beginDeploymentCheck,
    waitForDeployment,
    continueManagement,
    deploymentPostMatches,
    setPosts(items) { posts = items; },
    coverState() { return { selectedCover, coverDecodePending }; },
    shareImageState() { return { selectedShareImage, shareImagePending }; },
    deploymentState() { return { activeOperation, redirectTimer }; },
    getSelectedManageTags,
    setSelectedManageTags,
    renderManageTagSelector
  };
  renderManageTagSelector();
  loadPosts();
})();
