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

const VibeTheme = {
    get: () => {
        try {
            const saved = localStorage.getItem(VIBE_THEME_KEY);
            return saved === 'dark' ? 'dark' : 'light';
        } catch (_) {
            return 'light';
        }
    },
    ensureStylesheet: () => {
        if (!document.head || document.querySelector('link[href*="/css/vibe-theme.css"]')) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/css/vibe-theme.css?v=11';
        document.head.appendChild(link);
    },
    syncAssets: (theme) => {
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
    },
    syncControls: (theme) => {
        const isDark = theme === 'dark';
        const dock = document.getElementById('vibeThemeDock');
        if (dock) {
            const sunBtn = dock.querySelector('[data-theme-pick="light"]');
            const moonBtn = dock.querySelector('[data-theme-pick="dark"]');
            if (sunBtn) sunBtn.classList.toggle('is-active', !isDark);
            if (moonBtn) moonBtn.classList.toggle('is-active', isDark);
            dock.setAttribute('data-active-theme', theme);
        }
        const navBtn = document.getElementById('vibeNavThemeBtn');
        if (navBtn) {
            const icon = navBtn.querySelector('i');
            if (icon) {
                icon.className = isDark ? 'ri-sun-line' : 'ri-moon-line';
            }
            navBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
            navBtn.title = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
        }
    },
    set: (theme) => {
        const next = theme === 'dark' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem(VIBE_THEME_KEY, next); } catch (_) {}
        VibeTheme.syncAssets(next);
        VibeTheme.syncControls(next);
        window.dispatchEvent(new CustomEvent('vibe-theme-change', { detail: { theme: next } }));
        return next;
    },
    toggle: () => VibeTheme.set(VibeTheme.get() === 'dark' ? 'light' : 'dark'),
    mountNavThemeButton: () => {
        const navActions = document.querySelector('.global-nav .nav-actions');
        const hamburger = navActions?.querySelector('.hamburger');
        if (!navActions || !hamburger || document.getElementById('vibeNavThemeBtn')) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'vibeNavThemeBtn';
        btn.className = 'vibe-nav-theme-btn';
        btn.setAttribute('aria-label', 'Toggle color theme');
        btn.innerHTML = '<i class="ri-moon-line"></i>';
        btn.addEventListener('click', () => VibeTheme.toggle());

        navActions.insertBefore(btn, hamburger);
        VibeTheme.syncControls(VibeTheme.get());
    },
    mountDock: () => {
        VibeTheme.mountNavThemeButton();
        if (!document.body || document.getElementById('vibeThemeDock')) return;
        const path = (window.location.pathname || '').toLowerCase();
        if (path.includes('admin') || path.includes('staff-dashboard')) return;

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
            btn.addEventListener('click', () => VibeTheme.set(btn.getAttribute('data-theme-pick')));
        });
        const track = dock.querySelector('.vibe-theme-track');
        if (track) {
            track.addEventListener('click', () => VibeTheme.toggle());
            track.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    VibeTheme.toggle();
                }
            });
        }

        document.body.appendChild(dock);
        VibeTheme.syncControls(VibeTheme.get());
    }
};

// Apply saved theme immediately to minimize flash
VibeTheme.ensureStylesheet();
document.documentElement.setAttribute('data-theme', VibeTheme.get());
VibeTheme.syncAssets(VibeTheme.get());

if (document.readyState !== 'loading') {
    VibeTheme.mountDock();
}

document.addEventListener('DOMContentLoaded', async () => {
    VibeTheme.ensureStylesheet();
    const activeTheme = VibeTheme.get();
    document.documentElement.setAttribute('data-theme', activeTheme);
    VibeTheme.syncAssets(activeTheme);
    VibeTheme.mountDock();

    // 0. Initialize Auth (recover session if needed)
    await VibeAuth.init();
    TopBanner.init();

    // 1. Mobile Menu Toggle
    const hamburger = document.getElementById('hamburger-menu');
    const navMenu = document.getElementById('nav-menu');
    if (hamburger && navMenu) {
        hamburger.addEventListener('click', () => {
            navMenu.classList.toggle('active');
            hamburger.querySelector('i').classList.toggle('ri-menu-3-line');
            hamburger.querySelector('i').classList.toggle('ri-close-line');
        });
    }

    // 2. Load Cart Count Badge
    VibeUI.updateCartCount();

    // 3. Update Auth UI state (Login vs User Profile)
    VibeUI.updateNavAuth();

    // 4. Initialize Dropdown
    VibeUI.initAccountDropdown();

    // 5. Initialize Compliance Mode
    VibeUI.initComplianceMode();

    // 5. Handle Mobile Logout Click
    document.addEventListener('click', (e) => {
        const mobileLogout = e.target.closest('#mobileLogoutBtn');
        if (mobileLogout) {
            e.preventDefault();
            VibeAuth.logout();
        }
    });

    // 6. Handle Mobile Profile Accordion Toggle
    document.addEventListener('click', (e) => {
        const profileHeader = e.target.closest('.mobile-profile-header');
        if (profileHeader) {
            const parent = profileHeader.parentElement;
            const actions = parent.querySelector('.mobile-profile-actions');
            const chevron = profileHeader.querySelector('.accordion-chevron');
            if (actions) {
                const isExpanded = actions.classList.toggle('expanded');
                if (chevron) {
                    chevron.style.transform = isExpanded ? 'rotate(180deg)' : 'rotate(0deg)';
                }
            }
        }
    });
});

