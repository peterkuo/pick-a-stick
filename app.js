'use strict';

(() => {
  const el = id => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const langStorageKey = 'pick-a-stick.language';
  const prefsStorageKey = 'pick-a-stick.prefs';

  // Precomputed stick positions inside cylinder mouth (x, angleDeg, topY)
  const BUNDLE_LAYOUT = [
    [68, -11, 38],
    [130, 11, 40],
    [77, -7, 34],
    [121, 7, 35],
    [86, -4, 31],
    [113, 4, 32],
    [94, -1.5, 29],
    [106, 1.5, 30],
    [72, -9, 43],
    [126, 9, 44]
  ];

  const languageSelect = el('language');
  const helpDialog = el('helpDialog');
  const toast = el('toast');

  const poolSummary = el('poolSummary');
  const undoDrawBtn = el('undoDrawBtn');
  const refillBtn = el('refillBtn');
  const sticksBundleGroup = el('sticksBundleGroup');
  const activeStickGroup = el('activeStickGroup');
  const drawStepMeta = el('drawStepMeta');
  const drawnValue = el('drawnValue');

  const emptyCylinderBox = el('emptyCylinderBox');
  const emptyCylinderMsg = el('emptyCylinderMsg');
  const quickRefillBtn = el('quickRefillBtn');
  const validationMsg = el('validationMsg');
  const drawBtn = el('drawBtn');

  const drawnTrayWrap = el('drawnTrayWrap');
  const trayCountBadge = el('trayCountBadge');
  const drawnHistoryList = el('drawnHistoryList');
  const manualCopyBox = el('manualCopyBox');
  const manualCopyArea = el('manualCopyArea');
  const copyHistoryBtn = el('copyHistoryBtn');
  const exportCsvBtn = el('exportCsvBtn');

  const controlPanel = document.querySelector('.control-panel');
  const noRepeatToggle = el('noRepeatToggle');
  const poolModeGroup = el('poolModeGroup');
  const modeListBtn = el('modeListBtn');
  const modeNumbersBtn = el('modeNumbersBtn');
  const listModePane = el('listModePane');
  const numbersModePane = el('numbersModePane');

  const sticksInput = el('sticksInput');
  const stickCountBadge = el('stickCountBadge');
  const presetGroup = el('presetGroup');
  const sampleBtns = [el('presetRollCall'), el('presetTopics'), el('presetPrizes')];
  const clearPoolBtn = el('clearPoolBtn');
  const undoPoolBtn = el('undoPoolBtn');

  const quickCountGroup = el('quickCountGroup');
  const quickCountBtns = [el('qCount10'), el('qCount20'), el('qCount30'), el('qCount40'), el('qCount50')];
  const stickCountInput = el('stickCountInput');
  const countDec = el('countDec');
  const countInc = el('countInc');

  let toastTimer = 0;
  function showToast(message, durationMs = 1800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message ?? '');
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  let choice = '';
  try { choice = matchLanguage(new URLSearchParams(location.search).get('lang')) || ''; } catch {}
  if (!choice) {
    try { choice = matchLanguage(localStorage.getItem(langStorageKey)) || ''; } catch {}
  }

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function T() {
    return messages[currentLang()] || messages.en;
  }

  function fmt(template, vars = {}) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  }

  function normalizeDigits(str) {
    return String(str ?? '').trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  }

  el('version').textContent = typeof RELEASE === 'string' ? RELEASE : 'v001';
  languageSelect.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    languageSelect.add(new Option(text.name, code));
  }

  let sharedCryptoNext = null;
  function getCryptoNext() {
    if (!sharedCryptoNext) sharedCryptoNext = StickCore.createCryptoPrng(globalThis.crypto);
    return sharedCryptoNext;
  }

  let poolMode = 'list'; // 'list' | 'numbers'
  let activeSampleKey = 'rollcall'; // 'rollcall' | 'topics' | 'prizes' | ''
  let currentPool = [];
  let drawnIdSet = new Set();
  let drawHistory = []; // [{ id, label }]
  let isValidState = true;
  let poolBackup = null;
  let riseTimer = 0;
  let hasUserInteracted = false;

  globalThis.webAppCanReload = () => !hasUserInteracted && poolMode === 'list' && Boolean(activeSampleKey) && drawHistory.length === 0;

  function sampleTextFor(key, langCode) {
    const t = messages[langCode] || messages.en;
    const map = {
      rollcall: t.sampleRollCall,
      topics: t.sampleTopics,
      prizes: t.samplePrizes
    };
    return map[key] || t.sampleRollCall;
  }

  function abortActiveRise() {
    if (riseTimer) {
      clearTimeout(riseTimer);
      riseTimer = 0;
    }
    activeStickGroup.classList.remove('is-lowered');
  }

  function setPoolModeUI(mode) {
    poolMode = mode === 'numbers' ? 'numbers' : 'list';
    modeListBtn.setAttribute('aria-checked', poolMode === 'list' ? 'true' : 'false');
    modeNumbersBtn.setAttribute('aria-checked', poolMode === 'numbers' ? 'true' : 'false');
    listModePane.hidden = poolMode !== 'list';
    numbersModePane.hidden = poolMode !== 'numbers';
  }

  function loadSafePrefs() {
    try {
      const raw = localStorage.getItem(prefsStorageKey);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (typeof p.noRepeat === 'boolean') noRepeatToggle.checked = p.noRepeat;
          if (p.mode === 'numbers' || p.mode === 'list') setPoolModeUI(p.mode);
          if (typeof p.count === 'string' && /^\d+$/.test(p.count)) stickCountInput.value = p.count;
        }
      }
    } catch {}
    activeSampleKey = 'rollcall';
    sticksInput.value = sampleTextFor('rollcall', currentLang());
  }

  function saveSafePrefs() {
    const normCount = normalizeDigits(stickCountInput.value);
    try {
      localStorage.setItem(prefsStorageKey, JSON.stringify({
        schemaVersion: 1,
        noRepeat: noRepeatToggle.checked,
        mode: poolMode,
        count: /^\d+$/.test(normCount) ? normCount : '30'
      }));
    } catch {}
  }

  function syncChips() {
    for (const btn of sampleBtns) {
      btn.classList.toggle('is-active', btn.dataset.sample === activeSampleKey);
    }
    const cVal = normalizeDigits(stickCountInput.value);
    for (const btn of quickCountBtns) {
      btn.classList.toggle('is-active', btn.dataset.count === cVal);
    }
  }

  function renderCylinderBundle(remainingCount, totalCount) {
    sticksBundleGroup.replaceChildren();
    if (!isValidState || totalCount <= 0 || remainingCount <= 0) return;

    const cap = Math.min(BUNDLE_LAYOUT.length, totalCount);
    const visualCount = remainingCount >= totalCount
      ? cap
      : Math.max(1, Math.min(cap, Math.round((remainingCount / totalCount) * cap)));

    const frag = document.createDocumentFragment();
    for (let i = 0; i < visualCount; i++) {
      const [x, angle, topY] = BUNDLE_LAYOUT[i];
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('transform', `rotate(${angle} ${x + 5} 86)`);

      const body = document.createElementNS(SVG_NS, 'rect');
      body.setAttribute('x', String(x));
      body.setAttribute('y', String(topY));
      body.setAttribute('width', '10');
      body.setAttribute('height', String(88 - topY));
      body.setAttribute('rx', '2.6');
      body.setAttribute('fill', '#e7d5b1');
      body.setAttribute('stroke', '#916e40');
      body.setAttribute('stroke-width', '1.1');

      const tip = document.createElementNS(SVG_NS, 'rect');
      tip.setAttribute('x', String(x));
      tip.setAttribute('y', String(topY));
      tip.setAttribute('width', '10');
      tip.setAttribute('height', '9.5');
      tip.setAttribute('rx', '2.2');
      tip.setAttribute('fill', '#a94131');

      g.append(body, tip);
      frag.append(g);
    }
    sticksBundleGroup.append(frag);
  }

  function renderStageAndHistory() {
    const t = T();
    syncChips();

    if (!isValidState || !currentPool.length) {
      poolSummary.textContent = '—';
      undoDrawBtn.hidden = true;
      refillBtn.hidden = true;
      activeStickGroup.setAttribute('hidden', '');
      drawStepMeta.textContent = t.readyToDraw;
      drawnValue.textContent = '—';
      emptyCylinderBox.hidden = true;
      drawnTrayWrap.hidden = true;
      drawBtn.disabled = true;
      copyHistoryBtn.disabled = true;
      exportCsvBtn.disabled = true;
      renderCylinderBundle(0, 0);
      return;
    }

    const total = currentPool.length;
    const noRepeat = noRepeatToggle.checked;
    const remaining = StickCore.getRemainingSticks(currentPool, drawnIdSet, noRepeat).length;

    poolSummary.textContent = noRepeat
      ? fmt(t.summaryNoRepeat, { rem: remaining, total })
      : fmt(t.summaryPutBack, { total });

    const hasHistory = drawHistory.length > 0;
    undoDrawBtn.hidden = !hasHistory;
    refillBtn.hidden = !hasHistory;
    copyHistoryBtn.disabled = !hasHistory;
    exportCsvBtn.disabled = !hasHistory;

    if (hasHistory) {
      const latest = drawHistory[drawHistory.length - 1];
      activeStickGroup.removeAttribute('hidden');
      drawStepMeta.textContent = fmt(t.drawStepNth, { n: drawHistory.length });
      drawnValue.textContent = latest.isNumber ? `#${latest.label}` : latest.label;
    } else {
      activeStickGroup.setAttribute('hidden', '');
      drawStepMeta.textContent = t.readyToDraw;
      drawnValue.textContent = '—';
    }

    const isEmpty = noRepeat && remaining === 0;
    emptyCylinderBox.hidden = !isEmpty;
    if (isEmpty) {
      emptyCylinderMsg.textContent = fmt(t.emptyCylinderNotice, { total });
    }
    drawBtn.disabled = isEmpty;

    renderCylinderBundle(remaining, total);

    // Drawn tray chips
    drawnHistoryList.replaceChildren();
    if (!hasHistory) {
      drawnTrayWrap.hidden = true;
    } else {
      drawnTrayWrap.hidden = false;
      trayCountBadge.textContent = String(drawHistory.length);
      const frag = document.createDocumentFragment();
      for (let i = 0; i < drawHistory.length; i++) {
        const item = drawHistory[i];
        const li = document.createElement('li');
        li.className = 'drawn-chip';
        const num = document.createElement('span');
        num.className = 'drawn-chip-num';
        num.dir = 'ltr';
        num.textContent = `#${i + 1}`;
        const lbl = document.createElement('span');
        lbl.className = 'drawn-chip-label';
        lbl.textContent = item.label;
        li.append(num, lbl);
        frag.append(li);
      }
      drawnHistoryList.append(frag);
    }
  }

  function resetDrawSessionAndValidate() {
    abortActiveRise();
    drawnIdSet.clear();
    drawHistory = [];
    manualCopyBox.hidden = true;

    const t = T();
    sticksInput.removeAttribute('aria-invalid');
    stickCountInput.removeAttribute('aria-invalid');

    const res = StickCore.buildStickPool({
      mode: poolMode,
      listText: sticksInput.value,
      countText: stickCountInput.value
    });

    if (poolMode === 'list') {
      const countVal = res.ok ? res.pool.length : (res.count || 0);
      stickCountBadge.textContent = fmt(t.stickBadge, { n: countVal });
    }

    if (!res.ok) {
      isValidState = false;
      currentPool = [];
      if (res.field === 'list') sticksInput.setAttribute('aria-invalid', 'true');
      if (res.field === 'count') stickCountInput.setAttribute('aria-invalid', 'true');

      if (res.code === 'ERR_TOO_MANY_STICKS' || res.code === 'ERR_COUNT_RANGE') {
        validationMsg.textContent = fmt(t.errStickRange, { max: res.max });
      } else if (res.code === 'ERR_COUNT_INVALID') {
        validationMsg.textContent = t.errCountInvalid;
      } else {
        validationMsg.textContent = t.errMinTwoSticks;
      }
      validationMsg.hidden = false;
      renderStageAndHistory();
      return false;
    }

    isValidState = true;
    currentPool = res.pool;
    validationMsg.hidden = true;
    validationMsg.textContent = '';
    renderStageAndHistory();
    return true;
  }

  function performDraw() {
    if (!isValidState || !currentPool.length) return;
    abortActiveRise();
    hasUserInteracted = true;
    manualCopyBox.hidden = true;

    const noRepeat = noRepeatToggle.checked;
    let res;
    try {
      res = StickCore.drawOneStick(currentPool, drawnIdSet, noRepeat, getCryptoNext());
    } catch (err) {
      if (err && err.code === 'ERR_NO_WEB_CRYPTO') {
        validationMsg.textContent = T().errNoCrypto;
        validationMsg.hidden = false;
      }
      return;
    }

    if (!res.ok) {
      renderStageAndHistory();
      return;
    }

    if (noRepeat) {
      drawnIdSet.add(res.stick.id);
    }
    drawHistory.push(res.stick);
    renderStageAndHistory();

    // Subtle tactile rise motion (skipped automatically under prefers-reduced-motion)
    const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      activeStickGroup.classList.add('is-lowered');
      void activeStickGroup.getBoundingClientRect();
      activeStickGroup.classList.remove('is-lowered');
    }
  }

  function refillCylinder() {
    abortActiveRise();
    drawnIdSet.clear();
    drawHistory = [];
    manualCopyBox.hidden = true;
    renderStageAndHistory();
  }

  function undoLastDraw() {
    if (!drawHistory.length) return;
    abortActiveRise();
    hasUserInteracted = true;
    const popped = drawHistory.pop();
    if (noRepeatToggle.checked && popped) {
      // Rebuild drawnIdSet from remaining drawHistory in case put-back mode was toggled earlier
      drawnIdSet = new Set(drawHistory.map(s => s.id));
    }
    renderStageAndHistory();
  }

  // R151 / R189 / R259: Three-tier honest clipboard helper
  let activeCopySeq = 0;
  async function copyTextHonest(textToCopy, successMsg) {
    const t = T();
    const str = String(textToCopy ?? '');
    if (!str) return false;
    const mySeq = ++activeCopySeq;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        if (mySeq !== activeCopySeq) return false;
        manualCopyBox.hidden = true;
        showToast(successMsg || t.copiedToast);
        return true;
      } catch {
        if (mySeq !== activeCopySeq) return false;
      }
    }

    const prevFocus = document.activeElement;
    let execOk = false;
    try {
      const area = document.createElement('textarea');
      area.value = str;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '0';
      area.style.opacity = '0';
      document.body.append(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, area.value.length);
      execOk = document.execCommand('copy') === true;
      area.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch {}
      }
    } catch {
      execOk = false;
    }

    if (mySeq !== activeCopySeq) return false;
    if (execOk) {
      manualCopyBox.hidden = true;
      showToast(successMsg || t.copiedToast);
      return true;
    }

    manualCopyArea.value = str;
    manualCopyBox.hidden = false;
    try {
      manualCopyArea.focus();
      manualCopyArea.select();
    } catch {}
    showToast(t.copyFailedToast, 2600);
    return false;
  }

  function translate() {
    const code = currentLang();
    const t = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appName;

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', t.shortName || t.appName);

    const manifestLink = el('manifestLink');
    if (manifestLink && location.protocol !== 'file:') {
      manifestLink.setAttribute('href', code === 'en' ? './manifest.webmanifest' : `./manifest-${code}.webmanifest`);
    }

    languageSelect.options[0].textContent = t.auto;
    languageSelect.value = choice || 'auto';

    el('language').setAttribute('aria-label', t.language);
    el('help').setAttribute('aria-label', t.help);
    el('close').setAttribute('aria-label', t.close);
    el('share').setAttribute('aria-label', t.share);
    if (controlPanel && t.settingsAria) controlPanel.setAttribute('aria-label', t.settingsAria);
    if (poolModeGroup && t.poolModeAria) poolModeGroup.setAttribute('aria-label', t.poolModeAria);
    if (presetGroup && t.presetGroupAria) presetGroup.setAttribute('aria-label', t.presetGroupAria);
    if (quickCountGroup && t.quickCountsAria) quickCountGroup.setAttribute('aria-label', t.quickCountsAria);
    if (countDec && t.decCountAria) countDec.setAttribute('aria-label', t.decCountAria);
    if (countInc && t.incCountAria) countInc.setAttribute('aria-label', t.incCountAria);

    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key]) node.textContent = t[key];
    }

    // R257: Only replace sample list when user hasn't entered custom items or drawn yet
    if (poolMode === 'list' && activeSampleKey && drawHistory.length === 0) {
      sticksInput.value = sampleTextFor(activeSampleKey, code);
      resetDrawSessionAndValidate();
    } else if (currentPool.length === 0 && !hasUserInteracted) {
      resetDrawSessionAndValidate();
    } else {
      if (poolMode === 'list' && isValidState) {
        stickCountBadge.textContent = fmt(t.stickBadge, { n: currentPool.length });
      }
      renderStageAndHistory();
    }

    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb && location.protocol !== 'file:') {
      const ver = typeof RELEASE === 'string' ? RELEASE : '';
      const params = new URLSearchParams({ app: 'pick-a-stick', v: ver, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
  }

  languageSelect.onchange = () => {
    choice = matchLanguage(languageSelect.value) || '';
    try {
      if (choice) localStorage.setItem(langStorageKey, choice);
      else localStorage.removeItem(langStorageKey);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };

  window.addEventListener('languagechange', () => {
    if (!choice) translate();
  });

  el('help').onclick = () => helpDialog.showModal();

  // R053 / R242 / R259: Share clean URL without leaking private names
  el('share').onclick = async () => {
    const t = T();
    const url = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
    const summary = isValidState && currentPool.length
      ? `${t.appName} (${fmt(t.stickBadge, { n: currentPool.length })})`
      : t.appName;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(url ? { title: t.appName, text: summary, url } : { title: t.appName, text: summary });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyTextHonest(url ? `${summary}\n${url}` : summary, t.shareCopied);
  };

  drawBtn.onclick = () => performDraw();
  undoDrawBtn.onclick = () => undoLastDraw();
  refillBtn.onclick = () => {
    hasUserInteracted = true;
    refillCylinder();
  };
  quickRefillBtn.onclick = () => {
    hasUserInteracted = true;
    refillCylinder();
  };

  copyHistoryBtn.onclick = () => {
    if (!drawHistory.length) return;
    copyTextHonest(StickCore.formatHistoryPlain(drawHistory));
  };

  exportCsvBtn.onclick = () => {
    if (!drawHistory.length) return;
    const t = T();
    const csv = StickCore.formatHistoryCsv(drawHistory, {
      draw: t.csvDrawOrder,
      stick: t.csvStick
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `drawn-sticks-${drawHistory.length}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(t.exportedCsvToast);
  };

  noRepeatToggle.onchange = () => {
    hasUserInteracted = true;
    saveSafePrefs();
    if (!noRepeatToggle.checked) {
      drawnIdSet.clear();
    } else {
      drawnIdSet = new Set(drawHistory.map(s => s.id));
    }
    renderStageAndHistory();
  };

  for (const btn of [modeListBtn, modeNumbersBtn]) {
    btn.onclick = () => {
      if (btn.dataset.mode === poolMode) return;
      hasUserInteracted = true;
      setPoolModeUI(btn.dataset.mode);
      saveSafePrefs();
      resetDrawSessionAndValidate();
    };
  }

  for (const btn of sampleBtns) {
    btn.onclick = () => {
      hasUserInteracted = true;
      if (!activeSampleKey && sticksInput.value.trim()) {
        poolBackup = { text: sticksInput.value, sampleKey: '' };
        undoPoolBtn.hidden = false;
      } else {
        poolBackup = null;
        undoPoolBtn.hidden = true;
      }
      activeSampleKey = btn.dataset.sample;
      sticksInput.value = sampleTextFor(activeSampleKey, currentLang());
      resetDrawSessionAndValidate();
    };
  }

  sticksInput.addEventListener('input', () => {
    hasUserInteracted = true;
    activeSampleKey = '';
    poolBackup = null;
    undoPoolBtn.hidden = true;
    resetDrawSessionAndValidate();
  });

  clearPoolBtn.onclick = () => {
    if (!sticksInput.value.trim()) return;
    hasUserInteracted = true;
    poolBackup = { text: sticksInput.value, sampleKey: activeSampleKey };
    activeSampleKey = '';
    sticksInput.value = '';
    undoPoolBtn.hidden = false;
    resetDrawSessionAndValidate();
  };

  undoPoolBtn.onclick = () => {
    if (!poolBackup) return;
    sticksInput.value = poolBackup.text;
    activeSampleKey = poolBackup.sampleKey;
    poolBackup = null;
    undoPoolBtn.hidden = true;
    resetDrawSessionAndValidate();
  };

  for (const btn of quickCountBtns) {
    btn.onclick = () => {
      hasUserInteracted = true;
      stickCountInput.value = btn.dataset.count;
      saveSafePrefs();
      resetDrawSessionAndValidate();
    };
  }

  function stepCount(delta) {
    hasUserInteracted = true;
    const norm = normalizeDigits(stickCountInput.value);
    const cur = /^\d+$/.test(norm) ? Number(norm) : 30;
    const next = Math.min(StickCore.MAX_STICKS, Math.max(2, cur + delta));
    stickCountInput.value = String(next);
    saveSafePrefs();
    resetDrawSessionAndValidate();
  }

  countDec.onclick = () => stepCount(-1);
  countInc.onclick = () => stepCount(1);

  stickCountInput.addEventListener('input', () => {
    hasUserInteracted = true;
    saveSafePrefs();
    resetDrawSessionAndValidate();
  });

  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== ' ' || e.repeat) return;
    if (helpDialog && helpDialog.open) return;
    const active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(active.tagName)) return;
    e.preventDefault();
    if (!drawBtn.disabled) performDraw();
  });

  loadSafePrefs();
  translate();
})();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
