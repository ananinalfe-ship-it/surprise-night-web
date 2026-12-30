/* ==========================================================================
   project-shanhai-kit.js
   《山海经·巨灵之梦》演出资料包页面行为（vanilla JS, no dependencies）
   - Renders all galleries / video cards from assets/images/shanhai-kit/manifest.json
     (falls back to manifest.sample.json only if manifest.json is missing)
   - Lightbox, video modal, loop wall (IntersectionObserver), filter tabs,
     brochure flipper, scroll-spy for the PART nav
   - Bilingual: captions come from manifest *_en / *_zh fields, UI strings from
     locales (keys under shanhai.kit.*); re-renders when the language changes.
   ========================================================================== */

/* --------------------------------------------------------------------------
   VIDEO SOURCES — edit this block to publish videos.
   For each video id (must match manifest.videos[].id / loops[].opens):
     youtube : YouTube video id (e.g. 'GGDgrTKY2Qs')          → used for EN visitors
               (and for ZH visitors when no Bilibili id is set)
     bilibili: Bilibili BV id (e.g. 'BV12zAuztE78')            → used for ZH visitors
   Selection when a video is opened:
     1. lang = zh  AND bilibili id present → Bilibili player iframe
     2. youtube id present                  → youtube-nocookie iframe
     3. otherwise                           → HTML5 <video> streaming manifest `local`
        (assets/videos/shanhai/full/<id>.mp4 deployed on Cloudflare Pages CDN)
   -------------------------------------------------------------------------- */
const SHANHAI_VIDEOS = {
  'trailer-en':     { youtube: 'FsDoqzCeLxw', bilibili: 'BV12zAuztE78' },
  'backstage-reel': { youtube: 'kLXs45G_q8k', bilibili: '' },
  'mecha-suit-up':  { youtube: 'nhhUT2F0TcE', bilibili: '' },
  'fox-demo':       { youtube: 'K53ylSAphAY', bilibili: '' },
  'rod-demo':       { youtube: 'nOOM13dRV-A', bilibili: '' }
};

/* Featured full-video cards in PART 03 (order matters) */
const SHANHAI_FEATURED = ['backstage-reel', 'mecha-suit-up', 'fox-demo', 'rod-demo'];

const SHANHAI_MANIFEST = 'assets/images/shanhai-kit/manifest.json';
const SHANHAI_MANIFEST_SAMPLE = 'assets/images/shanhai-kit/manifest.sample.json';