const GUEST_CART_KEY = 'vibeGuestCart';
const LEGACY_GUEST_CART_KEY = 'vibeCart';
const TOP_BANNER_STYLE_ID = 'vibe-top-banner-styles';
const TOP_BANNER_ROOT_ID = 'vibe-top-banner-root';

let topBannerSettingsPromise = null;

function readGuestCart() {
    try {
        const raw = localStorage.getItem(GUEST_CART_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed) && parsed.length) {
            return parsed;
        }

        // Backward compatibility for older guest cart key.
        const legacyRaw = localStorage.getItem(LEGACY_GUEST_CART_KEY);
        const legacyParsed = legacyRaw ? JSON.parse(legacyRaw) : [];
        if (Array.isArray(legacyParsed) && legacyParsed.length) {
            // Migrate once to the new key and clean up legacy storage.
            localStorage.setItem(GUEST_CART_KEY, JSON.stringify(legacyParsed));
            localStorage.removeItem(LEGACY_GUEST_CART_KEY);
            return legacyParsed;
        }

        return [];
    } catch (e) {
        return [];
    }
}

function writeGuestCart(items) {
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
    localStorage.removeItem(LEGACY_GUEST_CART_KEY);
}

function splitBannerLines(value) {
    return String(value ?? '')
        .split(/\r?\n+/)
        .map((line) => line.trim())
        .filter(Boolean);
}

function buildBannerTickerText(value) {
    const lines = splitBannerLines(value);
    const content = lines.length ? lines : [String(value ?? '').trim()].filter(Boolean);
    const separator = ' \u00A0\u00A0•\u00A0\u00A0 ';
    const joined = content.join(separator).trim();
    if (!joined) return '';

    if (joined.length < 80) {
        return Array.from({ length: 4 }, () => joined).join(separator);
    }

    return joined;
}

function escapeTopBannerHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function ensureTopBannerStyles() {
    if (document.getElementById(TOP_BANNER_STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = TOP_BANNER_STYLE_ID;
    style.textContent = `
        #${TOP_BANNER_ROOT_ID} {
            width: 100%;
            position: relative;
            z-index: 2100;
            isolation: isolate;
        }

        #${TOP_BANNER_ROOT_ID} .vs-top-banner-shell {
            display: flex;
            align-items: center;
            overflow: hidden;
            white-space: nowrap;
            width: 100%;
            min-height: 32px;
            padding: 0.375rem 0;
            background: linear-gradient(90deg, #790B13 0%, #5E080E 100%);
            color: #FFF0DC;
            box-shadow: 0 14px 30px rgba(121, 11, 19, 0.24);
            border-bottom: 1px solid rgba(255, 255, 255, 0.12);
        }

        #${TOP_BANNER_ROOT_ID} .vs-top-banner-marquee-track {
            display: flex;
            align-items: center;
            width: max-content;
            white-space: nowrap;
            flex-shrink: 0;
            will-change: transform;
            animation: marquee-scroll 15s linear infinite;
        }

        #${TOP_BANNER_ROOT_ID} .vs-top-banner-marquee-track > span {
            display: inline-flex;
            align-items: center;
            gap: 0.55rem;
            padding-right: 2rem;
            flex-shrink: 0;
        }

        #${TOP_BANNER_ROOT_ID} .vs-top-banner-marquee-track i {
            font-size: 0.92rem;
            flex-shrink: 0;
        }

        #${TOP_BANNER_ROOT_ID} .vs-top-banner-marquee-track span span {
            color: #fff;
            font-size: 0.78rem;
            line-height: 1.2;
            font-weight: 700;
            letter-spacing: 0.02em;
            text-shadow: 0 1px 1px rgba(15, 23, 42, 0.12);
        }

        #${TOP_BANNER_ROOT_ID} .animate-marquee {
            display: flex;
            align-items: center;
            width: max-content;
            animation: marquee-scroll 15s linear infinite;
        }

        @keyframes marquee-scroll {
            0% { transform: translateX(0); }
            100% { transform: translateX(-50%); }
        }

        @media (max-width: 640px) {
            #${TOP_BANNER_ROOT_ID} .vs-top-banner-shell {
                min-height: 30px;
                padding: 0.25rem 0;
            }

            #${TOP_BANNER_ROOT_ID} .vs-top-banner-marquee-track > span {
                padding-right: 1.5rem;
            }

            #${TOP_BANNER_ROOT_ID} .vs-top-banner-marquee-track span span {
                font-size: 0.72rem;
                gap: 0.45rem;
            }
        }
    `;
    document.head.appendChild(style);
}

function buildTopBannerMarkup(text) {
    const prefix = '<i class="ri-megaphone-line" aria-hidden="true"></i>';
    const tickerText = buildBannerTickerText(text);
    const safeText = escapeTopBannerHtml(tickerText || String(text ?? '').trim()) || '\u00A0';

    return `
        <div class="vs-top-banner-shell" style="background: linear-gradient(90deg, #790B13 0%, #5E080E 100%); color: #FFF0DC; padding: 6px 0; font-size: 0.875rem; overflow: hidden; white-space: nowrap;">
            <div class="flex w-max animate-marquee" aria-label="${escapeTopBannerHtml(String(text ?? '').replace(/\r?\n+/g, ' • '))}">
                <span class="pr-8">${prefix}<span>${safeText}</span></span>
                <span class="pr-8" aria-hidden="true">${prefix}<span>${safeText}</span></span>
            </div>
        </div>
    `;
}

const TopBanner = {
    async init() {
        if (!document.body || document.getElementById(TOP_BANNER_ROOT_ID)) return;

        ensureTopBannerStyles();

        try {
            if (!topBannerSettingsPromise) {
                topBannerSettingsPromise = fetch('/api/site-settings/banners', { credentials: 'include' })
                    .then(async (res) => {
                        if (!res.ok) throw new Error('Failed to load banner settings.');
                        return res.json();
                    })
                    .catch((error) => {
                        console.error('Top banner settings fetch failed:', error);
                        return null;
                    });
            }

            const response = await topBannerSettingsPromise;
            const settings = response?.banners;
            if (!settings) return;

            const path = window.location.pathname.toLowerCase();
            const isSmmPage = document.body.classList.contains('vibesmm-glass-v2') || path.includes('vibesmm') || path.includes('/smm');
            const bannerText = isSmmPage ? settings.smmBannerText : settings.normalBannerText;
            const isActive = isSmmPage ? settings.isSmmActive : settings.isNormalActive;

            if (!isActive || !bannerText) return;

            const root = document.createElement('div');
            root.id = TOP_BANNER_ROOT_ID;
            root.setAttribute('role', 'region');
            root.setAttribute('aria-label', 'Announcement banner');

            root.innerHTML = `
                ${buildTopBannerMarkup(bannerText)}
            `;

            document.body.prepend(root);
        } catch (error) {
            console.error('Top banner init failed:', error);
        }
    }
};

const VibeGuestCart = {
    key: GUEST_CART_KEY,
    getItems: () => readGuestCart(),
    setItems: (items) => writeGuestCart(Array.isArray(items) ? items : []),
    getCount: () => readGuestCart().length,
    addItem: (item) => {
        if (!item || !item.packageId) return { added: false, reason: 'invalid' };
        const items = readGuestCart();
        const exists = items.some((x) => x.packageId === item.packageId);
        if (exists) return { added: false, reason: 'exists' };
        items.push(item);
        writeGuestCart(items);
        return { added: true };
    },
    removeItem: (packageId) => {
        const items = readGuestCart().filter((x) => x.packageId !== packageId);
        writeGuestCart(items);
    },
    clear: () => writeGuestCart([])
};

const VibeUI = {
    updateCartCount: async () => {
        const badge = document.getElementById('cart-count');
        if (!badge) return;

        const setBadge = (count) => {
            if (count > 0) {
                badge.textContent = String(count);
                badge.style.display = 'flex';
            } else {
                badge.style.display = 'none';
            }
            document.querySelectorAll('.mobile-cart-badge').forEach((el) => {
                if (count > 0) {
                    el.textContent = String(count);
                    el.style.display = 'inline-flex';
                } else {
                    el.style.display = 'none';
                }
            });
        };

        try {
            if (!VibeAuth.isLoggedIn()) {
                setBadge(VibeGuestCart.getCount());
                return;
            }

            const res = await fetch('/api/cart', { credentials: 'include' });
            if (!res.ok) {
                setBadge(VibeGuestCart.getCount());
                return;
            }
            const data = await res.json();
            const count = data.cart?.items?.length || 0;
            setBadge(count);
        } catch (e) {
            setBadge(VibeGuestCart.getCount());
        }
    },
    updateNavAuth: () => {
        const user = VibeAuth.getUser();
        const loginBtn = document.getElementById('nav-login-btn');
        const userProf = document.getElementById('user-profile');
        const trigger = document.getElementById('account-trigger');
        const navMenu = document.getElementById('nav-menu');

        if (!loginBtn || !userProf) return;

        if (user) {
            loginBtn.style.display = 'none';
            userProf.style.display = 'flex';
            
            const displayName = user.name || user.email || 'Account';
            const initial = displayName.trim().charAt(0).toUpperCase();
            
            if (trigger) {
                trigger.classList.add('avatar-mode');
                trigger.title = displayName;
                trigger.innerHTML = `
                    <div class="initial-avatar">${initial}</div>
                    <i class="ri-arrow-down-s-line"></i>
                `;
            }

            // Mobile menu profile injection
            if (navMenu) {
                let mobileProfile = document.getElementById('mobile-profile-section');
                if (!mobileProfile) {
                    mobileProfile = document.createElement('li');
                    mobileProfile.id = 'mobile-profile-section';
                    mobileProfile.className = 'mobile-profile-section';
                    navMenu.appendChild(mobileProfile);
                }
                mobileProfile.innerHTML = `
                    <div class="mobile-profile-header" style="cursor: pointer; user-select: none;">
                        <div class="initial-avatar">${initial}</div>
                        <div class="mobile-profile-info">
                            <span class="mobile-profile-name">${displayName}</span>
                            <span class="mobile-profile-email">${user.email}</span>
                        </div>
                        <i class="ri-arrow-down-s-line accordion-chevron"></i>
                    </div>
                    <div class="mobile-profile-actions">
                        <a href="/dashboard" class="mobile-profile-link">
                            <i class="ri-dashboard-line"></i> My Orders
                        </a>
                        <a href="/dashboard?tab=settings" class="mobile-profile-link" onclick="localStorage.setItem('dashboard_tab', 'settings')">
                            <i class="ri-user-settings-line"></i> Account Settings
                        </a>
                        <a href="#" class="mobile-profile-link logout" id="mobileLogoutBtn">
                            <i class="ri-logout-box-r-line"></i> Logout
                        </a>
                    </div>
                `;
            }
        } else {
            loginBtn.style.display = 'block';
            userProf.style.display = 'none';
            if (trigger) {
                trigger.classList.remove('avatar-mode');
                trigger.removeAttribute('title');
                trigger.innerHTML = `
                    <i class="ri-user-smile-line"></i> <span id="nav-username">Account</span>
                    <i class="ri-arrow-down-s-line"></i>
                `;
            }
            
            // Remove mobile profile if present
            const mobileProfile = document.getElementById('mobile-profile-section');
            if (mobileProfile) {
                mobileProfile.remove();
            }

            // Mobile quick drawer actions (Cart + Login) when navbar topbar stays compact
            if (navMenu) {
                let mobileAuthRow = document.getElementById('mobile-auth-quick-row');
                if (!mobileAuthRow) {
                    mobileAuthRow = document.createElement('li');
                    mobileAuthRow.id = 'mobile-auth-quick-row';
                    mobileAuthRow.className = 'mobile-auth-li';
                    navMenu.appendChild(mobileAuthRow);
                }
                mobileAuthRow.innerHTML = `
                    <a href="/cart" class="mobile-drawer-pill"><i class="ri-shopping-cart-line"></i> Cart <span class="mobile-cart-badge" style="display:none;">0</span></a>
                    <a href="/login" class="mobile-drawer-pill primary"><i class="ri-login-box-line"></i> Login</a>
                `;
            }

            // Also hide menu if it was open
            const menu = document.getElementById('account-menu');
            if (menu) menu.classList.add('hidden');
        }

        if (user && navMenu) {
            let mobileCartRow = document.getElementById('mobile-auth-quick-row');
            if (!mobileCartRow) {
                mobileCartRow = document.createElement('li');
                mobileCartRow.id = 'mobile-auth-quick-row';
                mobileCartRow.className = 'mobile-auth-li';
                const mobileProfile = document.getElementById('mobile-profile-section');
                if (mobileProfile) navMenu.insertBefore(mobileCartRow, mobileProfile);
                else navMenu.appendChild(mobileCartRow);
            }
            mobileCartRow.innerHTML = `
                <a href="/cart" class="mobile-drawer-pill"><i class="ri-shopping-cart-line"></i> My Cart <span class="mobile-cart-badge" style="display:none;">0</span></a>
                <a href="/dashboard?tab=wallet" class="mobile-drawer-pill"><i class="ri-wallet-3-line"></i> Wallet</a>
            `;
        }

        // Sync wallet navigation pill
        VibeUI.updateNavWallet();
    },
    applyOwnerNamePrivacy: () => {
        if (!window.hideOwnerName || !document.body) return;

        const maskText = (value) => String(value ?? '')
            .replace(/(?:Mr\.?\s+|Ms\.?\s+)?Harsh\s+(?:Panwar|Kumar)(?:'s)?/gi, 'VibeSphere Media')
            .replace(/harsh@vibespheremedia\.in/gi, 'hello@vibespheremedia.in')
            .replace(/HarshPanwar74/gi, 'vibespheremedia')
            .replace(/@harsh\.kz/gi, '@vibespheremedia')
            .replace(/(?:Mr\.?\s+|Ms\.?\s+)?\bHarsh(?:'s)?\b/g, 'VibeSphere Media')
            .replace(/(?:Mr\.?\s+|Ms\.?\s+)?\bKumar(?:'s)?\b/gi, 'VibeSphere Media')
            .replace(/\bVibeSphere Media(?:\s+VibeSphere Media)+\b/g, 'VibeSphere Media')
            .replace(/Ward\s*NO\.?\s*03\s*,?\s*Village\s*1KLM\s*,?\s*Po\s*4KPD\s*,?\s*Rawla\s*Mandi\s*,?\s*Sri\s*Ganganagar\s*,?\s*Rajasthan(?:\s*[-,]?\s*335707)?/gi, 'Vijay Nagar, Indore, Madhya Pradesh 452010')
            .replace(/Kupli\s*Road\s*,?\s*Gharsana\s*,?\s*Sri\s*Ganganagar\s*,?\s*Rajasthan(?:\s*[-,]?\s*335707)?/gi, 'Vijay Nagar, Indore, Madhya Pradesh 452010')
            .replace(/SRI\s*GANGANAGAR\s*,\s*RAJASTHAN/g, 'INDORE, MADHYA PRADESH')
            .replace(/Sri\s*Ganganagar\s*,?\s*Rajasthan\s*[-,]?\s*335707/gi, 'Vijay Nagar, Indore, Madhya Pradesh 452010')
            .replace(/Sri\s*Ganganagar\s*,?\s*Rajasthan/gi, 'Indore, Madhya Pradesh')
            .replace(/Jaipur\s*,?\s*Rajasthan(?:\s*[-,]?\s*302001)?/gi, 'Indore, Madhya Pradesh')
            .replace(/Sri\s*Ganganagar/gi, 'Indore')
            .replace(/\b(?:Rawla\s*Mandi|Gharsana|1KLM|4KPD)\b/gi, 'Vijay Nagar')
            .replace(/\bJaipur\b/gi, 'Indore')
            .replace(/\bRajasthan\b/gi, 'Madhya Pradesh')
            .replace(/\b335707\b/g, '452010')
            .replace(/(?:\+?91[\s-]*)?83024[\s-]*85826/g, 'hello@vibespheremedia.in');

        document.querySelectorAll('[data-owner-card], a[href*="8302485826"]').forEach((el) => {
            el.style.display = 'none';
        });
        document.querySelectorAll('[data-owner-handle]').forEach((el) => {
            el.textContent = maskText(el.textContent);
        });

        const emailInput = document.getElementById('email');
        if (emailInput && /harsh/i.test(emailInput.getAttribute('placeholder') || '')) {
            emailInput.setAttribute('placeholder', 'you@example.com');
        }

        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
        let node;
        while ((node = walker.nextNode())) {
            const parentTag = node.parentElement?.tagName;
            if (!parentTag || ['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT'].includes(parentTag)) continue;
            if (/\b(?:Harsh|Kumar|Ganganagar|Rajasthan|Jaipur|Rawla|Gharsana|335707)\b|@harsh\.kz|HarshPanwar74|harsh@vibespheremedia\.in|83024[\s-]*85826/i.test(node.nodeValue)) {
                const updated = maskText(node.nodeValue);
                if (updated !== node.nodeValue) node.nodeValue = updated;
            }
        }
    },
    initComplianceMode: async () => {
        try {
            const res = await fetch('/api/site-settings/compliance', { credentials: 'include' });
            if (res.ok) {
                const data = await res.json();
                window.isSmmEnabled = data.isSmmEnabled !== false; // Default to true
                window.hideOwnerName = Boolean(data.hideOwnerName);
                window.aboutPageMode = data.aboutPageMode === 'fake' ? 'fake' : 'real';
                window.blogBrandingEnabled = Boolean(data.blogBrandingEnabled);
                window.blogBrandName = String(data.blogBrandName || 'stublogs').trim() || 'stublogs';
                window.blogAuthorName = String(data.blogAuthorName || 'StuBlogs Team').trim() || 'StuBlogs Team';
                
                // Globally hide the "Boost Socials" button in Navbar
                if (!window.isSmmEnabled) {
                    const smmLi = document.querySelectorAll('.smm-mobile-li');
                    smmLi.forEach(li => {
                        li.style.setProperty('display', 'none', 'important');
                    });
                }

                if (window.hideOwnerName) {
                    VibeUI.applyOwnerNamePrivacy();
                }
                
                // Dispatch event for local page handling (e.g., packages.html)
                document.dispatchEvent(new CustomEvent('complianceLoaded', {
                    detail: {
                        isSmmEnabled: window.isSmmEnabled,
                        hideOwnerName: window.hideOwnerName,
                        aboutPageMode: window.aboutPageMode,
                        blogBrandingEnabled: window.blogBrandingEnabled,
                        blogBrandName: window.blogBrandName,
                        blogAuthorName: window.blogAuthorName
                    }
                }));
            }
        } catch (e) {
            console.error('Failed to fetch compliance settings', e);
            window.isSmmEnabled = true; // Fallback
            window.hideOwnerName = false;
            window.aboutPageMode = 'real';
            window.blogBrandingEnabled = false;
            window.blogBrandName = 'stublogs';
            window.blogAuthorName = 'StuBlogs Team';
        }
    },
    updateNavWallet: async () => {
        const user = VibeAuth.getUser();
        const navActions = document.querySelector('.nav-actions');
        if (!navActions) return;

        // If logged out or Admin, hide/remove the wallet wrapper
        if (!user || user.role === 'Admin') {
            const existingWrapper = document.getElementById('nav-wallet-wrapper');
            if (existingWrapper) {
                existingWrapper.style.display = 'none';
            }
            return;
        }

        // We have a logged in user (Client)
        let wrapper = document.getElementById('nav-wallet-wrapper');
        let pill = document.getElementById('nav-wallet-pill');
        let dropdown = document.getElementById('nav-wallet-dropdown');

        if (!wrapper) {
            wrapper = document.createElement('div');
            wrapper.id = 'nav-wallet-wrapper';
            wrapper.className = 'wallet-dropdown-wrapper';
            wrapper.style.cssText = 'position: relative; display: inline-flex; align-items: center;';

            pill = document.createElement('button');
            pill.id = 'nav-wallet-pill';
            pill.className = 'wallet-btn';
            pill.type = 'button';
            pill.title = 'My Wallet';
            pill.style.cssText = 'cursor: pointer; border: none; font-family: inherit; display: inline-flex; align-items: center;';

            dropdown = document.createElement('div');
            dropdown.id = 'nav-wallet-dropdown';
            dropdown.className = 'wallet-dropdown-menu hidden';
            dropdown.style.cssText = 'position: absolute; right: 0; top: 110%; background: var(--surface-card, #FFF8EE); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); border: 1px solid var(--border-subtle, rgba(121, 11, 19, 0.16)); border-radius: 16px; box-shadow: var(--shadow-hover, 0 18px 42px rgba(121, 11, 19, 0.16)); z-index: 10000; min-width: 220px; overflow: hidden; padding: 8px 0; display: flex; flex-direction: column; text-align: left;';

            dropdown.innerHTML = `
                <a href="/dashboard?tab=wallet" class="wallet-dropdown-item" style="display: flex; align-items: center; gap: 10px; padding: 12px 18px; color: var(--text-body, #5C1D22); text-decoration: none; font-size: 0.88rem; font-weight: 600; transition: 0.2s;" onclick="localStorage.setItem('wallet_action', 'topup')">
                    <i class="ri-add-circle-line" style="color: var(--text-heading, #790B13); font-size: 1.05rem;"></i> Top-up Wallet
                </a>
                <a href="/dashboard?tab=wallet" class="wallet-dropdown-item" style="display: flex; align-items: center; gap: 10px; padding: 12px 18px; color: var(--text-body, #5C1D22); text-decoration: none; font-size: 0.88rem; font-weight: 600; transition: 0.2s;" onclick="localStorage.setItem('wallet_action', 'transactions')">
                    <i class="ri-receipt-line" style="color: var(--text-heading, #790B13); font-size: 1.05rem;"></i> View Transactions
                </a>
                <hr style="border: 0; border-top: 1px solid var(--border-subtle, rgba(121, 11, 19, 0.14)); margin: 6px 0;">
                <a href="/dashboard?tab=wallet" class="wallet-dropdown-item" style="display: flex; align-items: center; gap: 10px; padding: 12px 18px; color: var(--text-heading, #790B13); text-decoration: none; font-size: 0.88rem; font-weight: 700; transition: 0.2s;">
                    <i class="ri-dashboard-line" style="color: var(--text-heading, #790B13); font-size: 1.05rem;"></i> Wallet Dashboard
                </a>
            `;

            wrapper.appendChild(pill);
            wrapper.appendChild(dropdown);

            // Insert next to the cart icon (after .cart-btn)
            const cartBtn = navActions.querySelector('.cart-btn');
            if (cartBtn) {
                cartBtn.after(wrapper);
            } else {
                navActions.prepend(wrapper);
            }

            // Click listener to toggle dropdown
            pill.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                // Close account dropdown if open
                const accMenu = document.getElementById('account-menu');
                if (accMenu) accMenu.classList.add('hidden');
                
                dropdown.classList.toggle('hidden');
            });

            // Click-outside listener
            if (!wrapper.dataset.listenerAttached) {
                document.addEventListener('click', (e) => {
                    if (!wrapper.contains(e.target)) {
                        dropdown.classList.add('hidden');
                    }
                });
                wrapper.dataset.listenerAttached = 'true';
            }
        }

        // Show loading state (skeleton / spinner)
        wrapper.style.display = 'inline-flex';
        pill.innerHTML = `
            <i class="ri-wallet-3-line"></i>
            <span id="nav-wallet-balance" style="display: inline-flex; align-items: center; gap: 4px;">
                <svg class="wallet-spinner" viewBox="0 0 50 50" style="width: 12px; height: 12px; display: inline-block;">
                    <circle cx="25" cy="25" r="20" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" style="stroke-dasharray: 50, 150; stroke-dashoffset: 0;"></circle>
                </svg>
                ...
            </span>
        `;

        try {
            const res = await fetch('/api/user/wallet', { credentials: 'include' });
            if (!res.ok) {
                throw new Error('Failed to fetch wallet');
            }
            const data = await res.json();
            if (data.success && data.wallet) {
                const bal = data.wallet.walletBalance || 0;
                const formatted = `₹${bal.toLocaleString('en-IN')}`;
                pill.innerHTML = `
                    <i class="ri-wallet-3-line"></i>
                    <span id="nav-wallet-balance">${formatted}</span>
                `;
            } else {
                pill.innerHTML = `
                    <i class="ri-wallet-3-line"></i>
                    <span id="nav-wallet-balance">₹0</span>
                `;
            }
        } catch (e) {
            console.error('Error loading nav wallet balance:', e);
            pill.innerHTML = `
                <i class="ri-wallet-3-line"></i>
                <span id="nav-wallet-balance">₹0</span>
            `;
        }
    },
    initAccountDropdown: () => {
        const trigger = document.getElementById('account-trigger');
        const menu = document.getElementById('account-menu');
        const logoutBtn = document.getElementById('logoutBtn');

        if (!trigger || !menu) return;

        trigger.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            menu.classList.toggle('hidden');
        });

        // Close when clicking outside
        document.addEventListener('click', (e) => {
            if (!trigger.contains(e.target) && !menu.contains(e.target)) {
                menu.classList.add('hidden');
            }
        });

        // Connect Logout
        if (logoutBtn) {
            logoutBtn.addEventListener('click', (e) => {
                e.preventDefault();
                VibeAuth.logout();
            });
        }
    },
    showToast: (msg) => {
        let container = document.getElementById('vibe-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'vibe-toast-container';
            container.style.cssText = `
                position: fixed;
                bottom: 92px;
                right: 24px;
                display: flex;
                flex-direction: column;
                gap: 12px;
                align-items: flex-end;
                z-index: 99999999;
                pointer-events: none;
                max-width: 400px;
                width: calc(100% - 32px);
            `;
            document.body.appendChild(container);
        }

        const escapeHtml = (val) => String(val ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const rawMsg = String(msg ?? '').trim();
        const cleanedMsg = rawMsg.replace(/^(?:✅|⚠️|❌|ℹ️|♻️)\s*/u, '');

        let bg = 'rgba(15, 23, 42, 0.92)';
        let border = '1px solid rgba(255, 255, 255, 0.18)';
        let color = '#f8fafc';
        let icon = 'ℹ️';
        
        const lowerMsg = rawMsg.toLowerCase();
        if (lowerMsg.includes('success') || lowerMsg.includes('✅') || lowerMsg.includes('saved') || lowerMsg.includes('completed') || lowerMsg.includes('added') || lowerMsg.includes('sent')) {
            bg = 'rgba(236, 253, 245, 0.95)';
            border = '1px solid rgba(16, 185, 129, 0.38)';
            color = '#065f46';
            icon = '✅';
        } else if (lowerMsg.includes('error') || lowerMsg.includes('failed') || lowerMsg.includes('not be') || lowerMsg.includes('❌') || lowerMsg.includes('insufficient') || lowerMsg.includes('invalid') || lowerMsg.includes('missing') || lowerMsg.includes('required') || lowerMsg.includes('⚠️')) {
            bg = 'rgba(255, 241, 242, 0.96)';
            border = '1px solid rgba(239, 68, 68, 0.38)';
            color = '#991b1b';
            icon = '⚠️';
        }

        const toast = document.createElement('div');
        toast.className = 'vibe-toast-item';
        toast.style.cssText = `
            background: ${bg};
            border: ${border};
            color: ${color};
            backdrop-filter: blur(22px) saturate(160%);
            -webkit-backdrop-filter: blur(22px) saturate(160%);
            box-shadow: 0 16px 36px rgba(15, 23, 42, 0.16);
            font-size: 0.88rem;
            font-weight: 600;
            border-radius: 16px;
            padding: 13px 18px;
            display: flex;
            align-items: flex-start;
            gap: 10px;
            font-family: inherit;
            width: 100%;
            pointer-events: auto;
            opacity: 0;
            transform: translateY(20px);
            transition: all 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        `;

        toast.innerHTML = `<span style="font-size:1.05rem;flex-shrink:0;line-height:1.35;">${icon}</span> <span style="line-height:1.45;">${escapeHtml(cleanedMsg || rawMsg)}</span>`;
        container.appendChild(toast);

        // Animate entrance
        setTimeout(() => {
            toast.style.opacity = '1';
            toast.style.transform = 'translateY(0)';
        }, 30);

        // Auto-dismiss after reading time
        const dismissMs = (cleanedMsg.length > 75 || icon === '⚠️') ? 4800 : 3200;
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(-16px)';
            setTimeout(() => {
                toast.remove();
                if (container.children.length === 0) {
                    container.remove();
                }
            }, 400);
        }, dismissMs);
    },
    showConfirm: (message, onConfirm, onCancel) => {
        let overlay = document.getElementById('global-confirm-modal');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'global-confirm-modal';
            overlay.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100vw;
                height: 100vh;
                background: rgba(15, 23, 42, 0.4);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                display: flex;
                justify-content: center;
                align-items: center;
                z-index: 9999999;
                opacity: 0;
                transition: opacity 0.3s ease;
            `;
            document.body.appendChild(overlay);
        }

        const escapeHtml = (val) => String(val ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        overlay.innerHTML = `
            <div style="
                background: var(--surface-card, #FFF8EE);
                backdrop-filter: blur(26px);
                -webkit-backdrop-filter: blur(26px);
                border: 1px solid var(--border-subtle, rgba(121, 11, 19, 0.16));
                border-radius: 24px;
                padding: 32px;
                width: 90%;
                max-width: 420px;
                box-shadow: var(--shadow-hover, 0 22px 48px rgba(0, 0, 0, 0.22));
                text-align: center;
                transform: scale(0.9);
                transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
            " class="confirm-content">
                <div style="font-size: 2.5rem; margin-bottom: 14px;">⚠️</div>
                <h3 style="margin: 0 0 10px 0; font-size: 1.3rem; font-weight: 800; color: var(--text-heading, #790B13); font-family: var(--font-display, inherit);">Please Confirm</h3>
                <p style="margin: 0 0 28px 0; font-size: 0.95rem; color: var(--text-body, #5C1D22); line-height: 1.5; font-family: inherit; font-weight: 600;">${escapeHtml(message)}</p>
                <div style="display: flex; gap: 14px; justify-content: center;">
                    <button id="confirm-cancel-btn" style="
                        background: var(--surface-pill, #F5DEC2);
                        color: var(--text-body, #5C1D22);
                        border: 1px solid var(--border-subtle, rgba(121, 11, 19, 0.2));
                        padding: 12px 24px;
                        border-radius: 12px;
                        font-weight: 700;
                        font-size: 0.92rem;
                        cursor: pointer;
                        flex: 1;
                        transition: all 0.25s;
                        font-family: inherit;
                    ">Cancel</button>
                    <button id="confirm-ok-btn" style="
                        background: var(--vg-cta-bg, #790B13);
                        color: var(--vg-cta-text, #FFF0DC);
                        border: none;
                        padding: 12px 24px;
                        border-radius: 12px;
                        font-weight: 700;
                        font-size: 0.92rem;
                        cursor: pointer;
                        flex: 1;
                        box-shadow: var(--shadow-card, 0 12px 24px rgba(121, 11, 19, 0.24));
                        transition: all 0.25s;
                        font-family: inherit;
                    ">Confirm</button>
                </div>
            </div>
        `;

        overlay.style.display = 'flex';
        overlay.offsetHeight;
        overlay.style.opacity = '1';
        overlay.querySelector('.confirm-content').style.transform = 'scale(1)';

        const closeConfirm = () => {
            overlay.style.opacity = '0';
            overlay.querySelector('.confirm-content').style.transform = 'scale(0.9)';
            setTimeout(() => {
                overlay.style.display = 'none';
            }, 300);
        };

        const handleCancel = () => {
            closeConfirm();
            if (typeof onCancel === 'function') onCancel();
        };

        const handleConfirm = () => {
            closeConfirm();
            if (typeof onConfirm === 'function') onConfirm();
        };

        overlay.querySelector('#confirm-cancel-btn').onclick = handleCancel;
        overlay.querySelector('#confirm-ok-btn').onclick = handleConfirm;
        overlay.onclick = (e) => {
            if (e.target === overlay) handleCancel();
        };
    }
};

(function() {
    window.alert = function (msg) {
        if (typeof VibeUI !== 'undefined' && typeof VibeUI.showToast === 'function') {
            VibeUI.showToast(msg);
        } else {
            console.log("Native Alert:", msg);
        }
    };
})();

window.VibeTheme = VibeTheme;
window.VibeUI = VibeUI;
window.VibeGuestCart = VibeGuestCart;
window.TopBanner = TopBanner;
