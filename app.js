(() => {
  'use strict';

  const state = {
    deck: null,
    originalDeck: null,
    selected: 0,
    inPresent: false,
    direction: 1,
    storageKey: '',
    saveTimer: null,
    localStorageAvailable: true
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    topbar: $('topbar'),
    appShell: $('appShell'),
    deckTitle: $('deckTitle'),
    thumbnailRail: $('thumbnailRail'),
    editorSlideFrame: $('editorSlideFrame'),
    slideTypeSelect: $('slideTypeSelect'),
    speakerNote: $('speakerNote'),
    localWarning: $('localWarning'),
    presentStage: $('presentStage'),
    presentCanvas: $('presentCanvas'),
    slideCounter: $('slideCounter'),
    progressFill: $('progressFill'),
    presentBtn: $('presentBtn'),
    exportPdfBtn: $('exportPdfBtn'),
    downloadJsonBtn: $('downloadJsonBtn'),
    resetDeckBtn: $('resetDeckBtn'),
    addSlideBtn: $('addSlideBtn'),
    duplicateSlideBtn: $('duplicateSlideBtn'),
    deleteSlideBtn: $('deleteSlideBtn'),
    moveUpBtn: $('moveUpBtn'),
    moveDownBtn: $('moveDownBtn'),
    prevSlideBtn: $('prevSlideBtn'),
    nextSlideBtn: $('nextSlideBtn')
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    computeTopOffset();
    window.addEventListener('resize', computeTopOffset);
    try {
      const deck = await loadContentJson();
      state.originalDeck = deepClone(deck);
      state.storageKey = `flowpitch:${deck.meta.deckId}:draft`;
      state.localStorageAvailable = testStorage();
      state.deck = loadSavedDeck() || deepClone(deck);
      bindControls();
      renderAll();
    } catch (error) {
      showLoadFailure(error);
    }
  }

  function computeTopOffset() {
    const height = els.topbar ? els.topbar.offsetHeight : 72;
    document.documentElement.style.setProperty('--topOffset', `${height}px`);
  }

  async function loadContentJson() {
    try {
      const response = await fetch('content.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (fetchError) {
      return new Promise((resolve, reject) => {
        try {
          const xhr = new XMLHttpRequest();
          xhr.overrideMimeType('application/json');
          xhr.open('GET', 'content.json', true);
          xhr.onload = () => {
            if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) {
              try { resolve(JSON.parse(xhr.responseText)); } catch (parseError) { reject(parseError); }
            } else {
              reject(fetchError);
            }
          };
          xhr.onerror = () => reject(fetchError);
          xhr.send(null);
        } catch (xhrError) {
          reject(xhrError);
        }
      });
    }
  }

  function showLoadFailure(error) {
    els.appShell.innerHTML = `<section class="load-failure"><h1>content.json could not be loaded.</h1><p>Open this folder through a simple local server, then reload index.html. Example: <code>python -m http.server</code></p><p>${escapeHtml(error.message || String(error))}</p></section>`;
  }

  function bindControls() {
    els.presentBtn.addEventListener('click', enterPresentMode);
    els.exportPdfBtn.addEventListener('click', exportPdf);
    els.downloadJsonBtn.addEventListener('click', downloadJson);
    els.resetDeckBtn.addEventListener('click', resetDeck);
    els.addSlideBtn.addEventListener('click', addSlide);
    els.duplicateSlideBtn.addEventListener('click', duplicateSlide);
    els.deleteSlideBtn.addEventListener('click', deleteSlide);
    els.moveUpBtn.addEventListener('click', () => moveSlide(-1));
    els.moveDownBtn.addEventListener('click', () => moveSlide(1));
    els.prevSlideBtn.addEventListener('click', () => navigatePresent(-1));
    els.nextSlideBtn.addEventListener('click', () => navigatePresent(1));

    els.editorSlideFrame.addEventListener('input', handleEditableInput);
    els.editorSlideFrame.addEventListener('blur', handleEditableBlur, true);
    els.editorSlideFrame.addEventListener('paste', handlePlainTextPaste);

    els.slideTypeSelect.addEventListener('change', () => {
      const slide = currentSlide();
      slide.type = els.slideTypeSelect.value;
      normalizeSlide(slide);
      saveNow();
      renderAll();
    });

    els.speakerNote.addEventListener('input', () => {
      currentSlide().note = els.speakerNote.value;
      debounceSave();
    });

    document.addEventListener('keydown', handleKeys);
    els.presentStage.addEventListener('mousemove', (event) => {
      const x = Math.round((event.clientX / window.innerWidth) * 100);
      const y = Math.round((event.clientY / window.innerHeight) * 100);
      els.presentStage.style.setProperty('--mx', `${x}%`);
      els.presentStage.style.setProperty('--my', `${y}%`);
    });
  }

  function handleKeys(event) {
    if (!state.inPresent) return;
    if (event.key === 'Escape') exitPresentMode();
    if (event.key === 'ArrowRight' || event.key === ' ') {
      event.preventDefault();
      navigatePresent(1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      navigatePresent(-1);
    }
  }

  function handleEditableInput(event) {
    const target = event.target.closest('[data-edit-path]');
    if (!target) return;
    setByPath(state.deck, target.dataset.editPath, cleanEditableText(target));
    debounceSave();
  }

  function handleEditableBlur(event) {
    const target = event.target.closest('[data-edit-path]');
    if (!target) return;
    setByPath(state.deck, target.dataset.editPath, cleanEditableText(target));
    saveNow();
    renderThumbnails();
  }

  function handlePlainTextPaste(event) {
    const target = event.target.closest('[contenteditable="true"]');
    if (!target) return;
    event.preventDefault();
    const text = (event.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
  }

  function renderAll() {
    if (!state.deck) return;
    els.deckTitle.textContent = state.deck.meta.title || 'FlowPitch';
    renderEditorSlide();
    renderThumbnails();
    renderInspector();
    setWarning();
  }

  function renderEditorSlide() {
    const html = renderSlide(currentSlide(), state.selected, 'edit');
    els.editorSlideFrame.innerHTML = html;
  }

  function renderThumbnails() {
    els.thumbnailRail.innerHTML = state.deck.slides.map((slide, index) => `
      <button class="thumb ${index === state.selected ? 'is-selected' : ''}" type="button" data-index="${index}" aria-label="Select slide ${index + 1}">
        <div class="thumb-number">${String(index + 1).padStart(2, '0')}</div>
        ${renderSlide(slide, index, 'thumbnail')}
      </button>
    `).join('');
    els.thumbnailRail.querySelectorAll('.thumb').forEach((button) => {
      button.addEventListener('click', () => {
        state.selected = Number(button.dataset.index);
        renderAll();
      });
    });
  }

  function renderInspector() {
    const slide = currentSlide();
    els.slideTypeSelect.value = slide.type || 'content';
    els.speakerNote.value = slide.note || '';
  }

  function renderSlide(slide, index, mode = 'present') {
    normalizeSlide(slide);
    const editClass = mode === 'edit' ? 'is-edit' : '';
    const activeClass = mode === 'present' || mode === 'pdf' ? 'is-active' : '';
    const attrs = `class="slide slide--${escapeAttr(slide.type)} ${editClass} ${activeClass}" data-slide-index="${index}"`;
    const inner = renderByType(slide, index, mode);
    return `<article ${attrs}>${inner}</article>`;
  }

  function renderByType(slide, index, mode) {
    switch (slide.type) {
      case 'title': return renderTitleSlide(slide, index, mode);
      case 'purpose': return renderPurposeSlide(slide, index, mode);
      case 'section': return renderSectionSlide(slide, index, mode);
      case 'cards': return renderCardsSlide(slide, index, mode);
      case 'closing': return renderClosingSlide(slide, index, mode);
      case 'proof': return renderProofSlide(slide, index, mode);
      case 'process': return renderProcessSlide(slide, index, mode);
      case 'beforeAfter': return renderBeforeAfterSlide(slide, index, mode);
      default: return renderContentSlide(slide, index, mode);
    }
  }

  function editable(path, value, className, tag = 'div', mode = 'present', extra = '') {
    const editableAttrs = mode === 'edit' ? `contenteditable="true" spellcheck="true" data-edit-path="${escapeAttr(path)}"` : `data-edit-path="${escapeAttr(path)}"`;
    return `<${tag} class="${className}" ${editableAttrs} ${extra}>${escapeHtml(value || '')}</${tag}>`;
  }

  function withAnim(html, delay = 0) {
    return `<div data-animate style="--d:${delay}ms">${html}</div>`;
  }

  function renderTitleSlide(slide, i, mode) {
    return `
      <div class="title-top">
        <div class="title-kicker-wrap">
          ${editable(`slides.${i}.kicker`, slide.kicker, 'kicker', 'div', mode, 'data-animate style="--d:40ms"')}
          ${editable(`slides.${i}.headline`, slide.headline, 'title-main-headline', 'h1', mode, 'data-animate style="--d:130ms"')}
        </div>
        ${editable(`slides.${i}.metaLine`, slide.metaLine, 'title-meta', 'div', mode, 'data-animate style="--d:220ms"')}
      </div>
      <div class="title-center">
        ${editable(`slides.${i}.eyebrow`, slide.eyebrow, 'eyebrow', 'div', mode, 'data-animate style="--d:260ms"')}
        ${editable(`slides.${i}.subject`, slide.subject, 'subject', 'div', mode, 'data-animate style="--d:340ms"')}
        ${editable(`slides.${i}.descriptor`, slide.descriptor, 'descriptor', 'div', mode, 'data-animate style="--d:430ms"')}
        ${editable(`slides.${i}.subheadline`, slide.subheadline, 'subheadline', 'p', mode, 'data-animate style="--d:520ms"')}
        <div class="title-metrics">${(slide.metrics || []).map((metric, m) => `
          <div class="metric" data-animate style="--d:${620 + m * 100}ms">
            ${editable(`slides.${i}.metrics.${m}.value`, metric.value, 'metric-value', 'div', mode, 'data-count')}
            ${editable(`slides.${i}.metrics.${m}.label`, metric.label, 'metric-label', 'div', mode)}
          </div>`).join('')}</div>
      </div>
      <div></div>
      <div class="nav-tabs" data-animate style="--d:890ms">${(slide.nav || []).map((item, n) => editable(`slides.${i}.nav.${n}`, item, 'nav-item', 'div', mode)).join('')}</div>
      <div class="title-bottom">
        ${editable(`slides.${i}.sectionLabel`, slide.sectionLabel, 'section-label', 'div', mode, 'data-animate style="--d:990ms"')}
      </div>
    `;
  }

  function renderPurposeSlide(slide, i, mode) {
    return `
      <div class="purpose-header">
        ${editable(`slides.${i}.headline`, slide.headline, '', 'h1', mode, 'data-animate style="--d:70ms"')}
        ${editable(`slides.${i}.subheadline`, slide.subheadline, 'subheadline', 'p', mode, 'data-animate style="--d:170ms"')}
      </div>
      <div class="purpose-grid" data-animate style="--d:290ms">${(slide.cards || []).map((card, c) => `
        <div class="purpose-card" data-animate style="--d:${360 + c * 90}ms">
          ${editable(`slides.${i}.cards.${c}.title`, card.title, 'purpose-card-title', 'div', mode)}
          ${editable(`slides.${i}.cards.${c}.body`, card.body, 'purpose-card-body', 'div', mode)}
        </div>`).join('')}</div>
      <div class="opening">
        ${editable(`slides.${i}.eyebrow`, slide.eyebrow, 'eyebrow', 'div', mode, 'data-animate style="--d:770ms"')}
        <div class="quote-row" data-animate style="--d:850ms"><span class="gold-rule"></span>${editable(`slides.${i}.quote`, slide.quote, 'quote-text', 'div', mode)}</div>
      </div>
    `;
  }

  function renderSectionSlide(slide, i, mode) {
    return `
      <div class="anchor-quote" data-animate style="--d:80ms"><span class="gold-rule"></span>${editable(`slides.${i}.quote`, slide.quote, 'quote-text', 'div', mode)}</div>
      <div class="supporting-line" data-animate style="--d:260ms">${editable(`slides.${i}.supportingLine`, slide.supportingLine, 'supporting-line', 'div', mode)}</div>
      <div class="rule" data-animate style="--d:420ms"></div>
      <div class="section-content">
        ${editable(`slides.${i}.eyebrow`, slide.eyebrow, 'eyebrow', 'div', mode, 'data-animate style="--d:560ms"')}
        ${editable(`slides.${i}.headline`, slide.headline, '', 'h1', mode, 'data-animate style="--d:650ms"')}
        ${editable(`slides.${i}.subheadline`, slide.subheadline, 'subheadline', 'p', mode, 'data-animate style="--d:740ms"')}
      </div>
    `;
  }

  function renderCardsSlide(slide, i, mode) {
    return `
      <div class="cards-header">
        ${editable(`slides.${i}.headline`, slide.headline, '', 'h1', mode, 'data-animate style="--d:60ms"')}
        ${editable(`slides.${i}.subheadline`, slide.subheadline, 'subheadline', 'p', mode, 'data-animate style="--d:150ms"')}
      </div>
      <div class="feature-stack">${(slide.cards || []).map((card, c) => `
        <section class="feature-card" data-animate style="--d:${260 + c * 140}ms">
          ${editable(`slides.${i}.cards.${c}.eyebrow`, card.eyebrow, 'card-eyebrow', 'div', mode)}
          <div class="feature-card-tags">${(card.tags || []).map((tag, t) => editable(`slides.${i}.cards.${c}.tags.${t}`, tag, 'tag', 'span', mode)).join('')}</div>
          ${editable(`slides.${i}.cards.${c}.title`, card.title, 'feature-card-title', 'div', mode)}
          ${editable(`slides.${i}.cards.${c}.body`, card.body, 'feature-card-body', 'div', mode)}
        </section>`).join('')}</div>
    `;
  }

  function renderClosingSlide(slide, i, mode) {
    return `
      <div class="closing-inner">
        ${editable(`slides.${i}.eyebrow`, slide.eyebrow, 'eyebrow', 'div', mode, 'data-animate style="--d:80ms"')}
        <div class="closing-quote" data-animate style="--d:230ms">
          ${editable(`slides.${i}.quoteBefore`, slide.quoteBefore, 'quote-part', 'span', mode)}<span class="emphasis">${editable(`slides.${i}.quoteEmphasis`, slide.quoteEmphasis, 'quote-part emphasis', 'span', mode)}</span>${editable(`slides.${i}.quoteAfter`, slide.quoteAfter, 'quote-part', 'span', mode)}
        </div>
        ${editable(`slides.${i}.footer`, slide.footer, 'closing-footer', 'div', mode, 'data-animate style="--d:430ms"')}
        ${editable(`slides.${i}.cta`, slide.cta, 'cta-pill', 'div', mode, 'data-animate style="--d:610ms"')}
      </div>
    `;
  }

  function renderContentSlide(slide, i, mode) {
    return `
      ${editable(`slides.${i}.eyebrow`, slide.eyebrow, 'eyebrow', 'div', mode, 'data-animate style="--d:80ms"')}
      ${editable(`slides.${i}.headline`, slide.headline, '', 'h1', mode, 'data-animate style="--d:160ms"')}
      ${editable(`slides.${i}.subheadline`, slide.subheadline, 'subheadline', 'p', mode, 'data-animate style="--d:250ms"')}
      <div class="generic-list">${(slide.bullets || []).map((bullet, b) => editable(`slides.${i}.bullets.${b}`, bullet, 'generic-item', 'div', mode, `data-animate style="--d:${340 + b * 90}ms"`)).join('')}</div>
    `;
  }

  function renderProofSlide(slide, i, mode) {
    return `
      ${editable(`slides.${i}.headline`, slide.headline, '', 'h1', mode, 'data-animate style="--d:80ms"')}
      ${editable(`slides.${i}.subheadline`, slide.subheadline, 'subheadline', 'p', mode, 'data-animate style="--d:170ms"')}
      <div class="title-metrics">${(slide.metrics || []).map((metric, m) => `<div class="metric" data-animate style="--d:${280 + m * 110}ms">${editable(`slides.${i}.metrics.${m}.value`, metric.value, 'metric-value', 'div', mode, 'data-count')}${editable(`slides.${i}.metrics.${m}.label`, metric.label, 'metric-label', 'div', mode)}</div>`).join('')}</div>
    `;
  }

  function renderProcessSlide(slide, i, mode) {
    return `
      ${editable(`slides.${i}.headline`, slide.headline, '', 'h1', mode, 'data-animate style="--d:80ms"')}
      <div class="process-list">${(slide.steps || []).map((step, s) => `<div data-animate style="--d:${180 + s * 110}ms">${editable(`slides.${i}.steps.${s}.title`, step.title, 'purpose-card-title', 'div', mode)}${editable(`slides.${i}.steps.${s}.body`, step.body, 'purpose-card-body', 'div', mode)}</div>`).join('')}</div>
    `;
  }

  function renderBeforeAfterSlide(slide, i, mode) {
    const left = slide.left || { title: '', bullets: [] };
    const right = slide.right || { title: '', bullets: [] };
    return `
      ${editable(`slides.${i}.headline`, slide.headline, '', 'h1', mode, 'data-animate style="--d:80ms"')}
      <div class="before-after">
        <section class="before-after-panel" data-animate style="--d:220ms">${editable(`slides.${i}.left.title`, left.title, 'feature-card-title', 'div', mode)}${(left.bullets || []).map((b, n) => editable(`slides.${i}.left.bullets.${n}`, b, 'feature-card-body', 'div', mode)).join('')}</section>
        <div class="ba-arrow" data-animate style="--d:350ms">→</div>
        <section class="before-after-panel" data-animate style="--d:430ms">${editable(`slides.${i}.right.title`, right.title, 'feature-card-title', 'div', mode)}${(right.bullets || []).map((b, n) => editable(`slides.${i}.right.bullets.${n}`, b, 'feature-card-body', 'div', mode)).join('')}</section>
      </div>
    `;
  }

  function enterPresentMode() {
    state.inPresent = true;
    els.presentStage.hidden = false;
    els.appShell.setAttribute('aria-hidden', 'true');
    els.topbar.style.display = 'none';
    document.body.classList.add('is-presenting');
    renderPresentSlide(true);
    if (els.presentStage.requestFullscreen) {
      els.presentStage.requestFullscreen().catch(() => {});
    }
  }

  function exitPresentMode() {
    state.inPresent = false;
    els.presentStage.hidden = true;
    els.appShell.removeAttribute('aria-hidden');
    els.topbar.style.display = '';
    document.body.classList.remove('is-presenting');
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    renderAll();
  }

  function navigatePresent(delta) {
    const next = clamp(state.selected + delta, 0, state.deck.slides.length - 1);
    if (next === state.selected) return;
    state.direction = delta;
    state.selected = next;
    renderPresentSlide(false);
  }

  function renderPresentSlide(first = false) {
    els.presentCanvas.style.setProperty('--slideDir', `${state.direction * 36}px`);
    const slideHtml = renderSlide(currentSlide(), state.selected, 'present');
    els.presentCanvas.innerHTML = slideHtml;
    const slideEl = els.presentCanvas.querySelector('.slide');
    slideEl.classList.remove('is-active');
    requestAnimationFrame(() => {
      slideEl.classList.add('is-active');
      animateCounters(slideEl);
    });
    els.slideCounter.textContent = `${String(state.selected + 1).padStart(2, '0')} / ${String(state.deck.slides.length).padStart(2, '0')}`;
    els.progressFill.style.width = `${((state.selected + 1) / state.deck.slides.length) * 100}%`;
    if (first) state.direction = 1;
  }

  function animateCounters(root) {
    root.querySelectorAll('[data-count]').forEach((node) => {
      const text = node.textContent.trim();
      const match = text.match(/^(\D*)(\d+(?:\.\d+)?)(.*)$/);
      if (!match || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const [, prefix, number, suffix] = match;
      const target = Number(number);
      const decimals = number.includes('.') ? number.split('.')[1].length : 0;
      const duration = 850;
      const start = performance.now();
      const tick = (now) => {
        const p = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        node.textContent = `${prefix}${(target * eased).toFixed(decimals)}${suffix}`;
        if (p < 1) requestAnimationFrame(tick);
        else node.textContent = text;
      };
      requestAnimationFrame(tick);
    });
  }

  async function exportPdf() {
    const button = els.exportPdfBtn;
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Exporting…';
    document.body.classList.add('exportingPdf');
    try {
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [1920, 1080], compress: true });
      for (let i = 0; i < state.deck.slides.length; i += 1) {
        const stage = document.createElement('div');
        stage.id = 'pdfStage';
        stage.innerHTML = renderSlide(state.deck.slides[i], i, 'pdf');
        document.body.appendChild(stage);
        await nextFrame();
        const canvas = await window.html2canvas(stage, {
          backgroundColor: '#f7f5ef',
          scale: Math.max(window.devicePixelRatio || 1, 2),
          useCORS: true
        });
        const image = canvas.toDataURL('image/png');
        if (i > 0) pdf.addPage([1920, 1080], 'landscape');
        pdf.addImage(image, 'PNG', 0, 0, 1920, 1080);
        stage.remove();
      }
      pdf.save('FlowPitch.pdf');
    } catch (error) {
      alert('PDF export needs access to cdnjs.cloudflare.com for html2canvas and jsPDF, or those libraries must be self-hosted.\n\n' + (error.message || error));
    } finally {
      document.querySelectorAll('#pdfStage').forEach((node) => node.remove());
      document.body.classList.remove('exportingPdf');
      button.disabled = false;
      button.textContent = original;
    }
  }

  function loadScript(src) {
    if ([...document.scripts].some((s) => s.src === src)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Could not load ${src}`));
      document.head.appendChild(script);
    });
  }

  function nextFrame() { return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); }

  function addSlide() {
    const slide = {
      type: 'content',
      eyebrow: 'NEW SECTION',
      headline: 'Editable headline',
      subheadline: 'Add the core message for this slide.',
      bullets: ['Editable point one', 'Editable point two', 'Editable point three'],
      note: 'Add speaker notes here.'
    };
    state.deck.slides.splice(state.selected + 1, 0, slide);
    state.selected += 1;
    saveNow();
    renderAll();
  }

  function duplicateSlide() {
    state.deck.slides.splice(state.selected + 1, 0, deepClone(currentSlide()));
    state.selected += 1;
    saveNow();
    renderAll();
  }

  function deleteSlide() {
    if (state.deck.slides.length === 1) {
      state.deck.slides[0] = {
        type: 'content',
        eyebrow: 'PLACEHOLDER',
        headline: 'Editable headline',
        subheadline: 'This is the only slide. Edit this text directly.',
        bullets: ['Editable point'],
        note: ''
      };
      state.selected = 0;
    } else {
      state.deck.slides.splice(state.selected, 1);
      state.selected = Math.min(state.selected, state.deck.slides.length - 1);
    }
    saveNow();
    renderAll();
  }

  function moveSlide(delta) {
    const to = state.selected + delta;
    if (to < 0 || to >= state.deck.slides.length) return;
    const slides = state.deck.slides;
    [slides[state.selected], slides[to]] = [slides[to], slides[state.selected]];
    state.selected = to;
    saveNow();
    renderAll();
  }

  function resetDeck() {
    if (state.localStorageAvailable) localStorage.removeItem(state.storageKey);
    state.deck = deepClone(state.originalDeck);
    state.selected = 0;
    renderAll();
  }

  function downloadJson() {
    const blob = new Blob([JSON.stringify(state.deck, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'content.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function saveNow() {
    if (!state.localStorageAvailable) return;
    try { localStorage.setItem(state.storageKey, JSON.stringify(state.deck)); }
    catch { state.localStorageAvailable = false; setWarning(); }
  }

  function debounceSave() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      saveNow();
      renderThumbnails();
    }, 500);
  }

  function loadSavedDeck() {
    if (!state.localStorageAvailable) return null;
    try {
      const raw = localStorage.getItem(state.storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function testStorage() {
    try {
      const key = '__flowpitch_test__';
      localStorage.setItem(key, '1');
      localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  function setWarning() {
    els.localWarning.textContent = state.localStorageAvailable ? '' : 'Local storage is unavailable. Edits work in memory, but reloads may not preserve them.';
  }

  function currentSlide() { return state.deck.slides[state.selected]; }
  function deepClone(value) { return JSON.parse(JSON.stringify(value)); }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  function cleanEditableText(node) {
    return node.innerText.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  function pathParts(path) {
    return path.replace(/^deck\./, '').split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part));
  }

  function setByPath(root, path, value) {
    const parts = pathParts(path);
    let obj = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      obj = obj[parts[i]];
      if (obj === undefined || obj === null) return;
    }
    obj[parts[parts.length - 1]] = value;
  }

  function normalizeSlide(slide) {
    slide.type = slide.type || 'content';
    if (!slide.headline && slide.type !== 'closing') slide.headline = 'Editable headline';
    if (slide.type === 'purpose' && !Array.isArray(slide.cards)) slide.cards = [];
    if (slide.type === 'cards' && !Array.isArray(slide.cards)) slide.cards = [];
    if (slide.type === 'proof' && !Array.isArray(slide.metrics)) slide.metrics = [{ value: 'Metric', label: 'Label' }];
    if (slide.type === 'process' && !Array.isArray(slide.steps)) slide.steps = [{ title: 'Step title', body: 'Step body' }];
    if (slide.type === 'beforeAfter') {
      slide.left = slide.left || { title: 'Before', bullets: ['Point'] };
      slide.right = slide.right || { title: 'After', bullets: ['Point'] };
    }
    if (slide.type === 'content' && !Array.isArray(slide.bullets)) slide.bullets = ['Editable point'];
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function escapeAttr(value) { return escapeHtml(value).replaceAll('`', '&#096;'); }
})();
