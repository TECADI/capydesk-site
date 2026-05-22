(function (root) {
  function pickLang(stored, navigatorLang) {
    if (stored === 'pt' || stored === 'en') return stored;
    const nav = String(navigatorLang || '');
    return nav.startsWith('pt') ? 'pt' : 'en';
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { pickLang };
  } else if (typeof window !== 'undefined') {
    function getLang() {
      try {
        return pickLang(localStorage.getItem('capydesk-lang'), navigator.language);
      } catch (e) {
        return pickLang(null, navigator.language);
      }
    }
    function setLang(lang) {
      try { localStorage.setItem('capydesk-lang', lang); } catch (e) { /* ignore */ }
      window.dispatchEvent(new CustomEvent('capydesk-lang-change', { detail: lang }));
    }
    root.getLang = getLang;
    root.setLang = setLang;
    root.pickLang = pickLang;
  }
})(typeof window !== 'undefined' ? window : globalThis);
