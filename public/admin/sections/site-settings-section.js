window.initSiteSettingsSection = async function () {
    const section = document.getElementById('site-settings-section');
    if (!section) return;

    const notify = (msg, type = 'info') => {
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type);
        } else if (window.VibeUI && typeof window.VibeUI.showToast === 'function') {
            window.VibeUI.showToast(msg);
        }
    };

    if (!section.dataset.moduleMounted) {
        section.dataset.moduleMounted = 'true';

        section.innerHTML = `
            <div class="h-full w-full flex flex-col p-6 animate-fade-in" style="background: #f8fafc; font-family: 'Outfit', sans-serif;">
                <div class="flex justify-between items-center mb-8 flex-wrap gap-3">
                    <div>
                        <h2 class="text-3xl font-bold text-slate-800 flex items-center gap-3">
                            <i class="ri-settings-4-fill text-indigo-600"></i> Site Settings
                        </h2>
                        <p class="text-slate-500 mt-1 text-sm font-medium">Manage global compliance modes, name privacy, blog branding, and About page version.</p>
                    </div>
                </div>

                <div class="flex flex-col gap-5 max-w-3xl">
                    <!-- 1. SMM Visibility Toggle -->
                    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                        <div class="p-6">
                            <div class="flex items-center justify-between gap-4">
                                <div>
                                    <h3 class="text-lg font-bold text-slate-800">SMM Packages Visibility (Gateway Mode)</h3>
                                    <p class="text-slate-500 text-sm mt-1">If turned off, all SMM related packages and "Boost Socials" buttons will be hidden from the frontend to pass payment gateway compliance audits.</p>
                                </div>
                                <label class="relative inline-flex items-center cursor-pointer ml-4 flex-shrink-0">
                                    <input type="checkbox" id="smmToggle" class="sr-only peer">
                                    <div class="w-14 h-7 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-indigo-600"></div>
                                </label>
                            </div>
                        </div>
                    </div>

                    <!-- 2. Hide Owner Name Sitewide Toggle -->
                    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                        <div class="p-6">
                            <div class="flex items-center justify-between gap-4">
                                <div>
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <h3 class="text-lg font-bold text-slate-800">Hide My Name Sitewide</h3>
                                        <span id="hideOwnerStatusBadge" class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">Visible</span>
                                    </div>
                                    <p class="text-slate-500 text-sm mt-1">Turn ON to hide <strong>Harsh / Kumar</strong>, personal handles, contact number <strong>8302485826</strong>, and swap <strong>Sri Ganganagar / Rajasthan</strong> addresses to <strong>Indore, Madhya Pradesh</strong> across the entire website (Terms, Privacy, Refund, About, Contact, Blogs, AI Chat). Saved database text stays safe and reappears when turned OFF.</p>
                                </div>
                                <label class="relative inline-flex items-center cursor-pointer ml-4 flex-shrink-0">
                                    <input type="checkbox" id="hideOwnerNameToggle" class="sr-only peer">
                                    <div class="w-14 h-7 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-indigo-600"></div>
                                </label>
                            </div>
                        </div>
                    </div>

                    <!-- 3. Real vs Fake About Page Switcher -->
                    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                        <div class="p-6">
                            <div class="flex items-start justify-between gap-4 flex-wrap">
                                <div class="flex-1 min-w-[240px]">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <h3 class="text-lg font-bold text-slate-800">About Page Version</h3>
                                        <span id="aboutModeBadge" class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Real About Page</span>
                                    </div>
                                    <p class="text-slate-500 text-sm mt-1">Switch <code>/about</code> between your real team About page and a faceless agency About page with zero personal names or photos.</p>
                                </div>
                                <a href="/about" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700 bg-indigo-50 px-3.5 py-2 rounded-xl transition">
                                    <i class="ri-external-link-line"></i> Preview /about
                                </a>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                                <button type="button" id="aboutModeRealBtn" data-about-mode="real"
                                    class="text-left p-4 rounded-xl border-2 border-indigo-600 bg-indigo-50/60 transition cursor-pointer">
                                    <div class="flex items-center justify-between">
                                        <span class="font-bold text-slate-800 text-sm">Real About Page</span>
                                        <i class="ri-user-star-line text-indigo-600 text-lg"></i>
                                    </div>
                                    <p class="text-xs text-slate-500 mt-1">Shows the real leadership &amp; team members page.</p>
                                </button>

                                <button type="button" id="aboutModeFakeBtn" data-about-mode="fake"
                                    class="text-left p-4 rounded-xl border-2 border-slate-200 bg-white hover:border-slate-300 transition cursor-pointer">
                                    <div class="flex items-center justify-between">
                                        <span class="font-bold text-slate-800 text-sm">Fake / No-Names About Page</span>
                                        <i class="ri-shield-user-line text-slate-500 text-lg"></i>
                                    </div>
                                    <p class="text-xs text-slate-500 mt-1">Shows agency divisions only — zero personal names or photos.</p>
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- 4. Blog Branding & Author Name Override -->
                    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                        <div class="p-6">
                            <div class="flex items-center justify-between gap-4">
                                <div>
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <h3 class="text-lg font-bold text-slate-800">Blog Brand &amp; Author Override</h3>
                                        <span id="blogBrandingBadge" class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">Default: VibeSphere</span>
                                    </div>
                                    <p class="text-slate-500 text-sm mt-1">Turn ON to replace <strong>VibeSphere.</strong> in the blog header and <strong>VibeSphere Team</strong> author badge with your custom brand &amp; author name (e.g. <code>stublogs</code>). Turn OFF anytime to restore VibeSphere branding.</p>
                                </div>
                                <label class="relative inline-flex items-center cursor-pointer ml-4 flex-shrink-0">
                                    <input type="checkbox" id="blogBrandingToggle" class="sr-only peer">
                                    <div class="w-14 h-7 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-indigo-600"></div>
                                </label>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100">
                                <div>
                                    <label class="block text-xs font-bold text-slate-600 uppercase tracking-wide mb-1.5">Top Header Brand Text</label>
                                    <input type="text" id="blogBrandNameInput" placeholder="stublogs" value="stublogs"
                                        class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 focus:bg-white">
                                </div>
                                <div>
                                    <label class="block text-xs font-bold text-slate-600 uppercase tracking-wide mb-1.5">Blog Author Display Name</label>
                                    <input type="text" id="blogAuthorNameInput" placeholder="StuBlogs Team" value="StuBlogs Team"
                                        class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 focus:bg-white">
                                </div>
                            </div>

                            <div class="flex items-center justify-between gap-3 mt-4 flex-wrap">
                                <a href="/blog" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700 bg-indigo-50 px-3.5 py-2 rounded-xl transition">
                                    <i class="ri-external-link-line"></i> Preview /blog
                                </a>
                                <button type="button" id="saveBlogBrandingBtn"
                                    class="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition cursor-pointer">
                                    Save Blog Names
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <div id="settingsLoading" class="mt-8 text-center hidden">
                    <i class="ri-loader-4-line text-3xl animate-spin text-indigo-500"></i>
                    <p class="text-slate-500 mt-2">Saving configuration...</p>
                </div>
            </div>
        `;

        const smmToggle = document.getElementById('smmToggle');
        const hideOwnerToggle = document.getElementById('hideOwnerNameToggle');
        const realBtn = document.getElementById('aboutModeRealBtn');
        const fakeBtn = document.getElementById('aboutModeFakeBtn');
        const blogBrandingToggle = document.getElementById('blogBrandingToggle');
        const blogBrandInput = document.getElementById('blogBrandNameInput');
        const blogAuthorInput = document.getElementById('blogAuthorNameInput');
        const saveBlogBrandingBtn = document.getElementById('saveBlogBrandingBtn');
        const loader = document.getElementById('settingsLoading');

        const renderSettingsUI = (data) => {
            if (!data) return;
            if (typeof data.isSmmEnabled === 'boolean' && smmToggle) {
                smmToggle.checked = data.isSmmEnabled;
            }
            if (typeof data.hideOwnerName === 'boolean' && hideOwnerToggle) {
                hideOwnerToggle.checked = data.hideOwnerName;
                const badge = document.getElementById('hideOwnerStatusBadge');
                if (badge) {
                    badge.textContent = data.hideOwnerName ? 'Hidden Sitewide' : 'Visible';
                    badge.className = data.hideOwnerName
                        ? 'text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800'
                        : 'text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600';
                }
            }
            const mode = data.aboutPageMode === 'fake' ? 'fake' : 'real';
            const aboutBadge = document.getElementById('aboutModeBadge');
            if (aboutBadge) {
                aboutBadge.textContent = mode === 'fake' ? 'Fake / No-Names Page Active' : 'Real About Page Active';
                aboutBadge.className = mode === 'fake'
                    ? 'text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800'
                    : 'text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700';
            }
            if (realBtn && fakeBtn) {
                realBtn.className = mode === 'real'
                    ? 'text-left p-4 rounded-xl border-2 border-indigo-600 bg-indigo-50/60 transition cursor-pointer'
                    : 'text-left p-4 rounded-xl border-2 border-slate-200 bg-white hover:border-slate-300 transition cursor-pointer';
                fakeBtn.className = mode === 'fake'
                    ? 'text-left p-4 rounded-xl border-2 border-indigo-600 bg-indigo-50/60 transition cursor-pointer'
                    : 'text-left p-4 rounded-xl border-2 border-slate-200 bg-white hover:border-slate-300 transition cursor-pointer';
            }

            if (typeof data.blogBrandingEnabled === 'boolean' && blogBrandingToggle) {
                blogBrandingToggle.checked = data.blogBrandingEnabled;
            }
            if (blogBrandInput && typeof data.blogBrandName === 'string') {
                blogBrandInput.value = data.blogBrandName || 'stublogs';
            }
            if (blogAuthorInput && typeof data.blogAuthorName === 'string') {
                blogAuthorInput.value = data.blogAuthorName || 'StuBlogs Team';
            }
            const blogBadge = document.getElementById('blogBrandingBadge');
            if (blogBadge) {
                const enabled = Boolean(data.blogBrandingEnabled);
                const brandText = data.blogBrandName || 'stublogs';
                blogBadge.textContent = enabled ? `Active: ${brandText}` : 'Default: VibeSphere';
                blogBadge.className = enabled
                    ? 'text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800'
                    : 'text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600';
            }
        };

        const saveComplianceUpdate = async (payload, onRevert) => {
            loader.classList.remove('hidden');
            try {
                const res = await fetch('/api/admin/site-settings/compliance', {
                    method: 'PUT',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) {
                    renderSettingsUI(data);
                    notify('✅ Settings updated successfully', 'success');
                } else {
                    onRevert?.();
                    notify('❌ Failed to update settings: ' + (data.error || data.message || res.status), 'error');
                }
            } catch (error) {
                console.error('Error updating compliance settings', error);
                onRevert?.();
                notify('❌ Failed to connect to server', 'error');
            } finally {
                loader.classList.add('hidden');
            }
        };

        section._renderSettingsUI = renderSettingsUI;

        smmToggle.addEventListener('change', (e) => {
            const nextVal = e.target.checked;
            saveComplianceUpdate({ isSmmEnabled: nextVal }, () => {
                e.target.checked = !nextVal;
            });
        });

        hideOwnerToggle.addEventListener('change', (e) => {
            const nextVal = e.target.checked;
            saveComplianceUpdate({ hideOwnerName: nextVal }, () => {
                e.target.checked = !nextVal;
            });
        });

        realBtn.addEventListener('click', () => {
            saveComplianceUpdate({ aboutPageMode: 'real' });
        });

        fakeBtn.addEventListener('click', () => {
            saveComplianceUpdate({ aboutPageMode: 'fake' });
        });

        blogBrandingToggle.addEventListener('change', (e) => {
            const nextVal = e.target.checked;
            saveComplianceUpdate({
                blogBrandingEnabled: nextVal,
                blogBrandName: blogBrandInput.value.trim() || 'stublogs',
                blogAuthorName: blogAuthorInput.value.trim() || 'StuBlogs Team'
            }, () => {
                e.target.checked = !nextVal;
            });
        });

        saveBlogBrandingBtn.addEventListener('click', () => {
            saveComplianceUpdate({
                blogBrandingEnabled: blogBrandingToggle.checked,
                blogBrandName: blogBrandInput.value.trim() || 'stublogs',
                blogAuthorName: blogAuthorInput.value.trim() || 'StuBlogs Team'
            });
        });
    }

    try {
        const res = await fetch('/api/site-settings/compliance', { credentials: 'include' });
        const data = await res.json();
        if (data.success) {
            section._renderSettingsUI?.(data);
        }
    } catch (e) {
        console.error('Failed to load compliance settings', e);
        notify('Failed to load settings', 'error');
    }
};
