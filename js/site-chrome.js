(function (root) {
  const MODULES = [
    { slug: 'chamados-e-sla', icon: 'confirmation_number', key: 'mod_chamados' },
    { slug: 'base-de-conhecimento', icon: 'menu_book', key: 'mod_kb' },
    { slug: 'ativos', icon: 'devices', key: 'mod_ativos' },
    { slug: 'automacao', icon: 'bolt', key: 'mod_automacao' },
    { slug: 'integracoes', icon: 'hub', key: 'mod_integracoes' },
    { slug: 'seguranca', icon: 'shield_lock', key: 'mod_seguranca' },
  ];

  const STRINGS = {
    pt: {
      nav_resources: 'Recursos',
      nav_start: 'Como começar',
      nav_contact: 'Contato',
      nav_login: 'Entrar',
      nav_trial: 'Teste grátis',
      nav_menu: 'Abrir menu',
      mod_chamados: 'Chamados e SLA',
      mod_kb: 'Base de conhecimento',
      mod_ativos: 'Ativos',
      mod_automacao: 'Automação',
      mod_integracoes: 'Integrações e BI',
      mod_seguranca: 'Segurança e LGPD',
      footer_tagline: 'Simplificando operações de TI com inteligência e empatia.',
      footer_product: 'Produto',
      footer_company: 'Empresa',
      footer_legal: 'Legal',
      footer_privacy: 'Privacidade',
      footer_terms: 'Termos de Uso',
      footer_security: 'Segurança',
      footer_copyright: '&copy; 2026 CapyDesk',
    },
    en: {
      nav_resources: 'Features',
      nav_start: 'Getting started',
      nav_contact: 'Contact',
      nav_login: 'Log in',
      nav_trial: 'Free trial',
      nav_menu: 'Open menu',
      mod_chamados: 'Tickets & SLA',
      mod_kb: 'Knowledge base',
      mod_ativos: 'Assets',
      mod_automacao: 'Automation',
      mod_integracoes: 'Integrations & BI',
      mod_seguranca: 'Security & LGPD',
      footer_tagline: 'Simplifying IT operations with intelligence and empathy.',
      footer_product: 'Product',
      footer_company: 'Company',
      footer_legal: 'Legal',
      footer_privacy: 'Privacy',
      footer_terms: 'Terms of Use',
      footer_security: 'Security',
      footer_copyright: '&copy; 2026 CapyDesk',
    },
  };

  const NAV_LINK = "font-['Plus_Jakarta_Sans'] text-sm font-semibold tracking-tight text-[#1A1C1E] dark:text-[#C4C6CF] hover:text-[#13696A] transition-all duration-200";
  const FOOT_LINK = "font-['Inter'] text-sm leading-relaxed text-[#1A1C1E]/70 dark:text-[#C4C6CF] hover:text-[#13696A] dark:hover:text-[#F8BC4B] underline decoration-2 underline-offset-4";

  const modHref = (m) => `/recursos/${m.slug}.html`;

  function renderNav(lang, path) {
    const s = STRINGS[lang] || STRINGS.pt;
    const current = (m) => (path === modHref(m) ? ' aria-current="page"' : '');
    const desktopMods = MODULES.map((m) =>
      `<a href="${modHref(m)}"${current(m)} class="flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-[#1A1C1E] hover:bg-surface-container-high hover:text-[#13696A] transition-colors"><span class="material-symbols-outlined text-secondary" aria-hidden="true">${m.icon}</span>${s[m.key]}</a>`
    ).join('');
    const mobileMods = MODULES.map((m) =>
      `<a href="${modHref(m)}"${current(m)} class="font-['Plus_Jakarta_Sans'] text-sm font-semibold py-2 pl-3 text-[#1A1C1E] hover:text-[#13696A] transition-colors">${s[m.key]}</a>`
    ).join('');
    const langBtn = (code, label) => {
      const on = code === lang;
      return `<button type="button" data-set-lang="${code}" aria-pressed="${on}" class="px-2 py-1 text-[10px] font-bold rounded transition-colors ${on ? 'bg-primary text-white' : 'text-on-surface-variant hover:bg-surface-container-high'}">${label}</button>`;
    };
    return `<nav class="bg-[#FAF9FD]/80 dark:bg-[#1A1C1E]/80 backdrop-blur-xl fixed top-0 w-full z-50">
<div class="flex justify-between items-center px-8 py-4 max-w-7xl mx-auto">
<div class="flex items-center gap-8">
<a class="flex items-center gap-2" href="/index.html"><img alt="CapyDesk Logo" class="h-10 w-auto" src="/images/logo.png"/></a>
<div class="hidden md:flex items-center gap-6 border-l border-outline-variant/30 pl-6">
<div class="relative">
<button type="button" id="resources-btn" aria-expanded="false" aria-controls="resources-menu" class="nav-link flex items-center gap-1 ${NAV_LINK}">${s.nav_resources}<span class="material-symbols-outlined text-base" aria-hidden="true">expand_more</span></button>
<div id="resources-menu" class="hidden absolute left-0 top-full mt-3 w-72 bg-surface-container-lowest rounded-xl shadow-xl border border-outline-variant/30 p-2">${desktopMods}</div>
</div>
<a class="nav-link relative ${NAV_LINK}" href="/index.html#comecar">${s.nav_start}</a>
<a class="nav-link relative ${NAV_LINK}" href="/index.html#contato">${s.nav_contact}</a>
</div>
</div>
<div class="flex items-center gap-4">
<div class="flex items-center gap-2 mr-2 bg-surface-container rounded-lg p-1">${langBtn('pt', 'PT-BR')}${langBtn('en', 'EN')}</div>
<a href="https://app.capydesk.com.br" class="hidden sm:block font-['Plus_Jakarta_Sans'] text-sm font-semibold tracking-tight text-[#1A1C1E] dark:text-[#C4C6CF] hover:bg-[#EFEDF1] px-4 py-2 rounded-lg transition-all active:scale-95">${s.nav_login}</a>
<a href="/signup/" class="hidden sm:block bg-gradient-to-br from-primary to-primary-container text-white px-6 py-2.5 rounded-lg font-headline text-sm font-semibold shadow-sm active:scale-95 transition-all text-center">${s.nav_trial}</a>
<button type="button" id="hamburger-btn" aria-expanded="false" aria-controls="mobile-menu" aria-label="${s.nav_menu}" class="md:hidden flex items-center justify-center w-10 h-10 rounded-lg hover:bg-surface-container-high transition-colors"><span class="material-symbols-outlined" aria-hidden="true">menu</span></button>
</div>
</div>
<div id="mobile-menu" class="hidden md:hidden bg-surface-container-low border-t border-outline-variant/20">
<div class="flex flex-col px-8 py-4 gap-3">
<span class="font-['Plus_Jakarta_Sans'] text-xs font-bold uppercase tracking-widest text-primary">${s.nav_resources}</span>
${mobileMods}
<a class="font-['Plus_Jakarta_Sans'] text-sm font-semibold py-2 text-[#1A1C1E] hover:text-[#13696A] transition-colors" href="/index.html#comecar">${s.nav_start}</a>
<a class="font-['Plus_Jakarta_Sans'] text-sm font-semibold py-2 text-[#1A1C1E] hover:text-[#13696A] transition-colors" href="/index.html#contato">${s.nav_contact}</a>
<div class="flex gap-3 pt-2 border-t border-outline-variant/20">
<a href="https://app.capydesk.com.br" class="flex-1 text-center font-['Plus_Jakarta_Sans'] text-sm font-semibold py-2.5 rounded-lg border border-primary text-primary hover:bg-primary hover:text-white transition-all">${s.nav_login}</a>
<a href="/signup/" class="flex-1 text-center bg-gradient-to-br from-primary to-primary-container text-white py-2.5 rounded-lg font-headline text-sm font-semibold">${s.nav_trial}</a>
</div>
</div>
</div>
</nav>`;
  }

  function renderFooter(lang) {
    const s = STRINGS[lang] || STRINGS.pt;
    const link = (href, text) => `<a class="${FOOT_LINK}" href="${href}">${text}</a>`;
    const mods = MODULES.map((m) => link(modHref(m), s[m.key])).join('\n');
    // The page already provides the <footer id="site-footer"> landmark; render a div inside it.
    return `<div class="bg-[#EFEDF1] dark:bg-[#1A1C1E] w-full border-t-0 rounded-t-[2rem] mt-20 relative z-10">
<div class="grid grid-cols-2 md:grid-cols-4 gap-12 px-12 py-16 max-w-7xl mx-auto">
<div class="col-span-2 md:col-span-1">
<img alt="CapyDesk Logo" class="h-20 w-auto mb-4" src="/images/logo_footer.png"/>
<p class="font-['Inter'] text-sm leading-relaxed text-[#1A1C1E]/70 dark:text-[#C4C6CF]">${s.footer_tagline}</p>
</div>
<div class="flex flex-col gap-4">
<span class="font-headline font-bold text-primary text-sm uppercase tracking-widest">${s.footer_product}</span>
${mods}
${link('/index.html#comecar', s.nav_start)}
</div>
<div class="flex flex-col gap-4">
<span class="font-headline font-bold text-primary text-sm uppercase tracking-widest">${s.footer_company}</span>
${link('/index.html#contato', s.nav_contact)}
</div>
<div class="flex flex-col gap-4">
<span class="font-headline font-bold text-primary text-sm uppercase tracking-widest">${s.footer_legal}</span>
${link('/privacy.html', s.footer_privacy)}
${link('/terms.html', s.footer_terms)}
${link('/recursos/seguranca.html', s.footer_security)}
</div>
</div>
<div class="border-t border-outline-variant/30 py-8 px-12 max-w-7xl mx-auto">
<p class="font-['Inter'] text-xs leading-relaxed text-[#1A1C1E]/50 dark:text-[#C4C6CF]/50 text-center">${s.footer_copyright}</p>
</div>
</div>`;
  }

  // Delegated handlers, bound once; elements are looked up at event time so
  // re-rendering the nav (language switch) never needs re-wiring.
  function wireChrome(doc, setLang) {
    const setOpen = (btnId, panelId, open) => {
      const btn = doc.getElementById(btnId);
      const panel = doc.getElementById(panelId);
      if (!btn || !panel) return;
      const next = typeof open === 'boolean' ? open : btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(next));
      panel.classList.toggle('hidden', !next);
    };
    const closeAll = () => {
      setOpen('resources-btn', 'resources-menu', false);
      setOpen('hamburger-btn', 'mobile-menu', false);
    };
    doc.addEventListener('click', (e) => {
      const hit = (sel) => (e.target && e.target.closest ? e.target.closest(sel) : null);
      const lang = hit('#site-nav [data-set-lang]');
      if (lang) { setLang(lang.getAttribute('data-set-lang')); return; }
      if (hit('#resources-btn')) { setOpen('resources-btn', 'resources-menu'); return; }
      if (hit('#hamburger-btn')) { setOpen('hamburger-btn', 'mobile-menu'); return; }
      if (hit('#resources-menu a') || !hit('#resources-menu')) setOpen('resources-btn', 'resources-menu', false);
      if (hit('#mobile-menu a')) setOpen('hamburger-btn', 'mobile-menu', false);
    });
    doc.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const btn = doc.getElementById('resources-btn');
      const wasOpen = btn && btn.getAttribute('aria-expanded') === 'true';
      closeAll();
      // Return focus to the disclosure toggle so keyboard users are not stranded in a hidden panel.
      if (wasOpen && btn.focus) btn.focus();
    });
  }

  // A deep link (/index.html#contato) can land before late layout shifts settle
  // (icon-font swap, Tailwind CDN restyle), leaving the target under the fixed nav.
  // Re-scroll once if the target is more than a few px from its scroll-margin spot.
  function alignToHash(doc, win, hash) {
    const id = hash ? decodeURIComponent(hash.slice(1)) : '';
    const el = id && doc.getElementById(id);
    if (!el) return false;
    const want = parseFloat(win.getComputedStyle(el).scrollMarginTop) || 0;
    if (Math.abs(el.getBoundingClientRect().top - want) <= 4) return false;
    el.scrollIntoView({ block: 'start', behavior: 'instant' });
    return true;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MODULES, STRINGS, renderNav, renderFooter, wireChrome, alignToHash };
  } else if (typeof window !== 'undefined') {
    root.MODULES = MODULES;
    root.renderNav = renderNav;
    root.renderFooter = renderFooter;

    root.mountChrome = function () {
      const nav = document.getElementById('site-nav');
      const foot = document.getElementById('site-footer');
      const render = () => {
        const lang = root.getLang();
        if (nav) nav.innerHTML = renderNav(lang, location.pathname);
        if (foot) foot.innerHTML = renderFooter(lang);
      };
      render();
      wireChrome(document, root.setLang);
      window.addEventListener('capydesk-lang-change', render);
      // Only for the landing itself: once the page and its fonts have loaded,
      // and only if the visitor has not scrolled away in the meantime.
      if (location.hash) {
        let userScrolled = false;
        const mark = () => { userScrolled = true; };
        ['wheel', 'touchmove', 'keydown'].forEach((t) => window.addEventListener(t, mark, { once: true, passive: true }));
        const realign = () => { if (!userScrolled) alignToHash(document, window, location.hash); };
        window.addEventListener('load', () => {
          realign();
          setTimeout(realign, 1200); // after a smooth fragment scroll has finished
          if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(realign, 1200));
        });
      }
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
