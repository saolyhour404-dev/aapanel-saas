/* ==========================================================================
   aaPanel — Modern SaaS shell
   Progressive enhancement for the Vite layout: adds a global workspace top
   bar (breadcrumb, search trigger, theme switch, help, account menu) and
   mirrors the live sidebar / account state without touching Vue internals.
   ========================================================================== */
(function () {
  'use strict';

  if (window.__AAPANEL_SAAS_SHELL__) return;
  window.__AAPANEL_SAAS_SHELL__ = true;

  // The shell only makes sense for the top-level panel document.
  try {
    if (window.top !== window.self) return;
  } catch (err) {
    return;
  }

  var LABELS = {
    Home: 'Overview',
    Website: 'Websites',
    Databases: 'Databases',
    Docker: 'Docker',
    Monitor: 'Monitoring',
    Security: 'Security',
    Files: 'File Manager',
    Terminal: 'Terminal',
    Cron: 'Cron Jobs',
    'App Store': 'App Store',
    Settings: 'Settings',
    Logs: 'Logs',
    FTP: 'FTP',
    'Mail Server': 'Mail Server',
    Domains: 'Domains',
    WAF: 'WAF',
    'WP Toolkit': 'WP Toolkit',
    Node: 'Node',
    AI: 'AI',
    Account: 'Account'
  };

  // Profile details are read passively from the panel's own bootstrap API
  // responses (never fetched separately) so the top bar also knows who is
  // signed in on views that do not render the dashboard account chip.
  var profile = { name: '', workspace: '', orderUrl: '', accountUrl: '' };

  function captureConfigPayload(payload) {
    if (!payload || typeof payload !== 'object') return;
    var data = payload.message && typeof payload.message === 'object' ? payload.message : payload;
    if (!data || typeof data !== 'object') return;
    var changed = false;
    var user = data.user_info && (data.user_info.data || data.user_info);
    if (data.user && typeof data.user === 'object') user = data.user;
    if (!user && typeof data.username === 'string') user = data;
    if (user && typeof user.username === 'string' && user.username.trim()) {
      profile.name = user.username.trim().slice(0, 40);
      changed = true;
    }
    if (data.panel && typeof data.panel.address === 'string') {
      var address = data.panel.address.trim();
      if (address && address !== '--') {
        profile.workspace = address;
        changed = true;
      }
    }
    if (typeof data.order_center === 'string' && /^https?:\/\//.test(data.order_center)) {
      profile.orderUrl = data.order_center;
    }
    if (typeof data.account_settings === 'string' && /^https?:\/\//.test(data.account_settings)) {
      profile.accountUrl = data.account_settings;
    }
    if (changed) scheduleSync();
  }

  function shouldInspectUrl(url) {
    return (
      typeof url === 'string' &&
      (url.indexOf('get_public_config_simple') !== -1 ||
        url.indexOf('get_public_backend_record') !== -1 ||
        url.indexOf('getPanelHomeInfo') !== -1)
    );
  }

  // Install passive response observers before the SPA's first requests fire.
  try {
    var originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__saasUrl = String(url || '');
      return originalOpen.apply(this, arguments);
    };
    var originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
      var xhr = this;
      if (shouldInspectUrl(xhr.__saasUrl)) {
        xhr.addEventListener('load', function () {
          try {
            var type = xhr.responseType;
            if (!type || type === 'text') captureConfigPayload(JSON.parse(xhr.responseText));
          } catch (err) { /* non-JSON response */ }
        });
      }
      return originalSend.apply(this, arguments);
    };
  } catch (err) { /* XHR unavailable */ }

  try {
    var originalFetch = window.fetch;
    if (typeof originalFetch === 'function') {
      window.fetch = function (input, init) {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var request = originalFetch.apply(this, arguments);
        if (shouldInspectUrl(url) && request && typeof request.then === 'function') {
          request
            .then(function (response) {
              try {
                response
                  .clone()
                  .json()
                  .then(captureConfigPayload)
                  .catch(function () {});
              } catch (err) { /* opaque or already consumed */ }
            })
            .catch(function () {});
        }
        return request;
      };
    }
  } catch (err) { /* fetch unavailable */ }

  var ICON_ATTRS =
    'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

  var ICONS = {
    menu: '<svg width="18" height="18" ' + ICON_ATTRS + '><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    chevronRight: '<svg width="14" height="14" class="saas-crumb__sep" ' + ICON_ATTRS + '><path d="M9 6l6 6-6 6"/></svg>',
    search: '<svg width="16" height="16" ' + ICON_ATTRS + '><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>',
    sun: '<svg width="18" height="18" class="saas-icon-sun" ' + ICON_ATTRS + '><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>',
    moon: '<svg width="18" height="18" class="saas-icon-moon" ' + ICON_ATTRS + '><path d="M20.5 13.2A8.6 8.6 0 1 1 10.8 3.5a6.8 6.8 0 0 0 9.7 9.7z"/></svg>',
    help: '<svg width="18" height="18" ' + ICON_ATTRS + '><circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.4-2.6 4"/><path d="M12 17.4h.01"/></svg>',
    chevronDown: '<svg width="14" height="14" ' + ICON_ATTRS + '><path d="M6 9l6 6 6-6"/></svg>',
    user: '<svg width="16" height="16" ' + ICON_ATTRS + '><circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
    receipt: '<svg width="16" height="16" ' + ICON_ATTRS + '><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
    settings: '<svg width="16" height="16" ' + ICON_ATTRS + '><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
    logout: '<svg width="16" height="16" ' + ICON_ATTRS + '><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg>'
  };

  function qs(selector, root) {
    return (root || document).querySelector(selector);
  }

  function apsessBase() {
    var match = location.pathname.match(/^(\/apsess_[^/]+)/);
    return match ? match[1] : '';
  }

  function textOf(el) {
    return el && el.textContent ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function initialsFor(name) {
    var clean = (name || '').replace(/[^a-zA-Z0-9]+/g, ' ').trim();
    if (!clean) return 'AD';
    var parts = clean.split(' ').filter(Boolean);
    if (parts.length >= 2) return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function start() {
    var attempts = 0;
    var timer = setInterval(function () {
      attempts += 1;
      var sider = qs('.layout-container .sider-inner');
      if (sider) {
        clearInterval(timer);
        mount();
      } else if (attempts > 120) {
        clearInterval(timer);
      }
    }, 100);
  }

  function mount() {
    if (document.getElementById('saas-topbar')) return;

    var topbar = document.createElement('header');
    topbar.id = 'saas-topbar';
    topbar.setAttribute('role', 'banner');
    topbar.innerHTML =
      '<div class="saas-topbar__left">' +
        '<button type="button" class="saas-topbar__mobile" id="saas-mobile-menu" aria-label="Open navigation" title="Navigation">' + ICONS.menu + '</button>' +
        '<nav class="saas-crumb" aria-label="Breadcrumb">' +
          '<span class="saas-crumb__root" id="saas-workspace">Workspace</span>' +
          ICONS.chevronRight +
          '<span class="saas-crumb__current" id="saas-crumb-current" aria-current="page">Overview</span>' +
        '</nav>' +
      '</div>' +
      '<button type="button" class="saas-top-search" id="saas-top-search" aria-label="Search" title="Search">' +
        ICONS.search +
        '<span class="saas-top-search__label" id="saas-top-search-label">Search sites, files, settings…</span>' +
        '<kbd id="saas-top-search-kbd">Ctrl K</kbd>' +
      '</button>' +
      '<div class="saas-topbar__right">' +
        '<span class="saas-top-status" title="All systems operational"><i></i>All systems operational</span>' +
        '<button type="button" class="saas-top-icon" id="saas-top-theme" aria-label="Toggle color theme" title="Toggle color theme">' + ICONS.sun + ICONS.moon + '</button>' +
        '<button type="button" class="saas-top-icon" id="saas-top-help" aria-label="Help and feedback" title="Help &amp; feedback">' + ICONS.help + '</button>' +
        '<div class="saas-top-user" id="saas-top-user">' +
          '<button type="button" class="saas-top-user__trigger" id="saas-top-user-trigger" aria-haspopup="menu" aria-expanded="false">' +
            '<span class="saas-top-avatar" id="saas-top-avatar">AD</span>' +
            '<span class="saas-top-user__meta"><strong id="saas-top-username">admin</strong><small>Administrator</small></span>' +
            ICONS.chevronDown +
          '</button>' +
          '<div class="saas-top-user__menu" id="saas-top-user-menu" role="menu" aria-label="Account menu">' +
            '<div class="saas-top-user__head">' +
              '<span class="saas-top-avatar saas-top-avatar--lg" id="saas-top-avatar-lg">AD</span>' +
              '<div><strong id="saas-top-username-lg">admin</strong><span>Local administrator</span></div>' +
            '</div>' +
            '<a role="menuitem" id="saas-top-account-link" href="https://www.aapanel.com/user_admin/profile" target="_blank" rel="noopener">' + ICONS.user + 'Account settings</a>' +
            '<a role="menuitem" id="saas-top-order-link" href="https://www.aapanel.com/user_admin/order_list" target="_blank" rel="noopener">' + ICONS.receipt + 'Order center</a>' +
            '<button type="button" role="menuitem" id="saas-top-settings">' + ICONS.settings + 'System settings</button>' +
            '<div class="saas-top-user__sep" role="separator"></div>' +
            '<button type="button" role="menuitem" id="saas-top-logout" class="is-danger">' + ICONS.logout + 'Log out</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(topbar);
    document.body.classList.add('saas-has-topbar');

    var backdrop = document.createElement('div');
    backdrop.className = 'saas-mobile-backdrop';
    backdrop.id = 'saas-mobile-backdrop';
    document.body.appendChild(backdrop);

    wireEvents(topbar, backdrop);
    observe();
    sync();
    setTimeout(sync, 250);
    setTimeout(sync, 1200);
  }

  function wireEvents(topbar, backdrop) {
    var searchBtn = document.getElementById('saas-top-search');
    var themeBtn = document.getElementById('saas-top-theme');
    var helpBtn = document.getElementById('saas-top-help');
    var mobileBtn = document.getElementById('saas-mobile-menu');
    var user = document.getElementById('saas-top-user');
    var userTrigger = document.getElementById('saas-top-user-trigger');
    var settingsBtn = document.getElementById('saas-top-settings');
    var logoutBtn = document.getElementById('saas-top-logout');

    function closeUserMenu() {
      if (!user) return;
      user.classList.remove('is-open');
      if (userTrigger) userTrigger.setAttribute('aria-expanded', 'false');
    }

    function closeMobileNav() {
      document.body.classList.remove('saas-mobile-nav-open');
    }

    if (searchBtn) {
      searchBtn.addEventListener('click', function () {
        var nativeSearch = qs('#app .sider-search');
        if (nativeSearch) nativeSearch.click();
      });
    }

    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var root = document.documentElement;
        var next = root.getAttribute('theme-mode') === 'dark' ? 'light' : 'dark';
        root.setAttribute('theme-mode', next);
        root.classList.remove('light', 'dark');
        root.classList.add(next);
        root.style.colorScheme = next;
        // Persist in the same shape the Pinia ThemeStore uses, so the choice
        // survives reloads and stays compatible with aaPanel's UI settings.
        try {
          var stored = JSON.parse(localStorage.getItem('ThemeStore') || '{}');
          stored.themeRef = next;
          localStorage.setItem('ThemeStore', JSON.stringify(stored));
        } catch (err) { /* storage unavailable */ }
      });
    }

    if (helpBtn) {
      helpBtn.addEventListener('click', function () {
        var feedback = qs('#app .header-feedback');
        if (feedback) {
          feedback.click();
        } else {
          window.open('https://www.aapanel.com/docs/', '_blank', 'noopener');
        }
      });
    }

    if (userTrigger) {
      userTrigger.addEventListener('click', function (event) {
        event.stopPropagation();
        var open = !user.classList.contains('is-open');
        user.classList.toggle('is-open', open);
        userTrigger.setAttribute('aria-expanded', String(open));
      });
    }

    if (settingsBtn) {
      settingsBtn.addEventListener('click', function () {
        closeUserMenu();
        // Prefer the app's own router link (keeps session prefix and any
        // custom admin entrance path intact), falling back to a direct URL.
        var nativeSettings = qs('#app .sider-menu a[href*="/setting"]');
        if (nativeSettings) {
          nativeSettings.click();
        } else {
          window.location.href = apsessBase() + '/setting/all';
        }
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        closeUserMenu();
        if (window.confirm('Log out of the admin panel?')) {
          window.location.href = '/login?dologin=True';
        }
      });
    }

    if (mobileBtn) {
      mobileBtn.addEventListener('click', function () {
        var open = !document.body.classList.contains('saas-mobile-nav-open');
        document.body.classList.toggle('saas-mobile-nav-open', open);
        if (open) {
          var inner = qs('#app .sider-inner');
          if (inner && inner.classList.contains('is-collapsed')) {
            var toggle = qs('#app .bottom-toolbar .toolbar-button');
            if (toggle) setTimeout(function () { toggle.click(); }, 40);
          }
        }
      });
    }

    if (backdrop) {
      backdrop.addEventListener('click', closeMobileNav);
    }

    document.addEventListener('click', function (event) {
      if (user && !user.contains(event.target)) closeUserMenu();
      if (
        document.body.classList.contains('saas-mobile-nav-open') &&
        event.target &&
        event.target.closest &&
        event.target.closest('#app .sider-menu a')
      ) {
        closeMobileNav();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        closeUserMenu();
        closeMobileNav();
      }
    });

    window.addEventListener('popstate', scheduleSync);
    window.addEventListener('hashchange', scheduleSync);
  }

  var menuObserver = null;
  var siderObserver = null;
  var nameObserver = null;
  var accountObserver = null;
  var observedMenu = null;
  var observedSider = null;
  var observedName = null;
  var observedAccount = null;
  var syncRaf = null;

  function scheduleSync() {
    if (syncRaf) return;
    syncRaf = requestAnimationFrame(function () {
      syncRaf = null;
      sync();
    });
  }

  function observe() {
    var menu = qs('#app .sider-menu');
    if (menu && menu !== observedMenu) {
      if (menuObserver) menuObserver.disconnect();
      observedMenu = menu;
      menuObserver = new MutationObserver(scheduleSync);
      menuObserver.observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }

    var sider = qs('#app .layout-sider');
    if (sider && sider !== observedSider) {
      if (siderObserver) siderObserver.disconnect();
      observedSider = sider;
      siderObserver = new MutationObserver(scheduleSync);
      siderObserver.observe(sider, { attributes: true, attributeFilter: ['class', 'style'], childList: false, subtree: false });
      var inner = qs('#app .sider-inner', sider);
      if (inner) siderObserver.observe(inner, { attributes: true, attributeFilter: ['class', 'style'] });
    }

    var name = qs('#app .sider-name');
    if (name && name !== observedName) {
      if (nameObserver) nameObserver.disconnect();
      observedName = name;
      nameObserver = new MutationObserver(scheduleSync);
      nameObserver.observe(name, { childList: true, subtree: true, characterData: true });
    }

    var account = qs('#app .header-account') || qs('#app .account-address');
    if (account && account !== observedAccount) {
      if (accountObserver) accountObserver.disconnect();
      observedAccount = account;
      accountObserver = new MutationObserver(scheduleSync);
      accountObserver.observe(account, { childList: true, subtree: true, characterData: true });
    }

    if (!menu || !sider) {
      // Layout may be rebuilding (e.g. theme switch); retry shortly.
      setTimeout(observe, 600);
    }
  }

  function sync() {
    if (!document.getElementById('saas-topbar')) return;
    observe();

    // Current page / workspace breadcrumb
    var activeLink = qs('#app .sider-menu .n-menu-item-content--selected .n-menu-item-content-header a');
    var rawLabel = textOf(activeLink);
    var label = LABELS[rawLabel] || rawLabel || 'Overview';
    var crumb = document.getElementById('saas-crumb-current');
    if (crumb && crumb.textContent !== label) crumb.textContent = label;

    var workspaceEl = document.getElementById('saas-workspace');
    var workspace = textOf(qs('#app .sider-name .n-ellipsis')) || textOf(qs('#app .sider-name > div.flex-1'));
    if ((!workspace || workspace === '--') && profile.workspace) workspace = profile.workspace;
    // When the sidebar is collapsed the name is not rendered; keep the last
    // known workspace label rather than flashing a generic placeholder.
    if (workspace && workspace !== '--') {
      if (workspaceEl && workspaceEl.textContent !== workspace) workspaceEl.textContent = workspace;
    } else if (workspaceEl && !workspaceEl.textContent) {
      workspaceEl.textContent = 'Workspace';
    }

    // Account identity
    var address = qs('#app .account-address');
    var name = '';
    if (address) name = address.getAttribute('title') || textOf(address);
    if (!name) name = profile.name;
    if (!name) {
      var existingName = textOf(document.getElementById('saas-top-username'));
      name = existingName || 'admin';
    }
    name = name.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) name = 'admin';

    var initials = textOf(qs('#app .header-account .n-avatar__text'));
    if (!initials || initials.length > 3) initials = initialsFor(name);

    var nameEl = document.getElementById('saas-top-username');
    var nameLgEl = document.getElementById('saas-top-username-lg');
    var avatarEl = document.getElementById('saas-top-avatar');
    var avatarLgEl = document.getElementById('saas-top-avatar-lg');
    if (nameEl && nameEl.textContent !== name) nameEl.textContent = name;
    if (nameLgEl && nameLgEl.textContent !== name) nameLgEl.textContent = name;
    if (avatarEl && avatarEl.textContent !== initials) avatarEl.textContent = initials;
    if (avatarLgEl && avatarLgEl.textContent !== initials) avatarLgEl.textContent = initials;

    var accountLink = document.getElementById('saas-top-account-link');
    var orderLink = document.getElementById('saas-top-order-link');
    if (accountLink && profile.accountUrl && accountLink.href !== profile.accountUrl) accountLink.href = profile.accountUrl;
    if (orderLink && profile.orderUrl && orderLink.href !== profile.orderUrl) orderLink.href = profile.orderUrl;

    // Background task badge: quiet when zero, informative when there is work.
    var taskCount = qs('#app .sider-name .task-count');
    if (taskCount) {
      var count = textOf(taskCount);
      taskCount.classList.toggle('is-zero', count === '0');
      taskCount.setAttribute('title', count === '0' ? 'No background tasks running' : 'Background tasks: ' + count);
    }

    // Keep the search trigger in sync with availability of native search.
    var searchBtn = document.getElementById('saas-top-search');
    if (searchBtn) {
      var hasSearch = !!qs('#app .sider-search');
      searchBtn.style.display = hasSearch ? '' : 'none';
    }

    // Mirror sidebar collapse state for browsers without :has() support.
    document.body.classList.toggle('saas-sider-collapsed', !!qs('#app .sider-inner.is-collapsed'));

    // Periodically re-check in case the layout rebuilt or state changed silently.
    if (!sync._timer) {
      sync._timer = setTimeout(function () {
        sync._timer = null;
        sync();
      }, 1800);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
