/* ============================================================
   i18n · 中英切换（loader + 切换器 + 持久化）
   用法：
     <script src="i18n.js"></script>  // 放在 head，或 body 前加载
     <元素 data-i18n="key">中文默认</元素>
     <元素 data-i18n-attr="placeholder:some.key">
     <元素 data-i18n-html="some.key">支持包含 <br><em> 的 HTML</元素>
   ============================================================ */
(function(){
  const STORAGE_KEY = 'sn-lang';
  const DEFAULT_LANG = 'zh';
  const LANGS = ['zh', 'en'];

  // 决定当前语言（URL 参数 > localStorage > 默认）
  function detectLang() {
    const urlLang = new URLSearchParams(location.search).get('lang');
    if (urlLang && LANGS.includes(urlLang)) return urlLang;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored && LANGS.includes(stored)) return stored;
    } catch(e) {}
    return DEFAULT_LANG;
  }

  // 计算 locale 文件相对路径（支持根目录和 site/ 子目录）
  function localesBase() {
    return location.pathname.includes('/site/') ? '../locales/' : 'locales/';
  }

  // 直接把 data-lang 属性尽早设到 <html> 上，避免 FOUC
  let currentLang = detectLang();
  // A self-contained page can include its translations and this script at the end of <body>.
  const pageLocales = document.getElementById('sn-page-locales');
  const bundled = pageLocales && JSON.parse(pageLocales.textContent);
  document.documentElement.setAttribute('data-lang', currentLang);
  document.documentElement.lang = currentLang === 'en' ? 'en' : 'zh-CN';
  // URL 中显式指定的语言也记住（之后进入不带参数的页面时保持一致）
  if (new URLSearchParams(location.search).get('lang') === currentLang) {
    try { localStorage.setItem(STORAGE_KEY, currentLang); } catch(e) {}
  }

  /* ---------- 站内链接自动携带 ?lang= ----------
     只改同源页面链接（.html / .htm / 无扩展名路径），保留原有 query 与 hash、
     保留相对写法；跳过 mailto/tel/javascript、纯锚点、外链、下载类文件、/api/。
     单个链接可用 data-no-lang 退出。 */
  const SKIP_SCHEME = /^(mailto:|tel:|sms:|javascript:|data:|blob:)/i;
  function withLang(raw, lang) {
    if (!raw) return null;
    const href = raw.trim();
    if (!href || href.charAt(0) === '#' || SKIP_SCHEME.test(href)) return null;
    let url;
    try { url = new URL(href, location.href); } catch(e) { return null; }
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return null;
    const path = url.pathname;
    if (/^\/(api|cdn-cgi)\//.test(path)) return null;
    const last = path.split('/').pop();
    const dot = last.lastIndexOf('.');
    if (dot > -1 && !/^html?$/i.test(last.slice(dot + 1))) return null; // .pdf/.zip/.jpg/.mp4…
    // Use the final Pages URL, avoiding one redirect per navigation.
    // Keep .html for local files and development servers.
    if (/^(www\.)?surprise-night\.com$/.test(location.hostname) && /^\/[^/]+\.html$/.test(path)) {
      url.pathname = path.replace(/(?:^|\/)index\.html$/, '/').replace(/\.html$/, '');
      url.searchParams.set('lang', lang);
      return url.pathname + url.search + url.hash;
    }
    if (url.searchParams.get('lang') === lang) return null; // 已正确，无需改动
    // 在原始字符串上替换，保留相对路径写法
    const hashAt = href.indexOf('#');
    const hash = hashAt > -1 ? href.slice(hashAt) : '';
    const noHash = hashAt > -1 ? href.slice(0, hashAt) : href;
    const qAt = noHash.indexOf('?');
    const base = qAt > -1 ? noHash.slice(0, qAt) : noHash;
    const params = new URLSearchParams(qAt > -1 ? noHash.slice(qAt + 1) : '');
    params.set('lang', lang);
    return base + '?' + params.toString() + hash;
  }
  function localizeLink(a, lang) {
    if (!a || a.hasAttribute('download') || a.hasAttribute('data-no-lang')) return;
    const next = withLang(a.getAttribute('href'), lang);
    if (next) a.setAttribute('href', next);
  }
  function localizeLinks(lang, root) {
    (root || document).querySelectorAll('a[href]').forEach(a => localizeLink(a, lang));
  }
  // 兜底：脚本动态插入、尚未改写的链接在点击瞬间补上
  ['click', 'auxclick'].forEach(type => document.addEventListener(type, (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (a) localizeLink(a, currentLang);
  }, true));

  let dict = {};

  async function loadDict(lang) {
    try {
      const res = await fetch(localesBase() + lang + '.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      console.warn('[i18n] 加载 ' + lang + ' 失败:', err);
      return {};
    }
  }

  function apply(dict) {
    // 文本节点替换
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      const val = dict[key];
      if (val == null) return;
      if (el.hasAttribute('data-i18n-html')) {
        if (el.innerHTML !== val) el.innerHTML = val;
      } else {
        if (el.textContent !== val) el.textContent = val;
      }
    });
    // 属性替换（如 placeholder, aria-label, title）
    document.querySelectorAll('[data-i18n-attr]').forEach(el => {
      el.getAttribute('data-i18n-attr').split(',').forEach(pair => {
        const [attr, key] = pair.split(':').map(s => s.trim());
        if (!attr || !key) return;
        if (dict[key] != null) el.setAttribute(attr, dict[key]);
      });
    });
  }

  function updateLangButtons(lang) {
    document.querySelectorAll('.nav__lang button, [data-set-lang]').forEach(btn => {
      const target = btn.dataset.setLang || (btn.textContent.trim().toLowerCase() === 'en' ? 'en' : 'zh');
      btn.classList.toggle('is-active', target === lang);
      btn.setAttribute('aria-pressed', target === lang ? 'true' : 'false');
    });
  }

  async function setLang(lang) {
    if (!LANGS.includes(lang) || lang === currentLang) return;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch(e) {}
    const url = new URL(location.href);
    url.searchParams.set('lang', lang);
    if (!bundled) {
      localizeLinks(lang);
      location.href = url.toString();
      return;
    }

    // Keep the kit, media and scroll position in place, including inside QR scanners.
    currentLang = lang;
    dict = bundled[lang];
    Object.assign(window.__i18n, { lang, dict });
    document.documentElement.dataset.lang = lang;
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    apply(dict);
    updateLangButtons(lang);
    localizeLinks(lang);
    // Some embedded browsers disallow updating history. The language should still change.
    try { history.replaceState(history.state, '', url.href); } catch (_) {}
    document.dispatchEvent(new CustomEvent('i18n:change', { detail: { lang, dict } }));
  }

  // 给语言按钮绑定：兼容 .nav__lang button 和 [data-set-lang]
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav__lang button, [data-set-lang]');
    if (!btn) return;
    const target = btn.dataset.setLang || (btn.textContent.trim().toLowerCase() === 'en' ? 'en' : 'zh');
    setLang(target);
  });

  // DOM ready 帮助函数（兼容 await fetch 之后 DOMContentLoaded 已触发的情况）
  function onReady(fn) {
    if (!bundled && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  /* ---------- 移动端：语言切换常驻顶栏（汉堡菜单左侧） ----------
     复制一份 .nav__lang 到汉堡按钮前；仅当汉堡按钮可见时（.nav--compact）显示它，
     并隐藏菜单面板里的原版，因此与各页面自身的断点自动保持一致。 */
  function injectNavCss() {
    if (document.getElementById('sn-nav-compact-css')) return;
    const css = [
      '.nav .nav__lang--bar{display:none}',
      '.nav.nav--compact .nav__lang--bar{display:flex;margin:0 10px 0 auto;flex-shrink:0;position:relative;z-index:52;align-self:center;align-items:center}',
      '.nav.nav--compact .nav__links>.nav__lang{display:none!important}',
      '.nav.nav--compact .nav__brand{flex-shrink:1;min-width:0}',
      '@media (max-width:480px){',
      '.nav.nav--compact .nav__brand{width:clamp(120px,calc(100vw - 200px),176px);flex:0 1 auto}',
      '.nav.nav--compact .nav__mark{width:100%;height:44px}',
      '}'
    ].join('');
    const style = document.createElement('style');
    style.id = 'sn-nav-compact-css';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }
  function setupCompactNav() {
    const nav = document.querySelector('.nav');
    const burger = nav && nav.querySelector('.nav__burger');
    const lang = nav && nav.querySelector('.nav__links .nav__lang');
    if (!burger || !lang) return;
    if (!nav.querySelector('.nav__lang--bar')) {
      const bar = lang.cloneNode(true);
      bar.classList.add('nav__lang--bar');
      bar.removeAttribute('id');
      burger.parentNode.insertBefore(bar, burger);
    }
    let raf = 0;
    const sync = () => {
      raf = 0;
      nav.classList.toggle('nav--compact', getComputedStyle(burger).display !== 'none');
    };
    sync();
    window.addEventListener('resize', () => { if (!raf) raf = requestAnimationFrame(sync); }, { passive: true });
  }
  injectNavCss();

  // 先在 DOM 就绪时就更新按钮状态（不依赖 dict 加载）
  onReady(() => {
    setupCompactNav();
    updateLangButtons(currentLang);
    localizeLinks(currentLang);
    // 之后由脚本插入的链接也补上 lang
    if ('MutationObserver' in window && document.body) {
      new MutationObserver((records) => {
        records.forEach(r => r.addedNodes.forEach(n => {
          if (n.nodeType !== 1) return;
          if (n.matches('a[href]')) localizeLink(n, currentLang);
          if (n.firstElementChild) localizeLinks(currentLang, n);
        }));
      }).observe(document.body, { childList: true, subtree: true });
    }
  });

  // 初始化：加载 dict 并应用
  (async () => {
    dict = bundled ? bundled[currentLang] : await loadDict(currentLang);
    window.__i18n = { lang: currentLang, dict, apply: () => apply(dict), setLang, localizeLinks: (root) => localizeLinks(currentLang, root) };
    onReady(() => {
      apply(dict);
      updateLangButtons(currentLang);
      document.dispatchEvent(new CustomEvent('i18n:ready', { detail: { lang: currentLang, dict } }));
    });
  })();
})();
