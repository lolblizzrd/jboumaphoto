(() => {
  'use strict';
  const $ = (selector, context = document) => context.querySelector(selector);
  const $$ = (selector, context = document) => Array.from(context.querySelectorAll(selector));
  const { collections, highlights } = window.PORTFOLIO;
  const byId = new Map(collections.map(c => [c.id, c]));
  const photos = new Map();
  for (const c of collections) {
    for (const p of c.photos) photos.set(p.id, { ...p, category: c.name });
  }
  const photoPath = (p, suffix = '') => 'assets/photos/' + p.id + suffix + '.webp';
  const clampedIndex = (i, n) => ((i % n) + n) % n;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width: 36.5rem)');
  const medium = matchMedia('(max-width: 57rem)');
  const mobileMenu = matchMedia('(max-width: 47.99rem)');
  const hero = $('#home'), mast = $('#mast'), menu = $('#menu');
  const menuButton = $('.menu-toggle'), portfolio = $('#portfolio');
  const viewer = $('#viewer');
  const filters = $$('.filters a');
  const body = document.body;
  let active = 'highlights', items = [], showIndex = 0, requestId = 0;
  let lastFocused = null, imageIndex = -1;

  function scrollToSection(part, instant = false) {
    const target = document.getElementById(part);
    if (!target) return;
    target.scrollIntoView({ behavior: instant || reduced.matches ? 'instant' : 'smooth', block: 'start' });
  }
  function setMenu(open) {
    mast.classList.toggle('open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.hidden = !open;
    body.classList.toggle('nav-open', open);
    if ('inert' in HTMLElement.prototype) {
      $('main').inert = open;
      $('footer').inert = open;
    }
  }
  menuButton.addEventListener('click', () => setMenu(menu.hidden));
  mobileMenu.addEventListener('change', () => setMenu(false));
  $('#year').textContent = String(new Date().getFullYear());

  let ticking = false;
  const sections = ['home', 'portfolio', 'about', 'contact'].map(s => document.getElementById(s));
  const navLinks = $$('.main-links a, .mast-actions .book');
  function updateNavigation() {
    const y = window.scrollY;
    mast.classList.toggle('solid', y > 34);
    let part = 'home';
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= Math.min(window.innerHeight * .36, 300)) part = section.id;
    }
    if (window.innerHeight + y >= document.documentElement.scrollHeight - 4) part = 'contact';
    for (const a of navLinks) {
      if (a.hash === '#' + part) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    ticking = false;
  }
  function scheduleNavigation() {
    if (!ticking) { ticking = true; requestAnimationFrame(updateNavigation); }
  }
  addEventListener('scroll', scheduleNavigation, { passive: true });
  addEventListener('resize', scheduleNavigation, { passive: true });

  // Only load a different cover on a visitor's interaction with its control.
  const frames = $$('.frames button');
  const backdrop = $('#backdrop');
  function prepareCover(i) {
    const collection = collections[i], photo = collection.photos[0];
    let image = $('[data-category="' + collection.id + '"]', backdrop);
    if (!image) {
      image = new Image();
      image.className = 'cover';
      image.draggable = false;
      image.dataset.category = collection.id;
      image.setAttribute('aria-hidden', 'true');
      image.alt = photo.description;
      image.width = photo.width;
      image.height = photo.height;
      image.sizes = '100vw';
      image.srcset = photoPath(photo, '-sm') + ' ' + photo.previewWidth + 'w, ' + photoPath(photo) + ' ' + photo.width + 'w';
      image.src = photoPath(photo);
      backdrop.append(image);
    }
    return image;
  }
  async function showCover(i) {
    i = clampedIndex(i, collections.length);
    const token = ++requestId;
    const collection = collections[i];
    showIndex = i;
    frames.forEach((frame, n) => frame.setAttribute('aria-pressed', String(n === i)));
    const image = prepareCover(i);
    if (!image.complete || !image.naturalWidth) {
      try { await image.decode(); }
      catch {
        if (requestId !== token) return;
        image.srcset = '';
        image.src = photoPath(collection.photos[0], '-sm');
        try { await image.decode(); } catch { image.src = photoPath(collection.photos[0], '-thumb'); }
      }
    }
    if (requestId !== token || image.classList.contains('current')) return;
    $$('.cover', backdrop).forEach(img => {
      img.classList.toggle('current', img === image);
      img.setAttribute('aria-hidden', String(img !== image));
    });
    $('#collection-title').textContent = collection.name;
    $('#location').textContent = collection.location;
    $('#view-gallery').href = '#portfolio/' + collection.id;
    const heading = $('.hero-heading');
    heading.classList.remove('change');
    void heading.offsetWidth;
    heading.classList.add('change');
  }
  frames.forEach((button, i) => {
    button.addEventListener('click', () => showCover(i));
    button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') prepareCover(i); });
    button.addEventListener('focus', () => prepareCover(i));
  });
  for (const [selector, delta] of [['.back', -1], ['.forward', 1]]) {
    const button = $(selector, hero);
    button.addEventListener('click', () => showCover(showIndex + delta));
    button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') prepareCover(clampedIndex(showIndex + delta, collections.length)); });
  }
  function swipe(node, onSwipe) {
    let start = null;
    node.addEventListener('touchstart', e => {
      start = e.touches.length === 1 ? e.touches[0] : null;
    }, { passive: true });
    node.addEventListener('touchcancel', () => { start = null; }, { passive: true });
    node.addEventListener('touchend', e => {
      if (!start || e.touches.length > 0) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.55 && (window.visualViewport?.scale || 1) <= 1) onSwipe(dx < 0 ? 1 : -1);
      start = null;
    }, { passive: true });
  }
  swipe(hero, delta => showCover(showIndex + delta));
  swipe($('#viewer-image'), delta => stepPhoto(delta));

  // Group images into rows with similar heights while retaining their aspect ratios.
  function rowsFor(list) {
    if (small.matches) return list.map(photo => [photo]);
    const ideal = medium.matches ? 2.65 : 3.65;
    const limit = medium.matches ? 3 : 4;
    const cost = new Array(list.length + 1).fill(Infinity);
    const end = [];
    cost[list.length] = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      let sum = 0;
      for (let j = i; j < Math.min(list.length, i + limit); j++) {
        sum += list[j].width / list[j].height;
        const score = (sum / ideal - 1) ** 2 + (sum < 1.25 ? 2 : 0) + cost[j + 1];
        if (score < cost[i]) { cost[i] = score; end[i] = j + 1; }
      }
    }
    const rows = [];
    for (let i = 0; i < list.length; i = end[i]) rows.push(list.slice(i, end[i]));
    return rows;
  }
  const photoGrid = $('#photos');
  function renderGrid() {
    const fragment = document.createDocumentFragment();
    const rows = rowsFor(items);
    for (const group of rows) {
      const row = document.createElement('div');
      row.className = 'row';
      const total = group.reduce((s, p) => s + p.width / p.height, 0);
      for (const p of group) {
        const ratio = p.width / p.height;
        const link = document.createElement('a');
        link.className = 'tile';
        link.href = '#portfolio/' + active + '/' + p.id;
        link.style.setProperty('--ratio', ratio);
        link.setAttribute('aria-label', 'View ' + p.title + ' — ' + p.description);
        link.setAttribute('aria-haspopup', 'dialog');
        const img = document.createElement('img');
        img.alt = p.description;
        img.width = p.width; img.height = p.height;
        img.loading = 'lazy'; img.decoding = 'async';
        img.sizes = Math.min(100,Math.ceil(ratio / total * 94)) + 'vw';
        img.srcset = photoPath(p, '-sm') + ' ' + p.previewWidth + 'w, ' + photoPath(p) + ' ' + p.width + 'w';
        img.src = photoPath(p, '-sm');
        const label = document.createElement('span');
        label.innerHTML = '<svg aria-hidden="true"><use href="#expand"></use></svg>';
        label.prepend(document.createTextNode(p.title));
        link.append(img,label);
        row.append(link);
      }
      fragment.append(row);
    }
    photoGrid.replaceChildren(fragment);
  }
  function filterPortfolio(key) {
    if (active === key && items.length) return;
    active = byId.has(key) ? key : 'highlights';
    const ids = byId.get(active)?.photos.map(p => p.id) || highlights;
    items = ids.map(id => photos.get(id));
    filters.forEach(f => {
      if (f.dataset.filter === active) f.setAttribute('aria-current', 'true');
      else f.removeAttribute('aria-current');
    });
    $('#grid-status').textContent = (byId.get(active)?.name || 'Highlights') + ', ' + items.length + ' photographs.';
    const next = collections[(collections.findIndex(c => c.id === active) + 1) % collections.length];
    const cta = $('.next-gallery');
    cta.textContent = 'View ' + next.name.toLowerCase();
    cta.href = '#portfolio/' + next.id;
    $('.return-gallery').hidden = active === 'highlights';
    renderGrid();
  }
  [small,medium].forEach(q => q.addEventListener('change', () => {
    if (items.length) renderGrid();
  }));

  // Photo details and links stay bound to the active collection.
  const detailPanel = $('#details'), info = $('.viewer-info');
  const padNumber = n => String(n).padStart(2, '0');
  const stage = $('#viewer-image');
  function toggleInfo(show) {
    detailPanel.hidden = !show;
    info.setAttribute('aria-expanded', String(show));
  }
  function setPhoto(index) {
    imageIndex = clampedIndex(index, items.length);
    const photo = items[imageIndex];
    const pic = new Image();
    pic.alt = photo.description;
    pic.draggable = false;
    pic.src = photoPath(photo);
    pic.addEventListener('error', () => { pic.src = photoPath(photo, '-sm'); }, { once: true });
    stage.replaceChildren(pic);
    $('.count').textContent = padNumber(imageIndex + 1) + ' / ' + padNumber(items.length);
    $('#photo-title').textContent = photo.title;
    $('#photo-sub').textContent = [photo.category, photo.year].filter(Boolean).join(' · ');
    const camera = document.createElement('strong');
    camera.textContent = photo.details[0];
    const metadata = document.createElement('p');
    metadata.textContent = photo.details.slice(1).join('  ·  ');
    detailPanel.replaceChildren(camera, metadata);
    $('.link-status').textContent = '';
    document.title = photo.title + ' — jboumaphoto';
    if (!navigator.connection?.saveData) {
      const neighbor = new Image();
      neighbor.fetchPriority = 'low';
      neighbor.src = photoPath(items[(imageIndex + 1) % items.length]);
    }
  }
  function openViewer(index) {
    if (!viewer.open) {
      lastFocused = document.activeElement;
      body.classList.add('viewing');
      toggleInfo(false);
      viewer.showModal();
    }
    setPhoto(index);
  }
  function stepPhoto(delta) {
    if (!viewer.open) return;
    setPhoto(imageIndex + delta);
    history.replaceState(history.state, '', '#portfolio/' + active + '/' + items[imageIndex].id);
  }
  function dismissViewer() {
    if (!viewer.open) return;
    viewer.close();
    body.classList.remove('viewing');
    stage.replaceChildren();
    toggleInfo(false);
    if (lastFocused && lastFocused.isConnected) lastFocused.focus({preventScroll: true});
    lastFocused = null;
    imageIndex = -1;
  }
  function closeViewer() {
    if (history.state?.photoFromGrid) history.back();
    else {
      history.replaceState({}, '', active === 'highlights' ? '#portfolio' : '#portfolio/' + active);
      dismissViewer();
      setPageTitle('portfolio');
      scrollToSection('portfolio', true);
    }
  }
  $('.viewer-close').addEventListener('click', closeViewer);
  viewer.addEventListener('cancel', e => { e.preventDefault(); if (!detailPanel.hidden) toggleInfo(false); else closeViewer(); });
  $('.viewer-prev').addEventListener('click', () => stepPhoto(-1));
  $('.viewer-next').addEventListener('click', () => stepPhoto(1));
  info.addEventListener('click', () => toggleInfo(detailPanel.hidden));
  stage.addEventListener('click', () => toggleInfo(false));
  $('.viewer-copy').addEventListener('click', () => copyText(location.href, $('.link-status'), 'Link copied'));
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (!menu.hidden && e.key === 'Escape') {
      setMenu(false); menuButton.focus({ preventScroll: true }); return;
    }
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    if (viewer.open) { e.preventDefault(); stepPhoto(delta); }
    else if (menu.hidden && (hero.contains(e.target) || (hero.getBoundingClientRect().bottom > innerHeight * .65 && e.target === body))) {
      e.preventDefault(); showCover(showIndex + delta);
      if (e.target.closest('.frames')) frames[showIndex].focus({preventScroll: true});
    }
  });

  // Hash routes also work when the site is opened from its portable folder.
  const defaultTitle = document.title;
  function setPageTitle(section) {
    if (section === 'portfolio') document.title = (byId.get(active)?.name || 'Portfolio') + ' — jboumaphoto';
    else if (section === 'about') document.title = 'About Jeremy Bouma — jboumaphoto';
    else if (section === 'contact') document.title = 'Book a shoot — jboumaphoto';
    else document.title = defaultTitle;
  }
  function route(mode) {
    const [part, key, photo] = location.hash.slice(1).split('/');
    const section = ['portfolio','about','contact','home'].includes(part) ? part : 'home';
    const wasOpen = viewer.open;
    const isPhoto = section === 'portfolio' && !!photo;
    if (!isPhoto) dismissViewer();
    if (!items.length || section === 'portfolio') filterPortfolio(key || 'highlights');
    setPageTitle(section);
    if (isPhoto) {
      const index = items.findIndex(p => p.id === photo);
      if (index !== -1) {
        if (mode === 'initial') scrollToSection('portfolio', true);
        openViewer(index);
        return;
      }
      dismissViewer();
    }
    if (mode === 'history' && Number.isFinite(history.state?.scrollY)) {
      window.scrollTo({top: history.state.scrollY, behavior:'instant'});
    } else if (mode !== 'initial' || location.hash) {
      const near = section === 'portfolio' && Math.abs(portfolio.getBoundingClientRect().top) < 120;
      scrollToSection(section, mode !== 'click' || wasOpen || near);
    }
    scheduleNavigation();
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  document.addEventListener('click', e => {
    const link = e.target.closest('a[href^="#"]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (!menu.hidden) { setMenu(false); menuButton.focus({preventScroll: true}); }
    const hash = link.getAttribute('href');
    const fromGrid = link.classList.contains('tile');
    if (hash !== location.hash) {
      history.replaceState({ ...history.state, scrollY: window.scrollY }, '');
      history.pushState(fromGrid ? { photoFromGrid: true } : {}, '', hash);
    }
    route('click');
    if (link.classList.contains('skip')) {
      portfolio.setAttribute('tabindex', '-1');
      portfolio.focus({preventScroll: true});
    }
  });
  addEventListener('popstate', () => { setMenu(false); route('history'); });
  route('initial');
  updateNavigation();

  // The visitor controls the handoff to email. No form data is stored on the server.
  async function copyText(value, status, message) {
    clearTimeout(status.timer);
    let copied = false;
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      const helper = document.createElement('textarea');
      helper.value = value;
      helper.className = 'sr-only';
      helper.readOnly = true;
      const focused = document.activeElement;
      (viewer.open ? viewer : body).append(helper);
      helper.select();
      try { copied = document.execCommand('copy'); } catch { /* Selection fallback below. */ }
      helper.remove();
      focused?.focus({preventScroll:true});
    }
    status.textContent = copied ? message : 'Select to copy';
    if (!copied) window.prompt('Copy this text', value);
    status.timer = setTimeout(() => { status.textContent = ''; }, 3000);
  }
  const address = 'jboumaphoto@gmail.com';
  $('.copy-address').addEventListener('click', () => copyText(address, $('.copy-status'), 'Copied'));
  const form = $('#inquiry');
  function inquiry() {
    const fields = new FormData(form);
    const subject = fields.get('kind') + ' inquiry from ' + fields.get('name').trim();
    const notes = fields.get('message').trim(), when = fields.get('where').trim();
    const lines = [
      'Hi Jeremy,', '', 'I’m interested in ' + ({'Portraits':'a portrait session','Couples':'a couples session','Sports':'sports photography','Event coverage':'event coverage','Print or licensing inquiry':'a print or a photo license','Other':'a photography project'}[fields.get('kind')] || 'a photography project') + '.',
      ...(when ? ['Date and location: ' + when] : []), ...(notes ? ['', notes] : []), '', 'Thanks,', fields.get('name').trim()
    ];
    return { subject, message: lines.join('\r\n') };
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = form.elements.namedItem('name');
    if (!name.value.trim()) { name.setCustomValidity('Please enter a name.'); name.reportValidity(); return; }
    const { subject, message } = inquiry();
    $('.mail-fallback').hidden = false;
    location.href = 'mailto:' + address + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(message);
  });
  form.addEventListener('input', () => {
    form.elements.namedItem('name').setCustomValidity('');
    $('.mail-fallback').hidden = true;
  });
  $('.copy-message').addEventListener('click', () => {
    const draft = inquiry();
    copyText(draft.subject + '\n\n' + draft.message, $('.draft-status'), 'Inquiry copied');
  });
})();
