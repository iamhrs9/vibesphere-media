/**
 * VibeSphere Media — GA4 Custom Conversion & Lead Events (G-T2S183WP4V)
 * Tracks key agency conversion actions across public pages without blocking navigation.
 */
(function () {
    'use strict';

    function trackEvent(eventName, params) {
        try {
            if (typeof window.gtag === 'function') {
                window.gtag('event', eventName, Object.assign({ page_path: window.location.pathname }, params || {}));
            }
        } catch (_e) { }
    }

    window.vibeTrackGaEvent = trackEvent;

    if (window.location.pathname.includes('checkout')) {
        trackEvent('begin_checkout', { currency: 'INR' });
    }

    document.addEventListener('click', function (event) {
        const targetEl = event.target && event.target.closest ? event.target.closest('a, button') : null;
        if (!targetEl) return;

        const ctaType = targetEl.getAttribute('data-ga-cta');
        if (ctaType) {
            trackEvent('blog_cta_click', {
                cta_type: ctaType,
                article_slug: targetEl.getAttribute('data-ga-slug') || '',
                link_url: targetEl.getAttribute('href') || ''
            });
        }

        const href = String(targetEl.getAttribute('href') || '');
        if (/wa\.me\/|api\.whatsapp\.com/i.test(href)) {
            trackEvent('generate_lead', {
                method: 'whatsapp',
                cta_location: ctaType || window.location.pathname,
                link_text: (targetEl.textContent || '').trim().slice(0, 60)
            });
            return;
        }

        if (/^tel:/i.test(href)) {
            trackEvent('contact_click', { method: 'phone', target: href.replace(/^tel:/i, '') });
            return;
        }
        if (/^mailto:/i.test(href)) {
            trackEvent('contact_click', { method: 'email', target: href.replace(/^mailto:/i, '') });
            return;
        }

        const onclickAttr = String(targetEl.getAttribute('onclick') || '');
        if (/addToCart|buyNow/i.test(onclickAttr) || targetEl.classList.contains('add-cart-btn') || targetEl.classList.contains('buy-now-btn')) {
            trackEvent('add_to_cart', {
                currency: 'INR',
                source_text: (targetEl.textContent || '').trim().slice(0, 60)
            });
        }
    }, { passive: true });
})();

