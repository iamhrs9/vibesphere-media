(function () {
    const VIBE_THEME_KEY = 'vibeTheme';
    const VIBE_LIGHT_LOGO = '/assets/images/new%20logo%20light.png';
    const VIBE_DARK_LOGO = '/assets/images/New%20logo%20Dark.png';
    const VIBE_LIGHT_FAVICON = '/assets/images/New%20favicon%20light.png';
    const VIBE_DARK_FAVICON = '/assets/images/New%20favicon%20Dark.png';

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

        document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"], img[data-theme-favicon]').forEach((el) => {
            const attr = el.tagName === 'IMG' ? 'src' : 'href';
            if (el.getAttribute(attr) !== targetFavicon) {
                el.setAttribute(attr, targetFavicon);
            }
        });

        document.querySelectorAll('img.logo-img, img[data-theme-logo], .logo-link img, img[src*="logo.webp"], img[src*="logo%20light"], img[src*="logo%20Dark"]').forEach((img) => {
            if (img.getAttribute('src') !== targetLogo) {
                img.setAttribute('src', targetLogo);
            }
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