(function () {
  'use strict';

  /* ---------------- language & strings ---------------- */
  const root = document.documentElement;
  const getLang = () => (root.getAttribute('data-lang') === 'en' || (window.__i18n && window.__i18n.lang === 'en')) ? 'en' : 'zh';
  let lang = getLang();

  // Fallbacks for JS-rendered UI strings (the canonical copy lives in locales/*.json).
  const FALLBACK = {
    zh: {
      'shanhai.kit.ui.close': '关闭', 'shanhai.kit.ui.prev': '上一张', 'shanhai.kit.ui.next': '下一张',
      'shanhai.kit.ui.play': '播放', 'shanhai.kit.ui.watch': '观看完整视频', 'shanhai.kit.ui.fullVideo': '完整视频',
      'shanhai.kit.ui.portrait': '竖屏', 'shanhai.kit.ui.empty': '暂无内容',
      'shanhai.kit.ui.loadError': '资料暂时无法加载，请刷新页面重试。',
      'shanhai.kit.ui.videoMissing': '该视频暂未上线，如需观看请邮件联系 contact@surprise-night.com。',
      'shanhai.kit.ui.page': '第 {n} / {total} 页', 'shanhai.kit.ui.brochurePage': '场刊第 {n} 页',
      'shanhai.kit.ui.still': '现场剧照', 'shanhai.kit.ui.poster': '海报', 'shanhai.kit.ui.brochure': '场刊',
      'shanhai.kit.ui.award': '官方荣誉', 'shanhai.kit.ui.backstage': '幕后', 'shanhai.kit.ui.hires': '打开高清原图 ↗',
      'shanhai.kit.ui.readReport': '阅读报道全文 ↗',
      'shanhai.kit.ui.videoTitle': '视频'
    },
    en: {
      'shanhai.kit.ui.close': 'Close', 'shanhai.kit.ui.prev': 'Previous', 'shanhai.kit.ui.next': 'Next',
      'shanhai.kit.ui.play': 'Play', 'shanhai.kit.ui.watch': 'Watch full video', 'shanhai.kit.ui.fullVideo': 'Full video',
      'shanhai.kit.ui.portrait': 'Vertical', 'shanhai.kit.ui.empty': 'Nothing here yet',
      'shanhai.kit.ui.loadError': 'Media could not be loaded. Please refresh the page.',
      'shanhai.kit.ui.videoMissing': 'This video is not online yet — email contact@surprise-night.com for a copy.',
      'shanhai.kit.ui.page': 'Page {n} / {total}', 'shanhai.kit.ui.brochurePage': 'Brochure page {n}',
      'shanhai.kit.ui.still': 'Stage still', 'shanhai.kit.ui.poster': 'Poster', 'shanhai.kit.ui.brochure': 'Brochure',
      'shanhai.kit.ui.award': 'Official honour', 'shanhai.kit.ui.backstage': 'Backstage', 'shanhai.kit.ui.hires': 'Open hi-res ↗',
      'shanhai.kit.ui.readReport': 'Read Full Report ↗',
      'shanhai.kit.ui.videoTitle': 'Video'
    }
  };
  function t(key, vars) {
    const dict = window.__i18n && window.__i18n.lang === lang ? window.__i18n.dict : null;
    let s = (dict && dict[key] != null) ? dict[key] : (FALLBACK[lang][key] != null ? FALLBACK[lang][key] : (FALLBACK.zh[key] || ''));
    if (vars) Object.keys(vars).forEach(k => { s = s.replace('{' + k + '}', vars[k]); });
    return s;
  }
  const pick = (obj, base) => (obj && (obj[base + '_' + lang] || obj[base + '_en'] || obj[base + '_zh'])) || '';

  /* ---------------- tiny DOM helper ---------------- */
  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    (children || []).forEach(c => { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  const $ = (id) => document.getElementById(id);
  const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------------- state ---------------- */
  let M = null;                     // manifest
  const state = { loopFilter: 'all', photoFilter: 'all', pressFilter: 'all', bp: 0 };

  /* ==========================================================================
     Lightbox
     ========================================================================== */
  const LB = { el: $('kitLightbox'), items: [], i: 0, last: null };
  function lbShow(i) {
    const n = LB.items.length; if (!n) return;
    LB.i = (i + n) % n;
    const it = LB.items[LB.i];
    const img = $('lbImg');
    img.removeAttribute('src');
    img.alt = it.title || '';
    img.src = it.src;
    $('lbTitle').textContent = it.title || '';
    $('lbDesc').textContent = it.desc || '';
    $('lbCat').textContent = it.cat || '';
    $('lbCount').textContent = n > 1 ? (LB.i + 1) + ' / ' + n : '';
    const hi = $('lbHires');
    if (it.hires) { hi.href = it.hires; hi.hidden = false; hi.textContent = t('shanhai.kit.ui.hires'); } else hi.hidden = true;
    $('lbPrev').hidden = $('lbNext').hidden = n < 2;
    // preload neighbour
    if (n > 1) { const p = new Image(); p.src = LB.items[(LB.i + 1) % n].src; }
  }
  function lbOpen(items, i, trigger) {
    LB.items = items; LB.last = trigger || document.activeElement;
    LB.el.hidden = false; document.body.classList.add('kit-locked');
    lbShow(i || 0);
    $('lbClose').focus();
    pauseLoops(true);
  }
  function lbClose() {
    if (LB.el.hidden) return;
    LB.el.hidden = true; document.body.classList.remove('kit-locked');
    $('lbImg').removeAttribute('src');
    if (LB.last && LB.last.focus) LB.last.focus();
    pauseLoops(false);
  }
  $('lbClose').addEventListener('click', lbClose);
  $('lbPrev').addEventListener('click', () => lbShow(LB.i - 1));
  $('lbNext').addEventListener('click', () => lbShow(LB.i + 1));
  $('lbStage').addEventListener('click', (e) => { if (e.target === e.currentTarget) lbClose(); });
  addSwipe($('lbStage'), (dir) => lbShow(LB.i + dir));

  /* ==========================================================================
     Video modal
     ========================================================================== */
  const VM = { el: $('kitVideoModal'), last: null };
  function videoMeta(id) { return (M && M.videos || []).find(v => v.id === id) || { id }; }
  function openVideo(id, trigger) {
    if (!id) return;
    const meta = videoMeta(id);
    const cfg = SHANHAI_VIDEOS[id] || {};
    const frame = $('vmFrame');
    frame.innerHTML = '';
    let portrait = meta.orientation === 'portrait';
    if (lang === 'zh' && cfg.bilibili) {
      frame.appendChild(h('iframe', {
        src: 'https://player.bilibili.com/player.html?bvid=' + encodeURIComponent(cfg.bilibili) + '&autoplay=1&danmaku=0&high_quality=1',
        title: pick(meta, 'title') || t('shanhai.kit.ui.videoTitle'),
        allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media',
        referrerpolicy: 'strict-origin-when-cross-origin', scrolling: 'no'
      }));
    } else if (cfg.youtube) {
      frame.appendChild(h('iframe', {
        src: 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(cfg.youtube) + '?autoplay=1&rel=0&playsinline=1',
        title: pick(meta, 'title') || t('shanhai.kit.ui.videoTitle'),
        allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen',
        referrerpolicy: 'strict-origin-when-cross-origin'
      }));
    } else if (meta.local) {
      if (meta.local.indexOf('/_full/') !== -1) {
        console.warn('[shanhai-kit] Video "' + id + '" points to gitignored _full/ preview path.');
      }
      const v = h('video', { controls: true, autoplay: true, playsinline: true, preload: 'auto', poster: meta.poster || null });
      v.appendChild(h('source', { src: meta.local, type: 'video/mp4' }));
      v.addEventListener('error', showMissing, true);
      v.addEventListener('loadedmetadata', () => {
        if (v.videoWidth && v.videoHeight) VM.el.classList.toggle('is-portrait', v.videoHeight > v.videoWidth);
      });
      frame.appendChild(v);
      const p = v.play(); if (p && p.catch) p.catch(() => {});
    } else {
      showMissing();
    }
    function showMissing() {
      frame.innerHTML = '';
      frame.appendChild(h('p', { class: 'kit-vmodal__msg', html: escapeHtml(t('shanhai.kit.ui.videoMissing')).replace('contact@surprise-night.com', '<a href="mailto:contact@surprise-night.com">contact@surprise-night.com</a>') }));
    }
    VM.el.classList.toggle('is-portrait', portrait);
    $('vmTitle').textContent = pick(meta, 'title') || t('shanhai.kit.ui.videoTitle');
    VM.last = trigger || document.activeElement;
    VM.el.hidden = false; document.body.classList.add('kit-locked');
    $('vmClose').focus();
    pauseLoops(true);
  }
  function closeVideo() {
    if (VM.el.hidden) return;
    $('vmFrame').innerHTML = '';            // removes iframe/video → stops playback
    VM.el.hidden = true; document.body.classList.remove('kit-locked');
    if (VM.last && VM.last.focus) VM.last.focus();
    pauseLoops(false);
  }
  $('vmClose').addEventListener('click', closeVideo);
  VM.el.addEventListener('click', (e) => { if (e.target === VM.el) closeVideo(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-video]');
    if (b) { e.preventDefault(); openVideo(b.getAttribute('data-video'), b); }
  });

  /* keyboard: ESC, arrows, focus trap */
  document.addEventListener('keydown', (e) => {
    const modal = !VM.el.hidden ? VM.el : (!LB.el.hidden ? LB.el : null);
    if (!modal) return;
    if (e.key === 'Escape') { e.preventDefault(); modal === VM.el ? closeVideo() : lbClose(); return; }
    if (modal === LB.el && e.key === 'ArrowLeft') lbShow(LB.i - 1);
    if (modal === LB.el && e.key === 'ArrowRight') lbShow(LB.i + 1);
    if (e.key === 'Tab') {
      const f = Array.from(modal.querySelectorAll('a[href]:not([hidden]), button:not([hidden]), iframe, video[controls]'))
        .filter(x => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    }
  });

  /* ==========================================================================
     Loop videos (autoplay muted only when visible, never with reduced motion)
     ========================================================================== */
  let loopIO = null; let loopsPaused = false;
  function loopShouldPlay() { return !reducedMotion.matches && !loopsPaused && !document.hidden; }
  function startLoop(v) {
    if (!loopShouldPlay()) return;
    if (!v.src && v.dataset.src) { v.src = v.dataset.src; }
    const p = v.play(); if (p && p.catch) p.catch(() => {});
  }
  // A video poster downloads even with preload="none". Wait for the loop wall.
  function loadLoopPoster(video) {
    if (!video.poster && video.dataset.poster) video.poster = video.dataset.poster;
  }
  function observeLoops() {
    if (loopIO) loopIO.disconnect();
    const vids = document.querySelectorAll('#loopGrid video');
    if (!('IntersectionObserver' in window)) {
      vids.forEach(loadLoopPoster);
      return;
    }
    loopIO = new IntersectionObserver((entries) => {
      entries.forEach(en => {
        en.target.__visible = en.isIntersecting;
        if (en.isIntersecting) {
          loadLoopPoster(en.target);
          startLoop(en.target);
        } else en.target.pause();
      });
    }, { rootMargin: '120px 0px', threshold: 0.15 });
    vids.forEach(v => loopIO.observe(v));
  }
  function pauseLoops(pause) {
    loopsPaused = pause;
    document.querySelectorAll('#loopGrid video').forEach(v => {
      if (pause) v.pause(); else if (v.__visible) startLoop(v);
    });
  }
  document.addEventListener('visibilitychange', () => pauseLoops(loopsPaused));
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', () => pauseLoops(loopsPaused));

  /* ==========================================================================
     Renderers
     ========================================================================== */
  function empty(container) { container.appendChild(h('p', { class: 'kit-empty', text: t('shanhai.kit.ui.empty') })); }
  // The locale and manifest can arrive in either order. Don't start fetching
  // detached pictures if the dictionary triggers a second render.
  const thumbnails = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting || !target.isConnected || !target.dataset.thumb) continue;
      thumbnails.unobserve(target);
      target.src = target.dataset.thumb;
      delete target.dataset.thumb;
    }
  }, {rootMargin:'650px 0px'}) : null;
  function clearGrid(box) {
    if (thumbnails) box.querySelectorAll('img[data-thumb]').forEach(el => thumbnails.unobserve(el));
    box.innerHTML = '';
    box.removeAttribute('data-loading');
  }
  function img(src, alt, extra) {
    const el = h('img', Object.assign({ alt: alt || '', loading: 'lazy', decoding: 'async' }, extra || {}));
    if (thumbnails && src) {
      el.dataset.thumb = src;
      thumbnails.observe(el);
    } else if (src) el.src = src;
    return el;
  }

  function renderStills() {
    const box = $('stillsGrid'); clearGrid(box);
    const list = (M.stills || []).slice(0, 6);
    if (!list.length) return empty(box);
    const items = list.map(s => ({ src: s.src, title: pick(s, 'alt'), cat: t('shanhai.kit.ui.still') }));
    list.forEach((s, i) => {
      box.appendChild(h('button', { type: 'button', class: 'kit-media', 'aria-label': pick(s, 'alt'), onclick: (e) => lbOpen(items, i, e.currentTarget) }, [
        h('span', { class: 'kit-media__thumb' }, [img(s.sm || s.src, pick(s, 'alt'), { width: s.w, height: s.h })]),
        h('span', { class: 'kit-media__body' }, [h('span', { class: 'kit-media__title', text: pick(s, 'alt') })])
      ]));
    });
  }

  function videoCard(v, opts) {
    const title = pick(v, 'title');
    const desc = t('shanhai.kit.vdesc.' + v.id);
    return h('button', { type: 'button', class: 'kit-media', 'data-video': v.id, 'aria-label': t('shanhai.kit.ui.play') + ': ' + title }, [
      h('span', { class: 'kit-media__thumb' }, [
        v.poster ? img(v.poster, '') : null,
        h('span', { class: 'kit-badge-tl' }, [
          h('span', { class: 'kit-chip kit-chip--star', text: t('shanhai.kit.ui.fullVideo') }),
          v.orientation === 'portrait' ? h('span', { class: 'kit-chip', text: t('shanhai.kit.ui.portrait') }) : null
        ]),
        h('span', { class: 'kit-play', html: '<span>' + PLAY_SVG + '</span>' }),
        v.duration ? h('span', { class: 'kit-dur', text: v.duration }) : null
      ]),
      h('span', { class: 'kit-media__body' }, [
        h('span', { class: 'kit-media__title', text: title }),
        desc ? h('span', { class: 'kit-media__desc', text: desc }) : null
      ])
    ]);
  }

  function renderFeatured() {
    const box = $('featuredGrid'); clearGrid(box);
    const vids = SHANHAI_FEATURED.map(id => (M.videos || []).find(v => v.id === id)).filter(Boolean);
    if (!vids.length) return empty(box);
    vids.forEach(v => box.appendChild(videoCard(v)));
  }

  function renderLoops() {
    const box = $('loopGrid'); clearGrid(box);
    const all = M.loops || [];
    setCounts('loopTabs', all, 'group');
    const list = all.filter(l => state.loopFilter === 'all' || l.group === state.loopFilter);
    if (!list.length) { empty(box); return observeLoops(); }
    list.forEach(l => {
      const title = pick(l, 'title');
      const portrait = l.orientation === 'portrait';
      const v = h('video', { muted: true, loop: true, playsinline: true, preload: 'none', 'data-poster': l.poster || null, 'data-src': l.src, 'aria-hidden': 'true', tabindex: '-1', disablepictureinpicture: true });
      v.muted = true; v.defaultMuted = true;
      const attrs = { type: 'button', class: 'kit-media kit-loop' + (portrait ? ' kit-loop--portrait' : '') };
      if (l.opens) { attrs['data-video'] = l.opens; attrs['aria-label'] = t('shanhai.kit.ui.watch') + ': ' + title; }
      else { attrs['aria-label'] = title; attrs.tabindex = '-1'; }
      box.appendChild(h('button', attrs, [
        h('span', { class: 'kit-media__thumb' }, [v, l.opens ? h('span', { class: 'kit-play', html: '<span>' + PLAY_SVG + '</span>' }) : null]),
        h('span', { class: 'kit-media__body' }, [h('span', { class: 'kit-media__title', text: title })])
      ]));
    });
    observeLoops();
  }

  const CAT_KEYS = ['load-in', 'wings', 'gear', 'puppets', 'rehearsal'];
  function renderPhotos() {
    const box = $('photoGrid'); clearGrid(box);
    const all = M.backstage || [];
    setCounts('photoTabs', all, 'category');
    const list = all.filter(p => state.photoFilter === 'all' || p.category === state.photoFilter);
    if (!list.length) return empty(box);
    const items = list.map(p => ({ src: p.src, title: pick(p, 'alt'), cat: t('shanhai.kit.ui.backstage') + (CAT_KEYS.includes(p.category) ? ' · ' + t('shanhai.kit.p3.cat.' + p.category) : '') }));
    list.forEach((p, i) => {
      box.appendChild(h('button', { type: 'button', class: 'kit-media', 'aria-label': pick(p, 'alt'), onclick: (e) => lbOpen(items, i, e.currentTarget) }, [
        h('span', { class: 'kit-media__thumb' }, [img(p.sm || p.src, pick(p, 'alt'), { width: p.w, height: p.h }), h('span', { class: 'kit-photo-cap', text: pick(p, 'alt') })])
      ]));
    });
  }

  function setCounts(tabsId, list, field) {
    document.querySelectorAll('#' + tabsId + ' .kit-tab').forEach(b => {
      const f = b.dataset.filter;
      const n = f === 'all' ? list.length : list.filter(x => x[field] === f).length;
      const span = b.querySelector('.kit-tab__n'); if (span) span.textContent = '(' + n + ')';
      b.hidden = f !== 'all' && n === 0;
    });
  }
  function bindTabs(tabsId, key, render) {
    const wrap = $(tabsId); if (!wrap) return;
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('.kit-tab'); if (!b) return;
      state[key] = b.dataset.filter;
      wrap.querySelectorAll('.kit-tab').forEach(x => { const on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      if (M) render();
    });
  }

  function renderPosters() {
    const box = $('posterGrid'); clearGrid(box);
    const list = M.posters || [];
    if (!list.length) return empty(box);
    const items = list.map(p => ({ src: p.preview, hires: p.hires, title: pick(p, 'title'), desc: (p.w && p.h ? p.w + ' × ' + p.h + ' px' : ''), cat: t('shanhai.kit.ui.poster') }));
    list.forEach((p, i) => {
      box.appendChild(h('button', { type: 'button', class: 'kit-media', 'aria-label': pick(p, 'title'), onclick: (e) => lbOpen(items, i, e.currentTarget) }, [
        h('span', { class: 'kit-media__thumb kit-media__thumb--contain' }, [img(p.preview, pick(p, 'title'))]),
        h('span', { class: 'kit-media__body' }, [
          h('span', { class: 'kit-media__cat', text: p.w && p.h ? p.w + ' × ' + p.h : t('shanhai.kit.ui.poster') }),
          h('span', { class: 'kit-media__title', text: pick(p, 'title') })
        ])
      ]));
    });
  }

  /* ---------------- brochure flipper ---------------- */
  function bpItems() { return (M.brochure || []).map((b, i) => ({ src: b.src, title: t('shanhai.kit.ui.brochurePage', { n: i + 1 }), cat: t('shanhai.kit.ui.brochure') })); }
  function renderBpPages(n) {
    const strip = $('bpPages'); if (!strip) return;
    if (strip.childElementCount !== n) {
      strip.innerHTML = '';
      for (let idx = 0; idx < n; idx++) {
        strip.appendChild(h('button', {
          type: 'button',
          class: 'kit-bp-page',
          text: String(idx + 1).padStart(2, '0'),
          onclick: () => bpGo(idx)
        }));
      }
    }
    Array.from(strip.children).forEach((btn, idx) => {
      const active = idx === state.bp;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-label', t('shanhai.kit.ui.brochurePage', { n: idx + 1 }));
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  }
  function bpGo(i) {
    const pages = M && M.brochure || [];
    const n = pages.length;
    const imgEl = $('bpImg');
    if (!n) {
      $('bpLabel').textContent = '';
      imgEl.removeAttribute('src');
      if ($('bpPages')) $('bpPages').innerHTML = '';
      ['bpPrev', 'bpNext', 'bpZoom'].forEach(id => $(id).disabled = true);
      return;
    }
    state.bp = Math.max(0, Math.min(n - 1, i));
    if (imgEl.getAttribute('src') !== pages[state.bp].src) imgEl.src = pages[state.bp].src;
    imgEl.alt = t('shanhai.kit.ui.brochurePage', { n: state.bp + 1 });
    $('bpLabel').textContent = t('shanhai.kit.ui.page', { n: state.bp + 1, total: n });
    $('bpPrev').disabled = state.bp === 0;
    $('bpNext').disabled = state.bp === n - 1;
    $('bpZoom').disabled = false;
    renderBpPages(n);
  }
  // Wait for the reader to reach the brochure before prefetching its next page.
  $('bpImg').addEventListener('load', () => {
    const next = M && M.brochure && M.brochure[state.bp + 1];
    if (next) { const p = new Image(); p.src = next.src; }
  });
  $('bpPrev').addEventListener('click', () => bpGo(state.bp - 1));
  $('bpNext').addEventListener('click', () => bpGo(state.bp + 1));
  const bpZoom = (e) => { if (M && (M.brochure || []).length) lbOpen(bpItems(), state.bp, e && e.currentTarget); };
  $('bpZoom').addEventListener('click', bpZoom);
  $('bpStage').addEventListener('click', (e) => { if (!$('bpStage').__swiped) bpZoom(e); });
  $('bpStage').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); bpGo(state.bp - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); bpGo(state.bp + 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bpZoom(e); }
  });
  addSwipe($('bpStage'), (dir) => bpGo(state.bp + dir));

  function renderPress() {
    const box = $('pressGrid'); if (!box) return;
    clearGrid(box);
    const all = M.press || [];
    setCounts('pressTabs', all, 'stage');
    const list = all.filter(p => state.pressFilter === 'all' || p.stage === state.pressFilter);
    if (!list.length) return empty(box);
    const sfx = '_' + lang;
    list.forEach(p => {
      const pub = p['pub' + sfx] || '';
      const date = p['date' + sfx] || '';
      const title = p['title' + sfx] || '';
      const summary = p['summary' + sfx] || '';
      const quote = p['quote' + sfx] || '';
      const href = p['url' + sfx] || '#';
      box.appendChild(h('a', {
        class: 'kit-press-card',
        href,
        target: '_blank',
        rel: 'noopener noreferrer',
        'data-no-lang': ''
      }, [
        h('div', { class: 'kit-press-card__meta' }, [
          h('span', { class: 'kit-press-card__pub', text: pub }),
          h('span', { class: 'kit-press-card__date', text: date })
        ]),
        h('h4', { class: 'kit-press-card__title', text: title }),
        summary ? h('p', { class: 'kit-press-card__sum', text: summary }) : null,
        quote ? h('blockquote', { class: 'kit-press-card__quote', text: '“' + quote + '”' }) : null,
        h('span', { class: 'kit-press-card__cta', text: t('shanhai.kit.ui.readReport') })
      ]));
    });
  }

  function renderAwards() {
    const box = $('awardGrid'); clearGrid(box);
    const list = M.awards || [];
    if (!list.length) return empty(box);
    const items = list.map(a => ({ src: a.src, title: pick(a, 'title'), desc: [pick(a, 'issuer'), a.date].filter(Boolean).join(' · '), cat: t('shanhai.kit.ui.award') }));
    list.forEach((a, i) => {
      box.appendChild(h('button', { type: 'button', class: 'kit-award', 'aria-label': pick(a, 'title'), onclick: (e) => lbOpen(items, i, e.currentTarget) }, [
        h('span', { class: 'kit-award__img' }, [img(a.src, pick(a, 'title'))]),
        h('span', { class: 'kit-award__info' }, [
          h('span', { class: 'kit-award__tag', text: '★ ' + t('shanhai.kit.ui.award') + (a.date ? ' · ' + a.date : '') }),
          h('h4', { text: pick(a, 'title') }),
          h('span', { class: 'kit-award__issuer', text: pick(a, 'issuer') })
        ])
      ]));
    });
  }

  function renderTrailer() {
    const v = (M && M.videos || []).find(x => x.id === 'trailer-en');
    const poster = $('trailerPoster');
    const want = (v && v.poster) || poster.dataset.fallback;
    if (poster.getAttribute('src') !== want) poster.src = want;
    if (!v) return;
    $('trailerDuration').textContent = v.duration ? v.duration + ' ·' : '';
  }

  function renderAll() {
    if (!M) return;
    lang = getLang();
    renderTrailer(); renderStills(); renderFeatured(); renderLoops(); renderPhotos();
    renderPosters(); bpGo(state.bp); renderAwards(); renderPress();
    // keep open lightbox caption language in sync
    if (!LB.el.hidden) { $('lbHires').textContent = t('shanhai.kit.ui.hires'); }
  }

  function renderError() {
    ['stillsGrid', 'featuredGrid', 'loopGrid', 'photoGrid', 'posterGrid', 'awardGrid', 'pressGrid'].forEach(id => {
      const b = $(id); if (!b) return; b.innerHTML = ''; b.removeAttribute('data-loading');
      b.appendChild(h('p', { class: 'kit-empty', text: t('shanhai.kit.ui.loadError') }));
    });
    bpGo(0); renderTrailer();
  }

  /* ---------------- helpers ---------------- */
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function addSwipe(el, cb) {
    let x0 = null, y0 = null;
    el.addEventListener('touchstart', (e) => { const p = e.touches[0]; x0 = p.clientX; y0 = p.clientY; el.__swiped = false; }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const p = e.changedTouches[0]; const dx = p.clientX - x0; const dy = p.clientY - y0;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) { el.__swiped = true; cb(dx < 0 ? 1 : -1); setTimeout(() => { el.__swiped = false; }, 350); }
      x0 = y0 = null;
    }, { passive: true });
  }

  /* ---------------- hero image fallback ---------------- */
  (function heroFallback() {
    const im = document.querySelector('.kit-hero__art img'); if (!im) return;
    const fb = () => {
      if (im.dataset.fellBack) return; im.dataset.fellBack = '1';
      im.parentNode.querySelectorAll('source').forEach(s => s.remove());
      im.src = im.dataset.fallback;
    };
    im.addEventListener('error', fb);
    if (im.complete && !im.naturalWidth) fb();
  })();

  /* ---------------- PART nav scroll-spy ---------------- */
  (function spy() {
    const links = Array.from(document.querySelectorAll('#kitPartnav a[href^="#"]'));
    const secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    if (!('IntersectionObserver' in window) || !secs.length) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        links.forEach(a => a.classList.toggle('is-current', a.getAttribute('href') === '#' + en.target.id));
      });
    }, { rootMargin: '-35% 0px -60% 0px' });
    secs.forEach(s => io.observe(s));
  })();

  /* ---------------- boot ---------------- */
  bindTabs('loopTabs', 'loopFilter', renderLoops);
  bindTabs('photoTabs', 'photoFilter', renderPhotos);
  bindTabs('pressTabs', 'pressFilter', renderPress);

  async function loadManifest() {
    for (const url of [SHANHAI_MANIFEST, SHANHAI_MANIFEST_SAMPLE]) {
      try {
        const r = await fetch(url, { cache: 'no-cache' });
        if (r.ok) return await r.json();
        if (url === SHANHAI_MANIFEST && r.status !== 404) console.warn('[shanhai-kit] manifest.json HTTP ' + r.status);
      } catch (err) { console.warn('[shanhai-kit] failed to load ' + url, err); }
    }
    return null;
  }
  loadManifest().then(m => { M = m; if (M) renderAll(); else renderError(); });

  // Re-render JS content whenever the language / dictionary changes.
  ['i18n:ready', 'i18n:change', 'i18n:changed', 'i18n:applied'].forEach(ev => document.addEventListener(ev, () => renderAll()));
  new MutationObserver(() => { if (getLang() !== lang) renderAll(); }).observe(root, { attributes: true, attributeFilter: ['data-lang', 'lang'] });
})();
