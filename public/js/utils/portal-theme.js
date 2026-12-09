(function () {
    const VIBE_THEME_KEY = 'vibeTheme';
    const VIBE_LIGHT_LOGO = '/assets/images/logo-light-mode.webp';
    const VIBE_DARK_LOGO = '/assets/images/logo-dark-mode.webp';
    const VIBE_LIGHT_FAVICON = '/assets/favicon-new-light/favicon-96x96.png';
    const VIBE_DARK_FAVICON = '/assets/favicon-new-dark/favicon-96x96.png';
    const VIBE_LIGHT_FAVICON_192 = '/assets/favicon-new-light/web-app-manifest-192x192.png';
    const VIBE_DARK_FAVICON_192 = '/assets/favicon-new-dark/web-app-manifest-192x192.png';
    const VIBE_LIGHT_FAVICON_ICO = '/assets/favicon-new-light/favicon.ico';
    const VIBE_DARK_FAVICON_ICO = '/assets/favicon-new-dark/favicon.ico';
    const VIBE_LIGHT_APPLE_ICON = '/assets/favicon-new-light/apple-touch-icon.png';
    const VIBE_DARK_APPLE_ICON = '/assets/favicon-new-dark/apple-touch-icon.png';
    const VIBE_LIGHT_MANIFEST = '/assets/favicon-new-light/site.webmanifest';
    const VIBE_DARK_MANIFEST = '/assets/favicon-new-dark/site.webmanifest';

    const getTheme = () => {
        try {
            return localStorage.getItem(VIBE_THEME_KEY) === 'dark' ? 'dark' : 'light';
        } catch (_) {
            return 'light';
        }
    };

    const syncAssets = (theme) => {
        const isDark = theme === 'dark';
        const targetLogo = isDark ? VIBE_DARK_LOGO : VIBE_LIGHT_LOGO;
        const targetFavicon = isDark ? VIBE_DARK_FAVICON : VIBE_LIGHT_FAVICON;
        const setAttr = (el, attr, val) => {
            if (el.getAttribute(attr) !== val) el.setAttribute(attr, val);
        };

        document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"], link[rel="manifest"], img[data-theme-favicon]').forEach((el) => {
            if (el.tagName === 'IMG') {
                setAttr(el, 'src', targetFavicon);
                return;
            }
            const rel = (el.getAttribute('rel') || '').toLowerCase();
            if (rel === 'apple-touch-icon') {
                setAttr(el, 'href', isDark ? VIBE_DARK_APPLE_ICON : VIBE_LIGHT_APPLE_ICON);
            } else if (rel === 'shortcut icon') {
                setAttr(el, 'href', isDark ? VIBE_DARK_FAVICON_ICO : VIBE_LIGHT_FAVICON_ICO);
            } else if (rel === 'manifest') {
                setAttr(el, 'href', isDark ? VIBE_DARK_MANIFEST : VIBE_LIGHT_MANIFEST);
            } else if ((el.getAttribute('sizes') || '') === '192x192') {
                setAttr(el, 'href', isDark ? VIBE_DARK_FAVICON_192 : VIBE_LIGHT_FAVICON_192);
            } else {
                setAttr(el, 'href', targetFavicon);
            }
        });

        document.querySelectorAll('img.logo-img, img[data-theme-logo], .logo-link img, img[src*="logo-light-mode"], img[src*="logo-dark-mode"]').forEach((img) => {
            setAttr(img, 'src', targetLogo);
        });
    };

    const syncControls = (theme) => {
        const isDark = theme === 'dark';

        const dock = document.getElementById('vibeThemeDock');
        if (dock) {
            const sunBtn = dock.querySelector('[data-theme-pick="light"]');
            const moonBtn = dock.querySelector('[data-theme-pick="dark"]');
            if (sunBtn) sunBtn.classList.toggle('is-active', !isDark);
            if (moonBtn) moonBtn.classList.toggle('is-active', isDark);
            dock.setAttribute('data-active-theme', theme);
        }

        document.querySelectorAll('[data-portal-theme-toggle]').forEach((btn) => {
            btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
            btn.setAttribute('data-active-theme', theme);
            btn.title = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
            const icon = btn.querySelector('[data-theme-icon]');
            const label = btn.querySelector('[data-theme-text]');
            if (icon) {
                icon.className = isDark ? 'ri-sun-line' : 'ri-moon-line';
            }
            if (label) {
                label.textContent = isDark ? 'Light' : 'Dark';
            }
        });
    };

    const setTheme = (theme) => {
        const next = theme === 'dark' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem(VIBE_THEME_KEY, next); } catch (_) {}
        syncAssets(next);
        syncControls(next);
        window.dispatchEvent(new CustomEvent('vibe-theme-change', { detail: { theme: next } }));
        return next;
    };

    const toggleTheme = () => setTheme(getTheme() === 'dark' ? 'light' : 'dark');

    const mountDockIfAllowed = () => {
        if (!document.body || document.getElementById('vibeThemeDock')) return;
        if (document.body.dataset.noThemeDock === 'true') return;

        const dock = document.createElement('div');
        dock.id = 'vibeThemeDock';
        dock.className = 'vibe-theme-dock';
        dock.setAttribute('role', 'region');
        dock.setAttribute('aria-label', 'Color theme switcher');
        dock.innerHTML = `
            <span class="vibe-theme-dock__label">THEME</span>
            <div class="vibe-theme-dock__pill">
                <button type="button" class="vibe-theme-btn" data-theme-pick="light" aria-label="Light mode" title="Light Mode">
                    <i class="ri-sun-line"></i>
                </button>
                <div class="vibe-theme-track" role="button" tabindex="0" aria-label="Toggle light and dark theme">
                    <span class="vibe-theme-track__thumb"></span>
                </div>
                <button type="button" class="vibe-theme-btn" data-theme-pick="dark" aria-label="Dark mode" title="Dark Mode">
                    <i class="ri-moon-line"></i>
                </button>
            </div>
        `;

        dock.querySelectorAll('[data-theme-pick]').forEach((btn) => {
            btn.addEventListener('click', () => setTheme(btn.getAttribute('data-theme-pick')));
        });
        const track = dock.querySelector('.vibe-theme-track');
        if (track) {
            track.addEventListener('click', toggleTheme);
            track.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleTheme();
                }
            });
        }

        document.body.appendChild(dock);
        syncControls(getTheme());
    };

    const bindHeaderToggles = () => {
        document.querySelectorAll('[data-portal-theme-toggle]').forEach((btn) => {
            if (btn.dataset.themeBound === '1') return;
            btn.dataset.themeBound = '1';
            btn.addEventListener('click', toggleTheme);
        });
        syncControls(getTheme());
    };

    // Apply immediately to minimize paint flash
    const initialTheme = getTheme();
    document.documentElement.setAttribute('data-theme', initialTheme);
    syncAssets(initialTheme);

    const init = () => {
        const current = getTheme();
        document.documentElement.setAttribute('data-theme', current);
        syncAssets(current);
        mountDockIfAllowed();
        bindHeaderToggles();
        syncControls(current);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.addEventListener('storage', (e) => {
        if (e.key === VIBE_THEME_KEY) {
            const next = getTheme();
            document.documentElement.setAttribute('data-theme', next);
            syncAssets(next);
            syncControls(next);
        }
    });

    if (!window.VibeTheme) {
        window.VibeTheme = {
            get: getTheme,
            set: setTheme,
            toggle: toggleTheme,
            syncAssets,
            syncControls,
            mountDock: mountDockIfAllowed
        };
    }
})();
