(function (root) {
  function applyTranslations(dict, lang, doc) {
    const t = dict[lang] || {};
    const each = (sel, fn) => {
      Array.prototype.forEach.call(doc.querySelectorAll(sel), (el) => {
        const key = el.getAttribute(sel.slice(1, -1));
        if (key in t) fn(el, t[key]);
      });
    };
    each('[data-i18n]', (el, v) => { el.innerHTML = v; });
    each('[data-i18n-placeholder]', (el, v) => { el.placeholder = v; });
    each('[data-i18n-alt]', (el, v) => { el.alt = v; });
    // The HTML src is the pt image; remember it so a translated file that fails to
    // load (404) falls back to it once instead of showing a broken image.
    each('[data-i18n-src]', (el, v) => {
      if (el.getAttribute('data-i18n-fallback') === null) el.setAttribute('data-i18n-fallback', el.getAttribute('src') || '');
      const fallback = el.getAttribute('data-i18n-fallback');
      el.onerror = fallback && fallback !== v ? () => { el.onerror = null; el.src = fallback; } : null;
      el.src = v;
    });
    each('[data-i18n-content]', (el, v) => { el.setAttribute('content', v); });
    if (t.page_title) doc.title = t.page_title;
    doc.documentElement.lang = lang === 'en' ? 'en' : 'pt-BR';
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { applyTranslations };
  } else if (typeof window !== 'undefined') {
    root.applyTranslations = applyTranslations;
    root.initPage = function (dict) {
      const apply = () => applyTranslations(dict, root.getLang(), document);
      apply();
      window.addEventListener('capydesk-lang-change', apply);
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
