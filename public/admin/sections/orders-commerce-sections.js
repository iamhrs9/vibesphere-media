(function () {
    let orderStaffOptionsCache = [];

    const SECTION_HTML = {
        "reviews": "<div id=\"reviews\" class=\"section\" data-module-mounted=\"true\">\n                <h3>Manage General Reviews</h3>\n                <div class=\"table-responsive\" style=\"overflow-x: auto; width: 100%; -webkit-overflow-scrolling: touch;\">\n                    <table>\n                        <thead>\n                            <tr>\n                                <th>Date</th>\n                                <th>User</th>\n                                <th>Rating</th>\n                                <th>Message</th>\n                                <th>Action</th>\n                            </tr>\n                        </thead>\n                        <tbody id=\"reviewsTable\"></tbody>\n                    </table>\n                </div>\n            </div>",
        "review-moderation": "<div id=\"review-moderation\" class=\"section\" data-module-mounted=\"true\">\n                <h3>🛡️ Package Review Moderation</h3>\n                <p style=\"color:#64748b; font-size:0.9rem; margin-bottom:15px;\">Approve or reject customer reviews for\n                    specific packages.</p>\n                <div class=\"table-responsive\" style=\"overflow-x: auto; width: 100%; -webkit-overflow-scrolling: touch;\">\n                    <table>\n                        <thead>\n                            <tr>\n                                <th>Package</th>\n                                <th>User</th>\n                                <th>Rating</th>\n                                <th>Comment</th>\n                                <th>Actions</th>\n                            </tr>\n                        </thead>\n                        <tbody id=\"pendingReviewsTable\">\n                            <tr>\n                                <td colspan=\"5\" style=\"text-align:center;\">Loading pending reviews...</td>\n                            </tr>\n                        </tbody>\n                    </table>\n                </div>\n            </div>",
        "handover-doc": "<div id=\"handover-doc\" class=\"section\" data-module-mounted=\"true\">\n                <div class=\"premium-section\">\n                    <div class=\"section-header\">\n                        <div>\n                            <h2 class=\"section-title\">Delivered Projects</h2>\n                            <p class=\"section-subtitle\">Generate verified handover documents and manage already delivered project certificates from one clean workspace.</p>\n                        </div>\n                        <div class=\"section-actions\">\n                            <button onclick=\"fetchHandovers()\" class=\"section-refresh-btn\"><i class=\"ri-refresh-line\"></i> Refresh</button>\n                        </div>\n                    </div>\n                    <div class=\"staff-card\" style=\"padding: 30px;\">\n                        <form id=\"secureHandoverForm\" onsubmit=\"generateHandover(event)\">\n                            <div style=\"display: flex; gap: 15px; margin-bottom: 15px;\">\n                                <input type=\"text\" id=\"hOrder\" placeholder=\"Order No (e.g. #ORD-123)\" required style=\"flex:1; padding: 10px; border: 1px solid #ddd; border-radius: 5px;\">\n                                <input type=\"text\" id=\"hClient\" placeholder=\"Client Name\" required style=\"flex:1; padding: 10px; border: 1px solid #ddd; border-radius: 5px;\">\n                            </div>\n                            <div style=\"display: flex; gap: 15px; margin-bottom: 15px;\">\n                                <input type=\"text\" id=\"hProject\" placeholder=\"Project Title\" required style=\"flex:1; padding: 10px; border: 1px solid #ddd; border-radius: 5px;\">\n                                <input type=\"date\" id=\"hDelDate\" required style=\"flex:1; padding: 10px; border: 1px solid #ddd; border-radius: 5px;\" title=\"Delivery Date\">\n                                <input type=\"date\" id=\"hSupDate\" required style=\"flex:1; padding: 10px; border: 1px solid #ddd; border-radius: 5px;\" title=\"Support Valid Till\">\n                            </div>\n                            <input type=\"text\" id=\"hLink\" placeholder=\"Live Link / Proof URL\" required style=\"width: 100%; padding: 10px; margin-bottom: 15px; border: 1px solid #ddd; border-radius: 5px;\">\n                            <textarea id=\"hNotes\" rows=\"2\" placeholder=\"Admin Notes (Optional)\" style=\"width: 100%; padding: 10px; margin-bottom: 15px; border: 1px solid #ddd; border-radius: 5px;\"></textarea>\n                            <div style=\"display: flex; gap: 15px;\">\n                                <button type=\"submit\" id=\"btnHandover\" class=\"btn-publish\" style=\"flex: 1; background: #6c63ff;\">📥 Download PDF</button>\n                                <button type=\"button\" id=\"btnEmailHandover\" class=\"btn-publish\" style=\"flex: 1; background: #10b981;\" onclick=\"emailHandover(event)\">📧 Email to Client</button>\n                            </div>\n                        </form>\n                    </div>\n                    <div class=\"modern-table-shell\">\n                        <div class=\"table-head\">\n                            <div>\n                                <h3 style=\"margin:0;font-size:1.02rem;color:var(--text);\">Delivery Archive</h3>\n                                <p class=\"section-subtitle\" style=\"margin-top:6px;\">Previously generated certificates and resend/download controls.</p>\n                            </div>\n                        </div>\n                        <div class=\"table-responsive\" style=\"overflow-x:auto;width:100%;\">\n                            <table class=\"modern-list-table\">\n                                <thead>\n                                    <tr>\n                                        <th>Date</th>\n                                        <th>Certificate</th>\n                                        <th>Order No</th>\n                                        <th>Client &amp; Project</th>\n                                        <th>Actions</th>\n                                    </tr>\n                                </thead>\n                                <tbody id=\"certificatesTableBody\"></tbody>\n                            </table>\n                        </div>\n                    </div>\n                </div>\n            </div>",
        "orders": "<div id=\"orders\" class=\"section\" data-module-mounted=\"true\">\n                <div class=\"premium-section\">\n                    <div class=\"smm-glass-hero\">\n                        <div class=\"section-header\" style=\"position:relative;z-index:1;\">\n                            <div>\n                                <span class=\"smm-hero-eyebrow\"><i class=\"ri-briefcase-4-line\"></i> Agency &amp; Project Desk</span>\n                                <h2 class=\"section-title\">Orders</h2>\n                                <p class=\"section-subtitle\">Track client projects, transactions, staff assignments, invoices, and refunds from a clear glass workspace.</p>\n                            </div>\n                            <div class=\"section-actions\">\n                                <div class=\"smm-search-glass\">\n                                    <i class=\"ri-search-line\"></i>\n                                    <input id=\"orderSearch\" type=\"text\" placeholder=\"Search ID, customer, package, staff...\" oninput=\"renderAgencyOrdersFromCache()\">\n                                </div>\n                                <button type=\"button\" onclick=\"openCustomDealModal()\" class=\"section-refresh-btn\" style=\"background:linear-gradient(135deg,#059669,#10b981);color:#ffffff;border:none;font-weight:800;\"><i class=\"ri-links-line\"></i> Split / Custom Deal</button>\n                                <button onclick=\"fetchOrders()\" class=\"section-refresh-btn\" style=\"background:rgba(255,255,255,0.85);backdrop-filter:blur(10px);\"><i class=\"ri-refresh-line\"></i> Refresh</button>\n                            </div>\n                        </div>\n                        <div class=\"smm-kpi-grid\" style=\"position:relative;z-index:1;\">\n                            <button type=\"button\" class=\"smm-kpi-card is-active\" data-agency-filter=\"all\" onclick=\"setAgencyOrderFilter('all')\">\n                                <div class=\"smm-kpi-label\"><span>Total Orders</span><i class=\"ri-stack-line\" style=\"color:#4f46e5;\"></i></div>\n                                <div class=\"smm-kpi-value\" id=\"agencyKpiTotalCount\">0</div>\n                                <div class=\"smm-kpi-sub\" id=\"agencyKpiPaidRevenue\">Paid Revenue: ₹0.00</div>\n                            </button>\n                            <button type=\"button\" class=\"smm-kpi-card\" data-agency-filter=\"active\" onclick=\"setAgencyOrderFilter('active')\">\n                                <div class=\"smm-kpi-label\"><span>Active Projects</span><i class=\"ri-loader-4-line\" style=\"color:#0284c7;\"></i></div>\n                                <div class=\"smm-kpi-value\" id=\"agencyKpiActiveCount\">0</div>\n                                <div class=\"smm-kpi-sub\">Pending / In Progress / Review</div>\n                            </button>\n                            <button type=\"button\" class=\"smm-kpi-card\" data-agency-filter=\"completed\" onclick=\"setAgencyOrderFilter('completed')\">\n                                <div class=\"smm-kpi-label\"><span>Completed</span><i class=\"ri-checkbox-circle-line\" style=\"color:#059669;\"></i></div>\n                                <div class=\"smm-kpi-value\" id=\"agencyKpiCompletedCount\">0</div>\n                                <div class=\"smm-kpi-sub\">Delivered client orders</div>\n                            </button>\n                            <button type=\"button\" class=\"smm-kpi-card\" data-agency-filter=\"attention\" onclick=\"setAgencyOrderFilter('attention')\">\n                                <div class=\"smm-kpi-label\"><span>Needs Action</span><i class=\"ri-user-add-line\" style=\"color:#d97706;\"></i></div>\n                                <div class=\"smm-kpi-value\" id=\"agencyKpiAttentionCount\">0</div>\n                                <div class=\"smm-kpi-sub\">Verify / Unassigned / Cancelled / Refund</div>\n                            </button>\n                        </div>\n                    </div>\n\n                    <div class=\"smm-glass-table-shell\">\n                        <div class=\"smm-filter-bar\">\n                            <div class=\"smm-filter-pills\">\n                                <button type=\"button\" class=\"smm-filter-pill active\" data-agency-filter=\"all\" onclick=\"setAgencyOrderFilter('all')\">All <span class=\"pill-count\" id=\"agencyPillAll\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-agency-filter=\"pending_verify\" onclick=\"setAgencyOrderFilter('pending_verify')\">⏳ Verify Payment <span class=\"pill-count\" id=\"agencyPillPendingVerify\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-agency-filter=\"partially_paid\" onclick=\"setAgencyOrderFilter('partially_paid')\">💳 Partially Paid <span class=\"pill-count\" id=\"agencyPillPartiallyPaid\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-agency-filter=\"active\" onclick=\"setAgencyOrderFilter('active')\">Active <span class=\"pill-count\" id=\"agencyPillActive\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-agency-filter=\"completed\" onclick=\"setAgencyOrderFilter('completed')\">Completed <span class=\"pill-count\" id=\"agencyPillCompleted\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-agency-filter=\"unassigned\" onclick=\"setAgencyOrderFilter('unassigned')\">Unassigned <span class=\"pill-count\" id=\"agencyPillUnassigned\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-agency-filter=\"cancelled\" onclick=\"setAgencyOrderFilter('cancelled')\">Cancelled <span class=\"pill-count\" id=\"agencyPillCancelled\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-agency-filter=\"refund_pending\" onclick=\"setAgencyOrderFilter('refund_pending')\">Refund Pending <span class=\"pill-count\" id=\"agencyPillRefundPending\">0</span></button>\n                            </div>\n                            <div id=\"agencyVisibleCountLabel\" style=\"font-size:0.78rem;font-weight:700;color:#64748b;\">Showing 0 orders</div>\n                        </div>\n                        <div class=\"table-responsive\" style=\"overflow-x:auto;width:100%;\">\n                            <table class=\"modern-list-table smm-glass-table\">\n                                <thead>\n                                    <tr>\n                                        <th>Order &amp; Payment</th>\n                                        <th>Customer &amp; Link</th>\n                                        <th>Packages &amp; Specs</th>\n                                        <th>Value &amp; Staff</th>\n                                        <th>Status &amp; Actions</th>\n                                    </tr>\n                                </thead>\n                                <tbody id=\"ordersTable\"></tbody>\n                            </table>\n                        </div>\n                    </div>\n                </div>\n\n                <div id=\"agencyOrderDetailModal\" class=\"smm-glass-modal-backdrop\" onclick=\"if(event.target===this) closeAgencyOrderDetailModal()\">\n                    <div class=\"smm-glass-modal-card\">\n                        <div style=\"display:flex;justify-content:space-between;align-items:flex-start;gap:12px;\">\n                            <div>\n                                <div style=\"display:flex;align-items:center;gap:8px;flex-wrap:wrap;\">\n                                    <span id=\"agencyDetailOrderIdBadge\" class=\"smm-order-id-pill\">#ORD</span>\n                                    <span id=\"agencyDetailBadgesWrap\" style=\"display:inline-flex;gap:6px;flex-wrap:wrap;\"></span>\n                                </div>\n                                <p id=\"agencyDetailSubMeta\" style=\"margin:6px 0 0;font-size:0.82rem;color:#64748b;font-weight:600;\"></p>\n                            </div>\n                            <button type=\"button\" onclick=\"closeAgencyOrderDetailModal()\" style=\"border:1px solid rgba(203,213,225,0.8);background:rgba(255,255,255,0.85);width:34px;height:34px;min-height:34px;border-radius:50%;font-size:1.15rem;cursor:pointer;color:#475569;\">×</button>\n                        </div>\n                        <div id=\"agencyDetailPanels\" class=\"smm-detail-grid\"></div>\n                        <div id=\"agencyDetailFooterActions\" style=\"display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:18px;padding-top:14px;border-top:1px solid rgba(203,213,225,0.6);\"></div>\n                    </div>\n                </div>\n\n                <div id=\"customDealModal\" class=\"smm-glass-modal-backdrop\" onclick=\"if(event.target===this) closeCustomDealModal()\">\n                    <div class=\"smm-glass-modal-card\" style=\"max-width:680px;max-height:90vh;overflow-y:auto;\">\n                        <div style=\"display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;\">\n                            <div>\n                                <h3 style=\"margin:0;font-size:1.15rem;color:#0f172a;font-weight:800;\">✨ Create Split Payment / Custom Deal Link</h3>\n                                <p style=\"margin:4px 0 0;font-size:0.82rem;color:#64748b;\">Negotiate a custom discounted total or advance milestone and generate a secure client checkout link.</p>\n                            </div>\n                            <button type=\"button\" onclick=\"closeCustomDealModal()\" style=\"border:1px solid rgba(203,213,225,0.8);background:rgba(255,255,255,0.85);width:34px;height:34px;min-height:34px;border-radius:50%;font-size:1.15rem;cursor:pointer;color:#475569;\">×</button>\n                        </div>\n                        <div style=\"display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;\">\n                            <div style=\"grid-column:1 / -1;\">\n                                <label style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Deal / Project Title *</label>\n                                <input type=\"text\" id=\"dealTitleInput\" placeholder=\"e.g. Custom Ecommerce Website + SEO (Discounted)\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;font-size:0.88rem;\">\n                            </div>\n                            <div>\n                                <label style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Final Total Price (₹) *</label>\n                                <input type=\"number\" id=\"dealTotalAmountInput\" min=\"1\" step=\"1\" placeholder=\"e.g. 12000\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;font-size:0.9rem;font-weight:700;\">\n                            </div>\n                            <div>\n                                <label style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Minimum Advance Now (₹) *</label>\n                                <input type=\"number\" id=\"dealAdvanceAmountInput\" min=\"1\" step=\"1\" placeholder=\"e.g. 4000\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;font-size:0.9rem;font-weight:700;\">\n                            </div>\n                            <div>\n                                <label style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Client Name</label>\n                                <input type=\"text\" id=\"dealClientNameInput\" placeholder=\"Client Full Name\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;font-size:0.86rem;\">\n                            </div>\n                            <div>\n                                <label style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Client Email (Recommended)</label>\n                                <input type=\"email\" id=\"dealClientEmailInput\" placeholder=\"client@example.com\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;font-size:0.86rem;\">\n                            </div>\n                            <div>\n                                <label style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Client Phone / WhatsApp</label>\n                                <input type=\"text\" id=\"dealClientPhoneInput\" placeholder=\"+91 98XXXXXXXX\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;font-size:0.86rem;\">\n                            </div>\n                            <div style=\"display:flex;align-items:center;gap:8px;padding-top:18px;\">\n                                <input type=\"checkbox\" id=\"dealAllowFullToggle\" checked style=\"width:18px;height:18px;accent-color:#059669;\">\n                                <label for=\"dealAllowFullToggle\" style=\"font-size:0.82rem;font-weight:700;color:#334155;cursor:pointer;\">Allow Full / Custom Amount Toggle</label>\n                            </div>\n                            <div style=\"grid-column:1 / -1;\">\n                                <label style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Scope / Notes for Client</label>\n                                <textarea id=\"dealNotesInput\" rows=\"2\" placeholder=\"Agreed deliverables, timeline, or discount note...\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;font-size:0.84rem;\"></textarea>\n                            </div>\n                        </div>\n                        <div style=\"display:flex;justify-content:flex-end;gap:10px;margin-bottom:14px;\">\n                            <button type=\"button\" onclick=\"createAdminCustomDeal()\" id=\"createDealSubmitBtn\" class=\"smm-glass-btn primary\" style=\"background:linear-gradient(135deg,#059669,#10b981);border:none;color:#ffffff;padding:10px 18px;font-weight:800;\">🔗 Generate Checkout Link</button>\n                        </div>\n                        <div id=\"dealGeneratedLinkWrap\" style=\"display:none;margin-bottom:16px;padding:12px 14px;border-radius:12px;background:rgba(240,253,244,0.95);border:1px solid rgba(16,185,129,0.35);\">\n                            <div style=\"font-size:0.78rem;font-weight:800;color:#065f46;margin-bottom:6px;\">✅ Client Deal Link Ready — Send via WhatsApp or Email</div>\n                            <div style=\"display:flex;gap:8px;align-items:center;flex-wrap:wrap;\">\n                                <input type=\"text\" id=\"dealGeneratedLinkInput\" readonly style=\"flex:1;min-width:220px;padding:8px 10px;border:1px solid #a7f3d0;border-radius:8px;background:#ffffff;font-size:0.8rem;font-weight:600;color:#0f172a;\">\n                                <button type=\"button\" onclick=\"copyCustomDealLink(document.getElementById('dealGeneratedLinkInput').value, this)\" class=\"smm-glass-btn compact\" style=\"font-weight:800;\">📋 Copy</button>\n                                <button type=\"button\" onclick=\"window.open(document.getElementById('dealGeneratedLinkInput').value, '_blank')\" class=\"smm-glass-btn compact\">↗ Preview</button>\n                            </div>\n                        </div>\n                        <div style=\"border-top:1px solid rgba(203,213,225,0.65);padding-top:12px;\">\n                            <div style=\"display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;\">\n                                <h4 style=\"margin:0;font-size:0.88rem;font-weight:800;color:#1e293b;\">📋 Recent Custom Deals &amp; Split Links</h4>\n                                <button type=\"button\" onclick=\"fetchAdminDeals()\" class=\"smm-glass-btn compact\">↻ Reload</button>\n                            </div>\n                            <div id=\"adminCustomDealsList\" style=\"display:flex;flex-direction:column;gap:8px;max-height:220px;overflow-y:auto;\"></div>\n                        </div>\n                    </div>\n                </div>\n            </div>",
        "services-section": "<div id=\"services-section\" class=\"section\" data-module-mounted=\"true\">\n                <h2 style=\"margin-bottom:20px;\">🏢 Manage Services</h2>\n\n                <div class=\"staff-card\" style=\"padding:24px;margin-bottom:24px;\">\n                    <h3 id=\"svc-form-title\" style=\"margin-bottom:16px;\">➕ Add New Service</h3>\n                    <input type=\"hidden\" id=\"svcEditId\">\n                    <div style=\"display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;\">\n                        <div><label class=\"form-group\"\n                                style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Title *</label>\n                            <input type=\"text\" id=\"svcTitle\" placeholder=\"e.g. Instagram Growth\"\n                                style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;\">\n                        </div>\n                        <div><label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Slug *\n                                (URL-safe)</label>\n                            <input type=\"text\" id=\"svcSlug\" placeholder=\"e.g. instagram-growth\"\n                                style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;\">\n                        </div>\n                    </div>\n\n                    <div style=\"display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;\">\n                        <div><label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Icon (emoji or\n                                class)</label>\n                            <input type=\"text\" id=\"svcIcon\" placeholder=\"🚀\"\n                                style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;\">\n                        </div>\n                        <div><label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Short Description\n                                (Cards)</label>\n                            <input type=\"text\" id=\"svcDesc\" placeholder=\"One-line description\"\n                                style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;\">\n                        </div>\n                    </div>\n\n                    <div style=\"margin-bottom:12px;\">\n                        <label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Full\n                            Description</label>\n                        <textarea id=\"svcFullDesc\" rows=\"4\" placeholder=\"Detailed description for the service page...\"\n                            style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;resize:vertical;\"></textarea>\n                    </div>\n\n                    <div style=\"margin-bottom:12px;\">\n                        <label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Tagline (Hero\n                            Section)</label>\n                        <input type=\"text\" id=\"svcTagline\" placeholder=\"e.g. Master Your Online Narrative\"\n                            style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;\">\n                    </div>\n\n                    <div style=\"margin-bottom:12px;\">\n                        <label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">About Text (Detail\n                            Page)</label>\n                        <textarea id=\"svcAboutText\" rows=\"3\" placeholder=\"Explain your approach...\"\n                            style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;resize:vertical;\"></textarea>\n                    </div>\n\n                    <!-- Rich Content Arrays -->\n                    <div\n                        style=\"background:#f9f9f9; padding:15px; border-radius:8px; margin-bottom:15px; border:1px solid #eee;\">\n                        <h4 style=\"margin-bottom:10px;font-size:14px;color:#333;\">✨ Benefits</h4>\n                        <div id=\"benefits-container\"\n                            style=\"display:flex; flex-direction:column; gap:10px; margin-bottom:10px;\"></div>\n                        <button onclick=\"addBenefitField()\"\n                            style=\"padding:6px 12px;font-size:12px;background:#ddd;border:none;border-radius:4px;cursor:pointer;\">+\n                            Add Benefit</button>\n                    </div>\n\n                    <div\n                        style=\"background:#f9f9f9; padding:15px; border-radius:8px; margin-bottom:15px; border:1px solid #eee;\">\n                        <h4 style=\"margin-bottom:10px;font-size:14px;color:#333;\">⚙️ Process Steps</h4>\n                        <div id=\"process-container\"\n                            style=\"display:flex; flex-direction:column; gap:10px; margin-bottom:10px;\"></div>\n                        <button onclick=\"addProcessField()\"\n                            style=\"padding:6px 12px;font-size:12px;background:#ddd;border:none;border-radius:4px;cursor:pointer;\">+\n                            Add Process Step</button>\n                    </div>\n\n                    <div\n                        style=\"background:#f9f9f9; padding:15px; border-radius:8px; margin-bottom:15px; border:1px solid #eee;\">\n                        <h4 style=\"margin-bottom:10px;font-size:14px;color:#333;\">❓ FAQs</h4>\n                        <div id=\"faq-container\"\n                            style=\"display:flex; flex-direction:column; gap:10px; margin-bottom:10px;\">\n                        </div>\n                        <button onclick=\"addFaqField()\"\n                            style=\"padding:6px 12px;font-size:12px;background:#ddd;border:none;border-radius:4px;cursor:pointer;\">+\n                            Add FAQ</button>\n                    </div>\n\n                    <div style=\"display:flex;gap:10px;\">\n                        <button onclick=\"saveService()\" class=\"btn-publish\">💾 Save Service</button>\n                        <button id=\"svc-cancel-btn\" onclick=\"resetServiceForm()\" class=\"btn-cancel\"\n                            style=\"display:none;\">Cancel</button>\n                    </div>\n                </div>\n\n                <div class=\"table-responsive\" style=\"overflow-x:auto;\">\n                    <table>\n                        <thead>\n                            <tr>\n                                <th>Icon</th>\n                                <th>Title</th>\n                                <th>Slug</th>\n                                <th>Description</th>\n                                <th>Actions</th>\n                            </tr>\n                        </thead>\n                        <tbody id=\"servicesTable\">\n                            <tr>\n                                <td colspan=\"5\" style=\"text-align:center;color:#888\">Loading...</td>\n                            </tr>\n                        </tbody>\n                    </table>\n                </div>\n            </div>",
        "packages-section": "<div id=\"packages-section\" class=\"section\" data-module-mounted=\"true\">\n                <h2 style=\"margin-bottom:20px;\">📦 Manage Packages</h2>\n\n                <div class=\"staff-card\" style=\"padding:24px;margin-bottom:24px;\">\n                    <h3 id=\"pkg-form-title\" style=\"margin-bottom:16px;\">➕ Add New Package</h3>\n                    <input type=\"hidden\" id=\"pkgEditId\">\n\n                    <div style=\"display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;\">\n                        <div><label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Title *</label>\n                            <input type=\"text\" id=\"pkgTitle\" placeholder=\"e.g. Growth Package\"\n                                style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;\">\n                        </div>\n                        <div><label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Service *\n                                (parent)</label>\n                            <select id=\"pkgServiceId\"\n                                style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;\">\n                                <option value=\"\">-- Select Service --</option>\n                            </select>\n                        </div>\n                        <div><label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Rating\n                                (1-5)</label>\n                            <input type=\"number\" id=\"pkgRating\" value=\"4.9\" min=\"1\" max=\"5\" step=\"0.1\"\n                                style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;\">\n                        </div>\n                        <div style=\"display:flex;align-items:center;gap:10px;padding-top:20px;\">\n                            <input type=\"checkbox\" id=\"pkgFeatured\" style=\"width:20px;height:20px;\">\n                            <label style=\"font-size:14px;font-weight:600;\">Mark as Featured ⭐</label>\n                        </div>\n                    </div>\n\n                    <!-- Pricing — 3 separate fields -->\n                    <div\n                        style=\"background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:16px;margin-bottom:12px;\">\n                        <h4 style=\"margin-bottom:12px;color:#15803d\">💰 Manual Geo-Pricing</h4>\n                        <div style=\"display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;\">\n                            <div>\n                                <label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">🇮🇳 India\n                                    Price\n                                    (₹) *</label>\n                                <input type=\"number\" id=\"pkgPriceIN\" placeholder=\"5999\"\n                                    style=\"width:100%;padding:10px;border:2px solid #6B46C1;border-radius:8px;font-weight:600;\">\n                            </div>\n                            <div>\n                                <label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">🇺🇸 USA Price\n                                    ($)\n                                    *</label>\n                                <input type=\"number\" id=\"pkgPriceUS\" placeholder=\"79\"\n                                    style=\"width:100%;padding:10px;border:2px solid #0284c7;border-radius:8px;font-weight:600;\">\n                            </div>\n                            <div>\n                                <label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">🌍 Global Price\n                                    ($)\n                                    *</label>\n                                <input type=\"number\" id=\"pkgPriceGlobal\" placeholder=\"69\"\n                                    style=\"width:100%;padding:10px;border:2px solid #0891b2;border-radius:8px;font-weight:600;\">\n                            </div>\n                        </div>\n                    </div>\n\n                    <div style=\"margin-bottom:12px;\">\n                        <label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Description</label>\n                        <textarea id=\"pkgDesc\" rows=\"3\" placeholder=\"Package description...\"\n                            style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;resize:vertical;\"></textarea>\n                    </div>\n                    <div style=\"margin-bottom:12px;\">\n                        <label style=\"display:block;margin-bottom:4px;font-size:12px;color:#555\">Features (one per\n                            line)</label>\n                        <textarea id=\"pkgFeatures\" rows=\"4\"\n                            placeholder=\"15 Posts per month&#10;5-6 Pro Reels&#10;Story Updates\"\n                            style=\"width:100%;padding:10px;border:1px solid #ddd;border-radius:8px;resize:vertical;\"></textarea>\n                    </div>\n\n                    <div\n                        style=\"background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:16px; margin-bottom:16px;\">\n                        <div\n                            style=\"display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;\">\n                            <h4 style=\"color:#1e293b; margin:0;\">📝 Package FAQs</h4>\n                            <button type=\"button\" onclick=\"addPkgFaq()\" class=\"btn-publish\"\n                                style=\"background:#0f172a; padding:6px 14px; font-size:12px;\">+ Add FAQ</button>\n                        </div>\n                        <div id=\"pkgFaqsContainer\"></div>\n                    </div>\n\n                    <div style=\"display:flex;gap:10px;\">\n                        <button onclick=\"savePackage()\" class=\"btn-publish\">💾 Save Package</button>\n                        <button id=\"pkg-cancel-btn\" onclick=\"resetPackageForm()\" class=\"btn-cancel\"\n                            style=\"display:none;\">Cancel</button>\n                    </div>\n                </div>\n\n                <div class=\"table-responsive\" style=\"overflow-x:auto;\">\n                    <table>\n                        <thead>\n                            <tr>\n                                <th>Title</th>\n                                <th>Service</th>\n                                <th>₹ IN</th>\n                                <th>$ US</th>\n                                <th>$ ROW</th>\n                                <th>Rating</th>\n                                <th>Actions</th>\n                            </tr>\n                        </thead>\n                        <tbody id=\"packagesTable\">\n                            <tr>\n                                <td colspan=\"7\" style=\"text-align:center;color:#888\">Loading...</td>\n                            </tr>\n                        </tbody>\n                    </table>\n                </div>\n            </div>",
        "smm-orders-section": "<div id=\"smm-orders-section\" class=\"section\" data-module-mounted=\"true\">\n                <div class=\"premium-section\">\n                    <div class=\"smm-glass-hero\">\n                        <div class=\"section-header\" style=\"position:relative;z-index:1;\">\n                            <div>\n                                <span class=\"smm-hero-eyebrow\"><i class=\"ri-sparkling-2-fill\"></i> VibeSMM Live Operations</span>\n                                <h2 class=\"section-title\">SMM Orders</h2>\n                                <p class=\"section-subtitle\">Monitor fulfillment, reseller API sync, client links, and refunds from a clear glass workspace.</p>\n                            </div>\n                            <div class=\"section-actions\">\n                                <div class=\"smm-search-glass\">\n                                    <i class=\"ri-search-line\"></i>\n                                    <input id=\"smmOrderSearch\" type=\"text\" placeholder=\"Search ID, customer, service, link...\" oninput=\"renderSmmOrdersFromCache()\">\n                                </div>\n                                <button onclick=\"fetchSmmOrders()\" class=\"section-refresh-btn\" style=\"background:rgba(255,255,255,0.85);backdrop-filter:blur(10px);\"><i class=\"ri-refresh-line\"></i> Refresh</button>\n                            </div>\n                        </div>\n                        <div id=\"smmKpiGrid\" class=\"smm-kpi-grid\" style=\"position:relative;z-index:1;\">\n                            <button type=\"button\" class=\"smm-kpi-card is-active\" data-smm-filter=\"all\" onclick=\"setSmmOrderFilter('all')\">\n                                <div class=\"smm-kpi-label\"><span>Total Orders</span><i class=\"ri-stack-line\" style=\"color:#4f46e5;\"></i></div>\n                                <div class=\"smm-kpi-value\" id=\"smmKpiTotalCount\">0</div>\n                                <div class=\"smm-kpi-sub\" id=\"smmKpiTotalVolume\">Paid Volume: ₹0.00</div>\n                            </button>\n                            <button type=\"button\" class=\"smm-kpi-card\" data-smm-filter=\"active\" onclick=\"setSmmOrderFilter('active')\">\n                                <div class=\"smm-kpi-label\"><span>Active Queue</span><i class=\"ri-loader-4-line\" style=\"color:#0284c7;\"></i></div>\n                                <div class=\"smm-kpi-value\" id=\"smmKpiActiveCount\">0</div>\n                                <div class=\"smm-kpi-sub\">Pending / In Progress / Review</div>\n                            </button>\n                            <button type=\"button\" class=\"smm-kpi-card\" data-smm-filter=\"completed\" onclick=\"setSmmOrderFilter('completed')\">\n                                <div class=\"smm-kpi-label\"><span>Completed</span><i class=\"ri-checkbox-circle-line\" style=\"color:#059669;\"></i></div>\n                                <div class=\"smm-kpi-value\" id=\"smmKpiCompletedCount\">0</div>\n                                <div class=\"smm-kpi-sub\">Fulfilled orders</div>\n                            </button>\n                            <button type=\"button\" class=\"smm-kpi-card\" data-smm-filter=\"attention\" onclick=\"setSmmOrderFilter('attention')\">\n                                <div class=\"smm-kpi-label\"><span>Needs Attention</span><i class=\"ri-error-warning-line\" style=\"color:#dc2626;\"></i></div>\n                                <div class=\"smm-kpi-value\" id=\"smmKpiAttentionCount\">0</div>\n                                <div class=\"smm-kpi-sub\">Verify / Partial / Cancelled / API issue</div>\n                            </button>\n                        </div>\n                    </div>\n\n                    <div class=\"smm-glass-table-shell\">\n                        <div class=\"smm-filter-bar\" id=\"smmFilterBar\">\n                            <div class=\"smm-filter-pills\">\n                                <button type=\"button\" class=\"smm-filter-pill active\" data-smm-filter=\"all\" onclick=\"setSmmOrderFilter('all')\">All <span class=\"pill-count\" id=\"smmPillAll\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-smm-filter=\"pending_verify\" onclick=\"setSmmOrderFilter('pending_verify')\">⏳ Verify Payment <span class=\"pill-count\" id=\"smmPillPendingVerify\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-smm-filter=\"active\" onclick=\"setSmmOrderFilter('active')\">Active <span class=\"pill-count\" id=\"smmPillActive\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-smm-filter=\"completed\" onclick=\"setSmmOrderFilter('completed')\">Completed <span class=\"pill-count\" id=\"smmPillCompleted\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-smm-filter=\"partial\" onclick=\"setSmmOrderFilter('partial')\">Partial <span class=\"pill-count\" id=\"smmPillPartial\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-smm-filter=\"cancelled\" onclick=\"setSmmOrderFilter('cancelled')\">Cancelled <span class=\"pill-count\" id=\"smmPillCancelled\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-smm-filter=\"refund_pending\" onclick=\"setSmmOrderFilter('refund_pending')\">Refund Pending <span class=\"pill-count\" id=\"smmPillRefundPending\">0</span></button>\n                                <button type=\"button\" class=\"smm-filter-pill\" data-smm-filter=\"api_issue\" onclick=\"setSmmOrderFilter('api_issue')\">API Issue / Unsent <span class=\"pill-count\" id=\"smmPillApiIssue\">0</span></button>\n                            </div>\n                            <div id=\"smmVisibleCountLabel\" style=\"font-size:0.78rem;font-weight:700;color:#64748b;\">Showing 0 orders</div>\n                        </div>\n                        <div class=\"table-responsive\" style=\"overflow-x:auto;width:100%;\">\n                            <table class=\"modern-list-table smm-glass-table\">\n                                <thead>\n                                    <tr>\n                                        <th>Order &amp; Amount</th>\n                                        <th>Customer</th>\n                                        <th>Service &amp; Target</th>\n                                        <th>Status &amp; Sync</th>\n                                        <th>Quick Actions</th>\n                                    </tr>\n                                </thead>\n                                <tbody id=\"smmOrdersTable\"></tbody>\n                            </table>\n                        </div>\n                    </div>\n                </div>\n\n                <div id=\"smmOrderDetailModal\" class=\"smm-glass-modal-backdrop\" onclick=\"if(event.target===this) closeSmmOrderDetailModal()\">\n                    <div class=\"smm-glass-modal-card\">\n                        <div style=\"display:flex;justify-content:space-between;align-items:flex-start;gap:12px;\">\n                            <div>\n                                <div style=\"display:flex;align-items:center;gap:8px;flex-wrap:wrap;\">\n                                    <span id=\"smmDetailOrderIdBadge\" class=\"smm-order-id-pill\">#ORD</span>\n                                    <span id=\"smmDetailBadgesWrap\" style=\"display:inline-flex;gap:6px;flex-wrap:wrap;\"></span>\n                                </div>\n                                <p id=\"smmDetailSubMeta\" style=\"margin:6px 0 0;font-size:0.82rem;color:#64748b;font-weight:600;\"></p>\n                            </div>\n                            <button type=\"button\" onclick=\"closeSmmOrderDetailModal()\" style=\"border:1px solid rgba(203,213,225,0.8);background:rgba(255,255,255,0.85);width:34px;height:34px;border-radius:50%;font-size:1.15rem;cursor:pointer;color:#475569;\">×</button>\n                        </div>\n                        <div id=\"smmDetailProgressWrap\" style=\"margin-top:14px;display:none;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,0.78);border:1px solid rgba(226,232,240,0.9);\"></div>\n                        <div id=\"smmDetailPanels\" class=\"smm-detail-grid\"></div>\n                        <div id=\"smmDetailAlertBox\" style=\"margin-top:14px;display:none;\"></div>\n                        <div id=\"smmDetailFooterActions\" style=\"display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:18px;padding-top:14px;border-top:1px solid rgba(203,213,225,0.6);\"></div>\n                    </div>\n                </div>\n\n                <div id=\"smmRefundModal\" class=\"smm-glass-modal-backdrop\" onclick=\"if(event.target===this) closeSmmRefundModal()\">\n                    <div class=\"smm-glass-modal-card\" style=\"max-width:520px;\">\n                        <div style=\"display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;\">\n                            <div>\n                                <h3 style=\"margin:0;font-size:1.12rem;color:#0f172a;font-weight:800;\">💸 Initiate Order Refund</h3>\n                                <p id=\"smmRefundOrderMeta\" style=\"margin:4px 0 0;font-size:0.82rem;color:#64748b;\"></p>\n                            </div>\n                            <button type=\"button\" onclick=\"closeSmmRefundModal()\" style=\"border:1px solid rgba(203,213,225,0.8);background:rgba(255,255,255,0.85);width:32px;height:32px;border-radius:50%;font-size:1.1rem;cursor:pointer;color:#475569;\">×</button>\n                        </div>\n                        <input type=\"hidden\" id=\"smmRefundOrderId\">\n                        <div id=\"smmRefundBreakdownBox\" style=\"background:rgba(255,251,235,0.92);border:1px solid #fde68a;color:#92400e;border-radius:12px;padding:10px 12px;font-size:0.8rem;font-weight:600;margin-bottom:14px;display:none;\"></div>\n                        <div style=\"display:flex;flex-direction:column;gap:12px;\">\n                            <div>\n                                <label for=\"smmRefundAmountInput\" style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Refund Amount (₹ INR) — Auto-Calculated</label>\n                                <input type=\"number\" id=\"smmRefundAmountInput\" step=\"0.01\" min=\"0.01\" style=\"width:100%;padding:10px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;background:rgba(255,255,255,0.9);font-size:0.95rem;font-weight:700;\">\n                            </div>\n                            <div>\n                                <label style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:6px;\">Where to Refund?</label>\n                                <div style=\"display:grid;grid-template-columns:1fr 1fr;gap:10px;\">\n                                    <label style=\"display:flex;align-items:flex-start;gap:8px;padding:10px;border:1.5px solid rgba(203,213,225,0.9);border-radius:12px;cursor:pointer;background:rgba(255,255,255,0.78);\">\n                                        <input type=\"radio\" name=\"smmRefundDest\" value=\"wallet\" checked onchange=\"toggleSmmRefundDestFields()\" style=\"margin-top:3px;accent-color:#4f46e5;\">\n                                        <span style=\"font-size:0.8rem;line-height:1.35;\"><strong>💳 User Wallet</strong><br><span style=\"color:#64748b;font-size:0.72rem;\">Instant VibeSphere wallet credit</span></span>\n                                    </label>\n                                    <label style=\"display:flex;align-items:flex-start;gap:8px;padding:10px;border:1.5px solid rgba(203,213,225,0.9);border-radius:12px;cursor:pointer;background:rgba(255,255,255,0.78);\">\n                                        <input type=\"radio\" name=\"smmRefundDest\" value=\"original_source\" onchange=\"toggleSmmRefundDestFields()\" style=\"margin-top:3px;accent-color:#4f46e5;\">\n                                        <span style=\"font-size:0.8rem;line-height:1.35;\"><strong>🏦 Original Source</strong><br><span id=\"smmRefundOrigHint\" style=\"color:#64748b;font-size:0.72rem;\">Razorpay API / UPI Ref</span></span>\n                                    </label>\n                                </div>\n                            </div>\n                            <div id=\"smmRefundRefWrap\" style=\"display:none;\">\n                                <label for=\"smmRefundRefInput\" style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Gateway / UPI Reference ID (Optional for non-Razorpay)</label>\n                                <input type=\"text\" id=\"smmRefundRefInput\" placeholder=\"e.g. UPI Ref / UTR / Gateway Refund ID\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;background:rgba(255,255,255,0.9);font-size:0.86rem;\">\n                            </div>\n                            <div>\n                                <label for=\"smmRefundReasonInput\" style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Message / Reason for User</label>\n                                <textarea id=\"smmRefundReasonInput\" rows=\"2\" placeholder=\"Reason shown to user (no supplier details)...\" style=\"width:100%;padding:9px 12px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;background:rgba(255,255,255,0.9);font-size:0.84rem;\"></textarea>\n                            </div>\n                        </div>\n                        <div style=\"display:flex;justify-content:flex-end;gap:10px;margin-top:16px;\">\n                            <button type=\"button\" onclick=\"closeSmmRefundModal()\" class=\"smm-glass-btn\" style=\"padding:9px 16px;\">Cancel</button>\n                            <button type=\"button\" id=\"smmRefundSubmitBtn\" onclick=\"submitSmmOrderRefund()\" class=\"smm-glass-btn primary\" style=\"padding:9px 18px;\">Confirm Refund</button>\n                        </div>\n                    </div>\n                </div>\n\n                <div id=\"smmPaymentModal\" class=\"smm-glass-modal-backdrop\" onclick=\"if(event.target===this) closeOrderPaymentModal()\">\n                    <div class=\"smm-glass-modal-card\" style=\"max-width:480px;\">\n                        <div style=\"display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;\">\n                            <div>\n                                <h3 style=\"margin:0;font-size:1.12rem;color:#0f172a;font-weight:800;\">💳 Update Order Payment</h3>\n                                <p id=\"smmPayOrderMeta\" style=\"margin:4px 0 0;font-size:0.82rem;color:#64748b;\"></p>\n                            </div>\n                            <button type=\"button\" onclick=\"closeOrderPaymentModal()\" style=\"border:1px solid rgba(203,213,225,0.8);background:rgba(255,255,255,0.85);width:32px;height:32px;border-radius:50%;font-size:1.1rem;cursor:pointer;color:#475569;min-height:32px;\">×</button>\n                        </div>\n                        <input type=\"hidden\" id=\"smmPayOrderId\">\n                        <div style=\"display:flex;flex-direction:column;gap:12px;\">\n                            <div>\n                                <label for=\"smmPayStatusSelect\" style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Payment Status *</label>\n                                <select id=\"smmPayStatusSelect\" class=\"smm-status-select\" style=\"width:100%;height:40px;min-height:40px;font-size:0.88rem;\">\n                                    <option value=\"Paid\">Paid</option>\n                                    <option value=\"Paid via Wallet\">Paid via Wallet</option>\n                                    <option value=\"Pending\">Pending</option>\n                                    <option value=\"Failed\">Failed</option>\n                                    <option value=\"Rejected\">Rejected</option>\n                                    <option value=\"Refunded\">Refunded</option>\n                                </select>\n                            </div>\n                            <div>\n                                <label for=\"smmPayMethodInput\" style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Payment Method</label>\n                                <input type=\"text\" id=\"smmPayMethodInput\" list=\"smmPayMethodSuggestions\" placeholder=\"e.g. Manual UPI, Razorpay, Wallet\" style=\"width:100%;padding:9px 12px;min-height:38px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;background:rgba(255,255,255,0.9);font-size:0.86rem;font-weight:600;\">\n                                <datalist id=\"smmPayMethodSuggestions\">\n                                    <option value=\"Manual UPI\">\n                                    <option value=\"Razorpay\">\n                                    <option value=\"Wallet\">\n                                    <option value=\"Bank Transfer\">\n                                </datalist>\n                            </div>\n                            <div>\n                                <label for=\"smmPayIdInput\" style=\"display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;\">Payment ID / UTR / Ref (Optional)</label>\n                                <input type=\"text\" id=\"smmPayIdInput\" placeholder=\"e.g. UTR4298... or pay_...\" style=\"width:100%;padding:9px 12px;min-height:38px;border:1px solid rgba(203,213,225,0.9);border-radius:10px;background:rgba(255,255,255,0.9);font-size:0.86rem;\">\n                            </div>\n                            <label id=\"smmPayAutoFwdWrap\" style=\"display:none;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:rgba(238,242,255,0.75);border:1px solid rgba(199,210,254,0.85);cursor:pointer;font-size:0.8rem;font-weight:700;color:#312e81;\">\n                                <input type=\"checkbox\" id=\"smmPayAutoFwdCheck\" style=\"width:16px;height:16px;min-height:16px;accent-color:#4f46e5;\">\n                                <span>🔌 Also forward this SMM order to connected Reseller API if Paid</span>\n                            </label>\n                        </div>\n                        <div style=\"display:flex;justify-content:flex-end;gap:10px;margin-top:16px;\">\n                            <button type=\"button\" onclick=\"closeOrderPaymentModal()\" class=\"smm-glass-btn\">Cancel</button>\n                            <button type=\"button\" id=\"smmPaySubmitBtn\" onclick=\"submitOrderPaymentUpdate()\" class=\"smm-glass-btn primary\">Save Payment</button>\n                        </div>\n                    </div>\n                </div>\n            </div>"
    };

    function mountSections(sectionIds) {
        sectionIds.forEach((sectionId) => {
            const target = document.getElementById(sectionId);
            const markup = SECTION_HTML[sectionId];
            if (!target || !markup || target.dataset.moduleMounted === 'true') return;
            target.outerHTML = markup;
        });
        ['agencyOrderDetailModal', 'smmOrderDetailModal', 'smmRefundModal', 'smmPaymentModal'].forEach((modalId) => {
            const modalEl = document.getElementById(modalId);
            if (modalEl && modalEl.parentElement !== document.body) {
                document.body.appendChild(modalEl);
            }
        });
    }

    function makeOrderSelectId(orderId) {
        return `orderAssign_${String(orderId || '').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    }

    function buildOrderStaffOptions(selectedEmail = '') {
        const normalizedSelected = String(selectedEmail || '').trim().toLowerCase();
        if (!orderStaffOptionsCache.length) {
            return '<option value="">No staff available</option>';
        }

        return orderStaffOptionsCache.map((staff) => {
            const email = String(staff.email || '').trim().toLowerCase();
            const selected = email && email === normalizedSelected ? 'selected' : '';
            return `<option value="${escapeHtml(email)}" ${selected}>${escapeHtml(staff.name || 'Staff Member')}</option>`;
        }).join('');
    }

    function resolveOrderStaffName(staffEmail = '') {
        const normalizedEmail = String(staffEmail || '').trim().toLowerCase();
        const staff = orderStaffOptionsCache.find((item) => String(item.email || '').trim().toLowerCase() === normalizedEmail);
        return staff?.name || 'Staff Member';
    }

    function getOrderAssignmentMarkup(order) {
        const selectId = makeOrderSelectId(order.orderId);
        const buttonLabel = order.assignedStaff ? 'Reassign' : 'Assign Staff';

        return `
            <div class="smm-staff-box">
                ${order.assignedStaff
                    ? `<div style="font-size:0.75rem;color:#0f766e;font-weight:700;">👤 Assigned: ${escapeHtml(resolveOrderStaffName(order.assignedStaff))}</div>`
                    : '<div style="font-size:0.75rem;color:#94a3b8;font-weight:600;">👤 Not assigned yet</div>'}
                <div style="display:flex;gap:6px;align-items:center;">
                    <select id="${selectId}" class="smm-status-select" style="flex:1;min-width:130px;height:30px;min-height:30px;" ${orderStaffOptionsCache.length ? '' : 'disabled'}>
                        <option value="">Select staff member</option>
                        ${buildOrderStaffOptions(order.assignedStaff || '')}
                    </select>
                    <button type="button" onclick="assignStaffFromDropdown('${escHtml(order.orderId)}', '${selectId}')" class="smm-glass-btn compact" ${orderStaffOptionsCache.length ? '' : 'disabled'}>${buttonLabel}</button>
                </div>
            </div>
        `;
    }

    function getOrderDescriptionMarkup(order) {
        let pkgMarkup = '';
        if (order.orderItems && order.orderItems.length > 0) {
            const items = order.orderItems.map(item => {
                return item.title || item.packageId?.title || item.serviceName || 'Package';
            });
            pkgMarkup = `<ol style="margin: 0; padding-left: 15px; font-size: 0.9rem; line-height: 1.4;">
                ${items.map(title => `<li style="font-weight: 700; color: #0f172a;">${escapeHtml(title)}</li>`).join('')}
            </ol>`;
        } else {
            pkgMarkup = `<div style="font-weight:700;color:#0f172a;">${escapeHtml(order.package || 'Custom Package')}</div>`;
        }

        const country = order.selectedCountry || order.country || '';
        const quality = order.selectedVariantName || order.selectedQuality || order.quality || '';
        const variantId = order.selectedVariantId || order.variantId || '';
        const speed = order.selectedSpeed || order.speed || '';
        const refill = order.selectedRefill || order.refill || '';

        if (country?.length || quality?.length || variantId || speed?.length || refill?.length) {
            let details = [];
            if (country?.length) details.push(`📍 Country: ${escapeHtml(country)}`);
            if (quality?.length) details.push(`💎 Variant: ${escapeHtml(quality)}${variantId ? ` (#${escapeHtml(variantId)})` : ''}`);
            if (speed?.length) details.push(`⚡ Speed: ${escapeHtml(speed)}`);
            if (refill?.length) details.push(`🔄 Refill: ${escapeHtml(refill)}`);
            
            pkgMarkup += `<div class="text-xs text-gray-500 mt-1" style="font-size:0.75rem;color:#64748b;margin-top:4px;">${details.join(' | ')}</div>`;
        }

        if (order?.isDripFeed) {
            const hrs = order.interval ? (order.interval / 60) : 0;
            pkgMarkup += `<div class="drip-feed-badge" style="font-size:0.75rem;color:#0369a1;background-color:#e0f2fe;border:1px solid #bae6fd;border-radius:6px;padding:4px 8px;margin-top:6px;display:inline-block;font-weight:600;">
                💧 Drip Feed: ${order.runs || 0} Runs (Every ${hrs} hrs) | ${order.quantityPerRun || 0} qty/run
            </div>`;
        }

        return pkgMarkup;
    }

    let latestAgencyOrdersList = [];
    let currentAgencyOrderFilter = 'all';
    const ORDERS_PAGE_SIZE = 40;
    let agencyRenderLimit = ORDERS_PAGE_SIZE;
    let smmRenderLimit = ORDERS_PAGE_SIZE;

    function classifyAgencyOrderFlags(order) {
        const workStatus = String(order?.workStatus || order?.status || 'Work Pending');
        const workLower = workStatus.toLowerCase();
        const paymentStatus = String(order?.paymentStatus || (String(order?.status || '').toLowerCase() === 'pending' ? 'Pending' : 'Paid'));
        const payTrimmed = paymentStatus.trim();
        const isPaid = /^(?:paid(?:\b.*)?|completed)$/i.test(payTrimmed);
        const isInitialPendingVerify = /^pending\s*verification$/i.test(payTrimmed);
        const isBalanceVerification = /^balance\s*verification$/i.test(payTrimmed);
        const isPendingVerification = isInitialPendingVerify || isBalanceVerification;
        const isCompleted = workLower === 'completed' || workLower === 'done';
        const isPartial = workLower === 'partial';
        const isCancelled = workLower === 'cancelled' || workLower === 'canceled' || workLower === 'refunded';
        const totalProjectAmt = Number(order?.totalProjectAmount || 0);
        const paidAmt = Number(order?.paidAmount !== undefined && order?.paidAmount !== null
            ? order.paidAmount
            : (isPaid ? (totalProjectAmt || parseNumericOrderAmount(resolveAdminOrderRawAmount(order)) || 0) : 0));
        const remainingAmt = Number(order?.remainingAmount !== undefined && order?.remainingAmount !== null
            ? order.remainingAmount
            : (totalProjectAmt > 0 ? Math.max(0, totalProjectAmt - paidAmt) : 0));
        const isPartiallyPaid = /^partially\s*paid$/i.test(payTrimmed) || (totalProjectAmt > 0 && remainingAmt > 0 && !isCancelled && !isInitialPendingVerify);
        const isActive = !isCompleted && !isPartial && !isCancelled;
        const isUnassigned = !order?.assignedStaff && !isCancelled && !isCompleted;
        const isRefundPending = (isPaid || (isPartiallyPaid && paidAmt > 0)) && order?.refundStatus !== 'Refunded' && (isPartial || isCancelled || Number(order?.partialRefundAmount || 0) > 0);
        return {
            workStatus,
            workLower,
            paymentStatus,
            isPaid,
            isInitialPendingVerify,
            isBalanceVerification,
            isPartiallyPaid,
            totalProjectAmt,
            paidAmt,
            remainingAmt,
            isPendingVerification,
            isCompleted,
            isPartial,
            isCancelled,
            isActive,
            isUnassigned,
            isRefundPending,
            needsAttention: isPendingVerification || isUnassigned || isCancelled || isPartial || isRefundPending
        };
    }

    function buildManualVerifyCardMarkup(order, flags) {
        if (!flags?.isPendingVerification) return '';
        const jsOrderId = escHtml(order?.orderId || '');
        const isBalVerify = Boolean(flags?.isBalanceVerification);
        const proofUrl = String((isBalVerify ? order?.pendingBalancePayment?.screenshotUrl : '') || order?.manualPaymentProof || '').trim();
        const utr = String((isBalVerify ? order?.pendingBalancePayment?.utr : '') || order?.paymentId || '').trim();
        const balAmt = isBalVerify ? Number(order?.pendingBalancePayment?.amount || 0) : 0;
        const headingText = isBalVerify
            ? `⏳ Balance Verify${balAmt > 0 ? ` (₹${balAmt.toLocaleString('en-IN')})` : ''}`
            : '⏳ Manual Payment Verify';
        return `
            <div style="width:100%;padding:8px 10px;border-radius:12px;background:rgba(255,251,235,0.92);border:1px solid rgba(251,191,36,0.55);display:flex;flex-direction:column;gap:6px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;font-size:0.74rem;font-weight:800;color:#92400e;">
                    <span>${escapeHtml(headingText)}</span>
                    ${proofUrl
                        ? `<a href="${escapeHtml(proofUrl)}" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none;font-weight:800;">View Proof ↗</a>`
                        : '<span style="color:#b45309;font-weight:600;">No screenshot</span>'}
                </div>
                ${utr ? `<div style="font-size:0.72rem;color:#78350f;font-weight:700;word-break:break-all;">UTR: <code>${escapeHtml(utr)}</code></div>` : ''}
                <div class="smm-actions-row" style="margin-top:2px;">
                    <button type="button" onclick="verifyOrderManualPayment('${jsOrderId}', 'approve', this)" class="smm-glass-btn compact" style="flex:1;background:rgba(220,252,231,0.95);border-color:rgba(134,239,172,0.9);color:#15803d;font-weight:800;">✅ Approve</button>
                    <button type="button" onclick="verifyOrderManualPayment('${jsOrderId}', 'reject', this)" class="smm-glass-btn compact danger" style="flex:1;font-weight:800;">❌ Reject</button>
                </div>
            </div>
        `;
    }

    window.verifyOrderManualPayment = async function (orderId, decision, btnEl) {
        const isApprove = decision === 'approve';
        let rejectReason = '';
        if (isApprove) {
            if (typeof window.showConfirm === 'function') {
                const confirmed = await window.showConfirm(
                    `Approve manual UPI payment for Order ${orderId}? Payment status will be marked Paid.`,
                    { title: 'Verify Manual Payment', confirmText: 'Approve Payment', type: 'warning' }
                );
                if (!confirmed) return;
            } else if (!window.confirm(`Approve manual payment for ${orderId}?`)) {
                return;
            }
        } else {
            const promptRes = window.prompt(
                `Enter reason for rejecting manual payment for Order ${orderId}:`,
                'UTR / Payment screenshot could not be verified'
            );
            if (promptRes === null) return;
            rejectReason = String(promptRes || '').trim() || 'Screenshot / UTR verification failed';
        }

        const prevHtml = btnEl ? btnEl.innerHTML : '';
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.innerHTML = isApprove ? '⏳ Approving...' : '⏳ Rejecting...';
        }

        try {
            const endpoint = isApprove
                ? `/api/admin/manual-payments/${encodeURIComponent(orderId)}/approve`
                : `/api/admin/manual-payments/${encodeURIComponent(orderId)}/reject`;
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: isApprove ? undefined : JSON.stringify({ reason: rejectReason })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                if (typeof window.showToast === 'function') window.showToast('error', data.error || 'Failed to verify manual payment');
                if (btnEl) {
                    btnEl.disabled = false;
                    btnEl.innerHTML = prevHtml;
                }
                return;
            }

            if (typeof window.showToast === 'function') {
                window.showToast('success', data.message || (isApprove ? 'Payment approved!' : 'Payment rejected!'));
            }
            window.closeAgencyOrderDetailModal?.();
            window.closeSmmOrderDetailModal?.();

            await Promise.all([
                typeof fetchOrders === 'function' ? fetchOrders() : Promise.resolve(),
                typeof fetchSmmOrders === 'function' ? fetchSmmOrders() : Promise.resolve(),
                typeof window.fetchPendingManualPayments === 'function' ? window.fetchPendingManualPayments() : Promise.resolve(),
                typeof window.fetchFinanceData === 'function' ? window.fetchFinanceData() : Promise.resolve()
            ]);
        } catch (err) {
            console.error('Manual order verify error:', err);
            if (typeof window.showToast === 'function') window.showToast('error', 'Server error while verifying payment');
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.innerHTML = prevHtml;
            }
        }
    };

    function parseNumericOrderAmount(val) {
        if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
        if (typeof val === 'string') {
            const parsed = parseFloat(val.replace(/[^\d.]/g, ''));
            return Number.isFinite(parsed) ? parsed : 0;
        }
        return 0;
    }

    function resolveAdminOrderRawAmount(order) {
        if (!order) return 0;
        const candidates = [order.finalAmount, order.orderAmount, order.price, order.amount, order.value, order.orderDetails?.price];
        for (const c of candidates) {
            if (parseNumericOrderAmount(c) > 0) return c;
        }
        return order.price ?? order.finalAmount ?? order.orderAmount ?? 0;
    }

    function updateAgencyDashboardMetrics(allOrders = []) {
        let activeCount = 0;
        let completedCount = 0;
        let unassignedCount = 0;
        let cancelledCount = 0;
        let refundPendingCount = 0;
        let pendingVerifyCount = 0;
        let partiallyPaidCount = 0;
        let attentionCount = 0;
        let paidRevenue = 0;

        allOrders.forEach((order) => {
            const flags = classifyAgencyOrderFlags(order);
            const amt = parseNumericOrderAmount(resolveAdminOrderRawAmount(order));
            if (flags.isPartiallyPaid || flags.isBalanceVerification) {
                if (Number.isFinite(flags.paidAmt)) paidRevenue += flags.paidAmt;
            } else if (flags.isPaid && Number.isFinite(amt)) {
                paidRevenue += amt;
            }
            if (flags.isPendingVerification) pendingVerifyCount++;
            if (flags.isPartiallyPaid) partiallyPaidCount++;
            if (flags.isActive) activeCount++;
            if (flags.isCompleted) completedCount++;
            if (flags.isUnassigned) unassignedCount++;
            if (flags.isCancelled) cancelledCount++;
            if (flags.isRefundPending) refundPendingCount++;
            if (flags.needsAttention) attentionCount++;
        });

        const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
        setText('agencyKpiTotalCount', allOrders.length);
        setText('agencyKpiPaidRevenue', `Paid Revenue: ₹${paidRevenue.toFixed(2)}`);
        setText('agencyKpiActiveCount', activeCount);
        setText('agencyKpiCompletedCount', completedCount);
        setText('agencyKpiAttentionCount', attentionCount);

        setText('agencyPillAll', allOrders.length);
        setText('agencyPillPendingVerify', pendingVerifyCount);
        setText('agencyPillPartiallyPaid', partiallyPaidCount);
        setText('agencyPillActive', activeCount);
        setText('agencyPillCompleted', completedCount);
        setText('agencyPillUnassigned', unassignedCount);
        setText('agencyPillCancelled', cancelledCount);
        setText('agencyPillRefundPending', refundPendingCount);
    }

    function setAgencyOrderFilter(filterKey = 'all') {
        currentAgencyOrderFilter = filterKey || 'all';
        agencyRenderLimit = ORDERS_PAGE_SIZE;
        document.querySelectorAll('#orders [data-agency-filter]').forEach((el) => {
            const match = el.getAttribute('data-agency-filter') === currentAgencyOrderFilter;
            if (el.classList.contains('smm-kpi-card')) el.classList.toggle('is-active', match);
            else el.classList.toggle('active', match);
        });
        renderAgencyOrdersFromCache();
    }

    function renderAgencyOrdersFromCache() {
        const tbody = document.getElementById('ordersTable');
        if (!tbody) return;

        const searchTerm = String(document.getElementById('orderSearch')?.value || '').trim().toLowerCase();
        document.querySelectorAll('#orders [data-agency-filter]').forEach((el) => {
            const match = el.getAttribute('data-agency-filter') === currentAgencyOrderFilter;
            if (el.classList.contains('smm-kpi-card')) el.classList.toggle('is-active', match);
            else el.classList.toggle('active', match);
        });
        updateAgencyDashboardMetrics(latestAgencyOrdersList);

        const filtered = latestAgencyOrdersList.filter((order) => {
            const flags = classifyAgencyOrderFlags(order);
            if (currentAgencyOrderFilter === 'pending_verify' && !flags.isPendingVerification) return false;
            if (currentAgencyOrderFilter === 'partially_paid' && !flags.isPartiallyPaid) return false;
            if (currentAgencyOrderFilter === 'active' && !flags.isActive) return false;
            if (currentAgencyOrderFilter === 'completed' && !flags.isCompleted) return false;
            if (currentAgencyOrderFilter === 'unassigned' && !flags.isUnassigned) return false;
            if (currentAgencyOrderFilter === 'cancelled' && !flags.isCancelled) return false;
            if (currentAgencyOrderFilter === 'refund_pending' && !flags.isRefundPending) return false;
            if (currentAgencyOrderFilter === 'attention' && !flags.needsAttention) return false;

            if (!searchTerm) return true;
            const hay = [
                order.orderId,
                order.customerName,
                order.email,
                order.phone,
                order.package,
                order.paymentId,
                order.assignedStaff,
                order.instaLink,
                order.targetLink
            ].filter(Boolean).join(' ').toLowerCase();
            return hay.includes(searchTerm);
        });

        const countLabel = document.getElementById('agencyVisibleCountLabel');

        if (!filtered.length) {
            if (countLabel) countLabel.textContent = `Showing 0 of ${latestAgencyOrdersList.length} orders`;
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:34px;font-weight:600;">${searchTerm ? 'No orders matching "' + escapeHtml(searchTerm) + '"' : 'No orders found in this filter.'}</td></tr>`;
            return;
        }

        const visibleRows = filtered.slice(0, agencyRenderLimit);
        const remainingRows = Math.max(0, filtered.length - visibleRows.length);
        if (countLabel) {
            countLabel.textContent = remainingRows > 0
                ? `Showing ${visibleRows.length} of ${filtered.length} orders`
                : `Showing ${filtered.length} of ${latestAgencyOrdersList.length} orders`;
        }

        const loadMoreAgencyRow = remainingRows > 0
            ? `<tr><td colspan="5" style="text-align:center;padding:16px;background:rgba(248,250,252,0.75);">
                    <div style="display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;">
                        <span style="font-size:0.78rem;color:#64748b;font-weight:700;">${remainingRows} more order(s)</span>
                        <button type="button" onclick="window.showMoreAgencyOrders(${ORDERS_PAGE_SIZE})" class="smm-glass-btn primary" style="padding:7px 14px;">Load ${Math.min(ORDERS_PAGE_SIZE, remainingRows)} More</button>
                        <button type="button" onclick="window.showMoreAgencyOrders(${filtered.length})" class="smm-glass-btn" style="padding:7px 14px;">Show All (${filtered.length})</button>
                    </div>
               </td></tr>`
            : '';

        tbody.innerHTML = visibleRows.map((order) => {
            const safeOrderId = escapeHtml(order.orderId || 'Order');
            const jsOrderId = escHtml(order.orderId || '');
            const flags = classifyAgencyOrderFlags(order);
            const workStatus = flags.workStatus;
            const paymentStatus = flags.paymentStatus;
            const workStatusLabel = workStatus === 'Review' ? 'Client Review' : workStatus;
            const isInProgress = ['Processing', 'In Progress'].includes(workStatus);
            const rawAmount = resolveAdminOrderRawAmount(order);
            const assignmentMarkup = getOrderAssignmentMarkup(order);
            const orderTs = getOrderTimestamp(order);
            const initials = getSmmCustomerInitials(order.customerName);
            const projectUrl = String(order.instaLink || order.targetLink || '').trim();
            const payBadgeText = (order.paymentMethod || order.mode) ? `${paymentStatus} • ${order.paymentMethod || order.mode}` : paymentStatus;

            return `
                <tr id="order-row-${safeOrderId}">
                    <td style="min-width:175px;">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <button type="button" class="smm-order-id-pill" onclick="openAgencyOrderDetailModal('${jsOrderId}')" title="View full project details">
                                ${safeOrderId}
                            </button>
                            <button type="button" class="smm-micro-copy-btn" onclick="copySmmFieldText('${jsOrderId}', this)" title="Copy Order ID"><i class="ri-file-copy-line"></i></button>
                        </div>
                        <div style="margin-top:8px;font-size:0.75rem;color:#334155;font-weight:700;">Ref: ${escapeHtml(order.paymentId || 'N/A')}</div>
                        <div style="margin-top:5px;font-size:0.73rem;color:#64748b;font-weight:600;white-space:nowrap;">${formatAdminDateTime(orderTs)}</div>
                    </td>
                    <td style="min-width:195px;">
                        <div class="smm-customer-chip">
                            <div class="smm-customer-avatar" style="background:linear-gradient(135deg,#4f46e5,#10b981);">${escapeHtml(initials)}</div>
                            <div style="min-width:0;">
                                <div style="font-weight:800;color:#0f172a;font-size:0.86rem;">${escapeHtml(order.customerName || 'Unknown Customer')}</div>
                                <div style="margin-top:2px;font-size:0.76rem;color:#64748b;word-break:break-all;">${escapeHtml(order.email || '—')}</div>
                                ${order.phone ? `<div style="margin-top:2px;font-size:0.73rem;color:#475569;font-weight:600;">📱 ${escapeHtml(order.phone)}</div>` : ''}
                            </div>
                        </div>
                        <div style="margin-top:8px;">
                            ${projectUrl
                                ? `<a href="${escapeHtml(projectUrl)}" target="_blank" rel="noopener" class="smm-link-pill" title="${escapeHtml(projectUrl)}"><i class="ri-links-line"></i><span>${escapeHtml(projectUrl)}</span><i class="ri-external-link-line"></i></a>`
                                : '<span style="font-size:0.74rem;color:#94a3b8;">No target link</span>'}
                        </div>
                    </td>
                    <td style="min-width:230px;max-width:310px;">
                        ${getOrderDescriptionMarkup(order)}
                    </td>
                    <td style="min-width:235px;">
                        <span class="smm-price-pill" style="font-size:0.84rem;">${escapeHtml(formatCurrency(flags.totalProjectAmt > 0 ? flags.totalProjectAmt : rawAmount))}</span>
                        ${flags.totalProjectAmt > 0 && !flags.isCancelled
                            ? `<div style="margin-top:5px;font-size:0.74rem;font-weight:800;color:${flags.remainingAmt > 0 ? '#b45309' : '#047857'};">${flags.remainingAmt > 0 ? `Paid ₹${flags.paidAmt.toLocaleString('en-IN')} • Due ₹${flags.remainingAmt.toLocaleString('en-IN')}` : '✅ Split Paid in Full'}</div>`
                            : ''}
                        ${assignmentMarkup}
                    </td>
                    <td style="min-width:240px;">
                        <div class="smm-actions-dock">
                            <div style="display:flex;flex-wrap:wrap;gap:6px;">
                                ${renderModernStatusBadge(paymentStatus, `Pay: ${payBadgeText}`)}
                                ${renderModernStatusBadge(workStatus, workStatusLabel)}
                            </div>
                            ${order.refundStatus === 'Refunded'
                                ? `<div class="smm-telemetry-tag" style="color:#047857;background:rgba(209,250,229,0.92);border:1px solid rgba(167,243,208,0.95);">✅ Refunded ₹${Number(order.partialRefundAmount || order.orderAmount || 0).toFixed(2)} → ${order.refundMethod === 'original_source' ? 'Original Source' : 'User Wallet'}</div>`
                                : ''}
                            ${buildManualVerifyCardMarkup(order, flags)}
                            <div class="smm-actions-row">
                                <button type="button" onclick="openAgencyOrderDetailModal('${jsOrderId}')" class="smm-glass-btn primary" style="flex:1;" title="Inspect project details"><i class="ri-eye-line"></i> Details</button>
                                <select onchange="updateStatus('${jsOrderId}', this.value)" class="smm-status-select" style="flex:1.15;" title="Update work status">
                                    <option value="Work Pending" ${workStatus === 'Work Pending' ? 'selected' : ''}>Work Pending</option>
                                    <option value="In Progress" ${isInProgress ? 'selected' : ''}>In Progress</option>
                                    <option value="Completed" ${workStatus === 'Completed' ? 'selected' : ''}>Completed</option>
                                    <option value="Review" ${workStatus === 'Review' ? 'selected' : ''}>Client Review</option>
                                    <option value="Partial" ${workStatus === 'Partial' ? 'selected' : ''}>Partial</option>
                                    <option value="Cancelled" ${workStatus === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                                </select>
                            </div>
                            <div class="smm-actions-row">
                                <button type="button" onclick="openOrderPaymentModal('${jsOrderId}')" class="smm-glass-btn compact" title="Update Payment Status / UTR">💳 Payment</button>
                                ${!flags.isCancelled && !flags.isBalanceVerification && (flags.remainingAmt > 0 || !flags.isPaid)
                                    ? `<button type="button" onclick="collectOrderBalanceLink('${jsOrderId}', this)" class="smm-glass-btn compact" style="background:rgba(209,250,229,0.92);border-color:rgba(16,185,129,0.45);color:#047857;font-weight:800;" title="Generate / Copy Split or Balance Payment Link">🔗 Balance Link</button>`
                                    : ''}
                                ${flags.isPaid && order.refundStatus !== 'Refunded'
                                    ? `<button type="button" onclick="openSmmRefundModal('${jsOrderId}')" class="smm-glass-btn compact danger" title="Initiate Wallet or Original Source Refund">💸 Refund</button>`
                                    : ''}
                                <button type="button" onclick="window.open('/api/download-invoice/${encodeURIComponent(order.orderId)}')" class="smm-glass-btn compact" style="flex:1;" title="Download Invoice"><i class="ri-download-2-line"></i> Invoice</button>
                                <button type="button" onclick="resendInvoice('${jsOrderId}')" class="smm-glass-btn compact" style="flex:1;" title="Resend Invoice"><i class="ri-mail-send-line"></i> Resend</button>
                            </div>
                        </div>
                    </td>
                </tr>
            `;
        }).join('') + loadMoreAgencyRow;
    }

    window.showMoreAgencyOrders = function (step = ORDERS_PAGE_SIZE) {
        agencyRenderLimit = Math.max(ORDERS_PAGE_SIZE, Number(agencyRenderLimit || ORDERS_PAGE_SIZE) + Number(step || ORDERS_PAGE_SIZE));
        renderAgencyOrdersFromCache();
    };

    window.openAgencyOrderDetailModal = function (orderId) {
        const order = window.__latestAllOrdersById?.[orderId];
        const modal = document.getElementById('agencyOrderDetailModal');
        if (!order || !modal) return;
        if (modal.parentElement !== document.body) document.body.appendChild(modal);

        const flags = classifyAgencyOrderFlags(order);
        const jsOrderId = escHtml(order.orderId || '');
        const rawAmount = resolveAdminOrderRawAmount(order);
        const orderTs = getOrderTimestamp(order);
        const projectUrl = String(order.instaLink || order.targetLink || '').trim();
        const itemsList = (order.orderItems && order.orderItems.length)
            ? order.orderItems.map(i => `${i.title || i.packageId?.title || i.name || 'Package'}`).join(', ')
            : (order.package || 'Custom Package');

        document.getElementById('agencyDetailOrderIdBadge').textContent = order.orderId || '#ORD';
        const workLabel = flags.workStatus === 'Review' ? 'Client Review' : flags.workStatus;
        document.getElementById('agencyDetailBadgesWrap').innerHTML = `${renderModernStatusBadge(flags.paymentStatus, `Payment: ${flags.paymentStatus}`)} ${renderModernStatusBadge(flags.workStatus, `Work: ${workLabel}`)}`;
        document.getElementById('agencyDetailSubMeta').textContent = `Placed ${formatAdminDateTime(orderTs)} • Value: ${formatCurrency(rawAmount)}`;

        const historyArr = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
        const splitDetailMarkup = (flags.totalProjectAmt > 0 || historyArr.length > 0)
            ? `<div class="smm-detail-kv"><span class="k">Split Ledger</span><span class="v" style="color:${flags.remainingAmt > 0 ? '#b45309' : '#047857'};font-weight:800;">Paid ₹${flags.paidAmt.toLocaleString('en-IN')} / Total ₹${(flags.totalProjectAmt || flags.paidAmt).toLocaleString('en-IN')} • Due ₹${flags.remainingAmt.toLocaleString('en-IN')}</span></div>
               ${historyArr.length > 0 ? `<div class="smm-detail-kv"><span class="k">Milestones</span><span class="v">${historyArr.map((h) => `✓ ₹${Number(h.amount || 0).toLocaleString('en-IN')} (${escapeHtml(h.stage || h.method || 'Paid')}${h.paymentId ? ` • ${escapeHtml(h.paymentId)}` : ''})`).join('<br>')}</span></div>` : ''}
               ${flags.isBalanceVerification && order.pendingBalancePayment ? `<div class="smm-detail-kv"><span class="k">Pending Balance</span><span class="v">₹${Number(order.pendingBalancePayment.amount || 0).toLocaleString('en-IN')} • UTR: ${escapeHtml(order.pendingBalancePayment.utr || '—')} ${order.pendingBalancePayment.screenshotUrl ? `<a href="${escapeHtml(order.pendingBalancePayment.screenshotUrl)}" target="_blank" rel="noopener" style="color:#2563eb;">Proof ↗</a>` : ''}</span></div>` : ''}`
            : '';

        document.getElementById('agencyDetailPanels').innerHTML = `
            <div class="smm-detail-panel">
                <h4><i class="ri-briefcase-line"></i> Project &amp; Packages</h4>
                <div class="smm-detail-kv"><span class="k">Packages</span><span class="v">${escapeHtml(itemsList)}</span></div>
                <div class="smm-detail-kv"><span class="k">Order Value</span><span class="v">${escapeHtml(formatCurrency(flags.totalProjectAmt > 0 ? flags.totalProjectAmt : rawAmount))}</span></div>
                <div class="smm-detail-kv"><span class="k">Assigned Staff</span><span class="v">${order.assignedStaff ? escapeHtml(resolveOrderStaffName(order.assignedStaff)) : 'Unassigned'}</span></div>
                <div class="smm-detail-kv"><span class="k">Cancel / Note</span><span class="v">${escapeHtml(order.cancelReason || '—')}</span></div>
            </div>
            <div class="smm-detail-panel">
                <h4><i class="ri-user-3-line"></i> Client &amp; Project Link</h4>
                <div class="smm-detail-kv"><span class="k">Client</span><span class="v">${escapeHtml(order.customerName || 'Unknown')}</span></div>
                <div class="smm-detail-kv"><span class="k">Email</span><span class="v">${escapeHtml(order.email || '—')}</span></div>
                <div class="smm-detail-kv"><span class="k">Phone</span><span class="v">${escapeHtml(order.phone || '—')}</span></div>
                <div class="smm-detail-kv"><span class="k">Project Link</span><span class="v">${projectUrl ? `<a href="${escapeHtml(projectUrl)}" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none;">Open Link ↗</a>` : 'Not provided'}</span></div>
            </div>
            <div class="smm-detail-panel" style="grid-column: 1 / -1;">
                <h4><i class="ri-bank-card-line"></i> Payment &amp; Refund Summary</h4>
                <div class="smm-detail-kv"><span class="k">Payment Status</span><span class="v">${escapeHtml(flags.paymentStatus)} (${escapeHtml(order.paymentMethod || order.mode || 'Online')})</span></div>
                <div class="smm-detail-kv"><span class="k">Payment / UTR ID</span><span class="v">${escapeHtml(order.paymentId || '—')}</span></div>
                ${splitDetailMarkup}
                ${order.manualPaymentProof ? `<div class="smm-detail-kv"><span class="k">Payment Proof</span><span class="v"><a href="${escapeHtml(order.manualPaymentProof)}" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none;font-weight:700;">View Screenshot ↗</a></span></div>` : ''}
                <div class="smm-detail-kv"><span class="k">Refund Status</span><span class="v">${escapeHtml(order.refundStatus || 'None')}${order.refundReferenceId ? ` • ${escapeHtml(order.refundReferenceId)}` : ''}</span></div>
            </div>
        `;

        document.getElementById('agencyDetailFooterActions').innerHTML = `
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${flags.isPendingVerification
                    ? `<button type="button" onclick="verifyOrderManualPayment('${jsOrderId}', 'approve', this)" class="smm-glass-btn" style="background:rgba(220,252,231,0.95);border-color:rgba(134,239,172,0.95);color:#15803d;font-weight:800;">✅ Approve Payment</button>
                       <button type="button" onclick="verifyOrderManualPayment('${jsOrderId}', 'reject', this)" class="smm-glass-btn danger" style="font-weight:800;">❌ Reject Payment</button>`
                    : ''}
                ${!flags.isCancelled && !flags.isBalanceVerification && (flags.remainingAmt > 0 || !flags.isPaid)
                    ? `<button type="button" onclick="collectOrderBalanceLink('${jsOrderId}', this)" class="smm-glass-btn" style="background:rgba(209,250,229,0.95);border-color:rgba(16,185,129,0.45);color:#047857;font-weight:800;">🔗 Balance Link</button>`
                    : ''}
                <button type="button" onclick="closeAgencyOrderDetailModal(); openOrderPaymentModal('${jsOrderId}')" class="smm-glass-btn">💳 Update Payment</button>
                ${flags.isPaid && order.refundStatus !== 'Refunded'
                    ? `<button type="button" onclick="closeAgencyOrderDetailModal(); openSmmRefundModal('${jsOrderId}')" class="smm-glass-btn danger">💸 Initiate Refund</button>`
                    : ''}
                <button type="button" onclick="window.open('/api/download-invoice/${encodeURIComponent(order.orderId)}')" class="smm-glass-btn"><i class="ri-download-2-line"></i> Invoice</button>
                <button type="button" onclick="resendInvoice('${jsOrderId}')" class="smm-glass-btn"><i class="ri-mail-send-line"></i> Resend</button>
            </div>
            <button type="button" onclick="closeAgencyOrderDetailModal()" class="smm-glass-btn">Close</button>
        `;
        modal.style.display = 'flex';
    };

    window.closeAgencyOrderDetailModal = function () {
        const modal = document.getElementById('agencyOrderDetailModal');
        if (modal) modal.style.display = 'none';
    };

    async function fetchOrders() {
        const tbody = document.getElementById('ordersTable');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:28px;font-weight:600;">Loading orders...</td></tr>';
        }
        try {
            const [ordersRes, staffRes] = await Promise.all([
                fetch(`${API_URL}/admin/orders?type=agency`, { credentials: 'include' }),
                fetch('/api/admin/staff-list', { credentials: 'include' }).catch(() => null)
            ]);

            if (ordersRes.status === 401 || ordersRes.status === 403) return logout();

            const orders = await ordersRes.json();
            if (staffRes?.ok) {
                const staffPayload = await staffRes.json();
                orderStaffOptionsCache = Array.isArray(staffPayload.staff) ? staffPayload.staff : [];
            }

            latestAgencyOrdersList = Array.isArray(orders) ? orders : [];
            window.__latestAllOrdersById = window.__latestAllOrdersById || {};
            window.__latestSmmOrdersById = window.__latestSmmOrdersById || {};
            latestAgencyOrdersList.forEach((o) => {
                if (o?.orderId) {
                    window.__latestAllOrdersById[o.orderId] = o;
                    window.__latestSmmOrdersById[o.orderId] = o;
                }
            });

            renderAgencyOrdersFromCache();
        } catch (error) {
            console.error('Admin Fetch Error:', error);
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#be123c;padding:28px;font-weight:700;">Failed to load orders. Please refresh.</td></tr>';
            }
        }
    }

    async function updateStatus(id, newStatus) {
        await fetch(`${API_URL}/admin/update-status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, workStatus: newStatus }),
            credentials: 'include'
        });
        fetchOrders();
        if (window.fetchSmmOrders) {
            window.fetchSmmOrders();
        }
    }

    let latestSmmOrdersList = [];
    let currentSmmOrderFilter = 'all';

    function getSmmCustomerInitials(name = '') {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return 'VS';
        return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('');
    }

    function classifySmmOrderFlags(order) {
        const workStatus = String(order?.workStatus || order?.status || 'Work Pending');
        const workLower = workStatus.toLowerCase();
        const paymentStatus = String(order?.paymentStatus || (String(order?.status || '').toLowerCase() === 'pending' ? 'Pending' : 'Paid'));
        const isPaid = /^(?:paid(?:\b.*)?|completed)$/i.test(paymentStatus.trim());
        const isPendingVerification = /^pending\s*verification$/i.test(paymentStatus.trim());
        const isCompleted = workLower === 'completed' || workLower === 'done';
        const isPartial = workLower === 'partial';
        const isCancelled = workLower === 'cancelled' || workLower === 'canceled' || workLower === 'refunded';
        const isActive = !isCompleted && !isPartial && !isCancelled;
        const isRefundPending = isPaid && order?.refundStatus !== 'Refunded' && (isPartial || isCancelled || Number(order?.partialRefundAmount || 0) > 0);
        const isApiIssue = Boolean(order?.providerError) || (isPaid && !order?.providerOrderId && Boolean(order?.selectedVariantId || order?.serviceId) && !isCancelled && !isCompleted && !isPartial && order?.refundStatus !== 'Refunded');
        return {
            workStatus,
            workLower,
            paymentStatus,
            isPaid,
            isPendingVerification,
            isCompleted,
            isPartial,
            isCancelled,
            isActive,
            isRefundPending,
            isApiIssue,
            needsAttention: isPendingVerification || isPartial || isCancelled || isRefundPending || isApiIssue
        };
    }

    function canSendSmmOrderToApi(order) {
        if (!order || order.providerOrderId || !(order.selectedVariantId || order.serviceId)) return false;
        const flags = classifySmmOrderFlags(order);
        return flags.isPaid && !flags.isCancelled && !flags.isCompleted && !flags.isPartial && order.refundStatus !== 'Refunded';
    }

    function updateSmmDashboardMetrics(allOrders = []) {
        let activeCount = 0;
        let completedCount = 0;
        let partialCount = 0;
        let cancelledCount = 0;
        let refundPendingCount = 0;
        let apiIssueCount = 0;
        let pendingVerifyCount = 0;
        let attentionCount = 0;
        let paidVolume = 0;

        allOrders.forEach((order) => {
            const flags = classifySmmOrderFlags(order);
            if (flags.isPaid) paidVolume += Number(order.finalAmount || order.orderAmount || 0);
            if (flags.isPendingVerification) pendingVerifyCount++;
            if (flags.isActive) activeCount++;
            if (flags.isCompleted) completedCount++;
            if (flags.isPartial) partialCount++;
            if (flags.isCancelled) cancelledCount++;
            if (flags.isRefundPending) refundPendingCount++;
            if (flags.isApiIssue) apiIssueCount++;
            if (flags.needsAttention) attentionCount++;
        });

        const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
        setText('smmKpiTotalCount', allOrders.length);
        setText('smmKpiTotalVolume', `Paid Volume: ₹${paidVolume.toFixed(2)}`);
        setText('smmKpiActiveCount', activeCount);
        setText('smmKpiCompletedCount', completedCount);
        setText('smmKpiAttentionCount', attentionCount);

        setText('smmPillAll', allOrders.length);
        setText('smmPillPendingVerify', pendingVerifyCount);
        setText('smmPillActive', activeCount);
        setText('smmPillCompleted', completedCount);
        setText('smmPillPartial', partialCount);
        setText('smmPillCancelled', cancelledCount);
        setText('smmPillRefundPending', refundPendingCount);
        setText('smmPillApiIssue', apiIssueCount);
    }

    function syncSmmFilterActiveStates() {
        document.querySelectorAll('#smm-orders-section [data-smm-filter]').forEach((el) => {
            const key = el.getAttribute('data-smm-filter');
            const isMatch = key === currentSmmOrderFilter;
            if (el.classList.contains('smm-kpi-card')) {
                el.classList.toggle('is-active', isMatch);
            } else {
                el.classList.toggle('active', isMatch);
            }
        });
    }

    function setSmmOrderFilter(filterKey = 'all') {
        currentSmmOrderFilter = filterKey || 'all';
        smmRenderLimit = ORDERS_PAGE_SIZE;
        syncSmmFilterActiveStates();
        renderSmmOrdersFromCache();
    }

    async function copySmmFieldText(text = '', btnEl = null) {
        const val = String(text || '').trim();
        if (!val) return;
        try {
            await navigator.clipboard.writeText(val);
            if (btnEl) {
                const prev = btnEl.innerHTML;
                btnEl.innerHTML = '<i class="ri-check-line" style="color:#059669;"></i>';
                setTimeout(() => { btnEl.innerHTML = prev; }, 1200);
            }
        } catch (e) {
            prompt('Copy value:', val);
        }
    }

    function renderSmmOrdersFromCache() {
        const tbody = document.getElementById('smmOrdersTable');
        if (!tbody) return;

        const searchTerm = String(document.getElementById('smmOrderSearch')?.value || '').trim().toLowerCase();
        syncSmmFilterActiveStates();
        updateSmmDashboardMetrics(latestSmmOrdersList);

        let filtered = latestSmmOrdersList.filter((order) => {
            const flags = classifySmmOrderFlags(order);
            if (currentSmmOrderFilter === 'pending_verify' && !flags.isPendingVerification) return false;
            if (currentSmmOrderFilter === 'active' && !flags.isActive) return false;
            if (currentSmmOrderFilter === 'completed' && !flags.isCompleted) return false;
            if (currentSmmOrderFilter === 'partial' && !flags.isPartial) return false;
            if (currentSmmOrderFilter === 'cancelled' && !flags.isCancelled) return false;
            if (currentSmmOrderFilter === 'refund_pending' && !flags.isRefundPending) return false;
            if (currentSmmOrderFilter === 'api_issue' && !flags.isApiIssue) return false;
            if (currentSmmOrderFilter === 'attention' && !flags.needsAttention) return false;

            if (!searchTerm) return true;
            const haystack = [
                order.orderId,
                order.customerName,
                order.email,
                order.phone,
                order.package,
                order.selectedVariantName,
                order.targetLink,
                order.instaLink,
                order.providerOrderId,
                order.providerName,
                order.paymentId
            ].filter(Boolean).join(' ').toLowerCase();
            return haystack.includes(searchTerm);
        });

        const countLabel = document.getElementById('smmVisibleCountLabel');

        if (!filtered.length) {
            if (countLabel) countLabel.textContent = `Showing 0 of ${latestSmmOrdersList.length} orders`;
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:34px;font-weight:600;">${searchTerm ? 'No SMM orders matching "' + escapeHtml(searchTerm) + '"' : 'No SMM orders in this filter.'}</td></tr>`;
            return;
        }

        const visibleRows = filtered.slice(0, smmRenderLimit);
        const remainingRows = Math.max(0, filtered.length - visibleRows.length);
        if (countLabel) {
            countLabel.textContent = remainingRows > 0
                ? `Showing ${visibleRows.length} of ${filtered.length} SMM orders`
                : `Showing ${filtered.length} of ${latestSmmOrdersList.length} orders`;
        }

        const loadMoreSmmRow = remainingRows > 0
            ? `<tr><td colspan="5" style="text-align:center;padding:16px;background:rgba(248,250,252,0.75);">
                    <div style="display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;">
                        <span style="font-size:0.78rem;color:#64748b;font-weight:700;">${remainingRows} more SMM order(s)</span>
                        <button type="button" onclick="window.showMoreSmmOrders(${ORDERS_PAGE_SIZE})" class="smm-glass-btn primary" style="padding:7px 14px;">Load ${Math.min(ORDERS_PAGE_SIZE, remainingRows)} More</button>
                        <button type="button" onclick="window.showMoreSmmOrders(${filtered.length})" class="smm-glass-btn" style="padding:7px 14px;">Show All (${filtered.length})</button>
                    </div>
               </td></tr>`
            : '';

        tbody.innerHTML = visibleRows.map((order) => {
            const safeOrderId = escapeHtml(order.orderId || 'Order');
            const jsOrderId = escHtml(order.orderId || '');
            const flags = classifySmmOrderFlags(order);
            const workStatus = flags.workStatus;
            const paymentStatus = flags.paymentStatus;
            const workStatusLabel = workStatus === 'Review' ? 'Client Review' : workStatus;
            const isInProgress = ['Processing', 'In Progress'].includes(workStatus);
            const smmOrderTs = getOrderTimestamp(order);
            const paidAmt = Number(order.finalAmount || order.orderAmount || 0);
            const qtyNum = Number(order.quantity || 0);
            const targetUrl = String(order.targetLink || order.instaLink || '').trim();
            const paymentBadgeText = order.paymentMethod ? `${paymentStatus} • ${order.paymentMethod}` : paymentStatus;
            const initials = getSmmCustomerInitials(order.customerName);

            return `
                <tr id="smm-order-row-${safeOrderId}">
                    <td style="min-width:175px;">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <button type="button" class="smm-order-id-pill" onclick="openSmmOrderDetailModal('${jsOrderId}')" title="Open full order details">
                                ${safeOrderId}
                            </button>
                            <button type="button" class="smm-micro-copy-btn" onclick="copySmmFieldText('${jsOrderId}', this)" title="Copy Order ID"><i class="ri-file-copy-line"></i></button>
                        </div>
                        <div style="margin-top:8px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <span class="smm-price-pill">₹${paidAmt.toFixed(2)}</span>
                            ${order.paymentMethod ? `<span style="font-size:0.71rem;font-weight:700;color:#475569;background:rgba(241,245,249,0.9);padding:2px 7px;border-radius:6px;">${escapeHtml(order.paymentMethod)}</span>` : ''}
                        </div>
                        <div style="margin-top:7px;font-size:0.74rem;color:#64748b;font-weight:600;white-space:nowrap;">${formatAdminDateTime(smmOrderTs)}</div>
                    </td>
                    <td style="min-width:185px;">
                        <div class="smm-customer-chip">
                            <div class="smm-customer-avatar">${escapeHtml(initials)}</div>
                            <div style="min-width:0;">
                                <div style="font-weight:800;color:#0f172a;font-size:0.86rem;">${escapeHtml(order.customerName || 'Unknown Customer')}</div>
                                <div style="margin-top:2px;font-size:0.76rem;color:#64748b;word-break:break-all;">${escapeHtml(order.email || '—')}</div>
                                ${order.phone ? `<div style="margin-top:2px;font-size:0.73rem;color:#475569;font-weight:600;">📱 ${escapeHtml(order.phone)}</div>` : ''}
                            </div>
                        </div>
                    </td>
                    <td style="min-width:255px;max-width:340px;">
                        ${getOrderDescriptionMarkup(order)}
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px;">
                            <span class="smm-qty-chip">📦 ${qtyNum.toLocaleString()} qty</span>
                            ${flags.isPartial && qtyNum > 0 ? `<span style="font-size:0.72rem;font-weight:700;color:#92400e;background:rgba(254,243,199,0.9);padding:3px 8px;border-radius:999px;">Delivered ${Number(order.deliveredQuantity || Math.max(0, qtyNum - Number(order.providerRemains || 0))).toLocaleString()}</span>` : ''}
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;margin-top:8px;">
                            ${targetUrl
                                ? `<a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener" class="smm-link-pill" title="${escapeHtml(targetUrl)}"><i class="ri-links-line"></i><span>${escapeHtml(targetUrl)}</span><i class="ri-external-link-line"></i></a>
                                   <button type="button" class="smm-micro-copy-btn" onclick="copySmmFieldText('${escHtml(targetUrl)}', this)" title="Copy Target Link"><i class="ri-file-copy-line"></i></button>`
                                : '<span style="font-size:0.76rem;color:#94a3b8;">No target link</span>'}
                        </div>
                    </td>
                    <td style="min-width:230px;">
                        <div style="display:flex;flex-direction:column;align-items:flex-start;gap:7px;">
                            <div style="display:flex;flex-wrap:wrap;gap:6px;">
                                ${renderModernStatusBadge(paymentStatus, `Pay: ${paymentBadgeText}`)}
                                ${renderModernStatusBadge(workStatus, workStatusLabel)}
                            </div>
                            ${order.providerOrderId
                                ? `<div class="smm-telemetry-tag" style="color:#4338ca;background:rgba(238,242,255,0.9);border:1px solid rgba(199,210,254,0.85);">🔌 ${escapeHtml(order.providerName || 'Provider')} #${escapeHtml(order.providerOrderId)} • ${escapeHtml(order.providerStatus || 'Pending')}${order.providerRemains ? ` (Remains: ${order.providerRemains})` : ''}</div>`
                                : (flags.isPaid && (order.selectedVariantId || order.serviceId) && !flags.isCancelled && !flags.isCompleted
                                    ? `<div class="smm-telemetry-tag" style="color:#9a3412;background:rgba(255,237,213,0.9);border:1px solid rgba(254,215,170,0.9);">⏳ Not sent to reseller API yet</div>`
                                    : '')}
                            ${order.refundStatus === 'Refunded'
                                ? `<div class="smm-telemetry-tag" style="color:#047857;background:rgba(209,250,229,0.92);border:1px solid rgba(167,243,208,0.95);">✅ Refunded ₹${Number(order.partialRefundAmount || paidAmt).toFixed(2)} → ${order.refundMethod === 'original_source' ? 'Original Source' : 'User Wallet'}${order.refundReferenceId ? ` (${escapeHtml(order.refundReferenceId)})` : ''}</div>`
                                : (order.partialRefundAmount > 0 ? `<div class="smm-telemetry-tag" style="color:#92400e;background:rgba(254,243,199,0.92);border:1px solid rgba(253,230,138,0.95);">💸 Suggested Refund: ₹${Number(order.partialRefundAmount).toFixed(2)}</div>` : '')}
                            ${order.providerError
                                ? `<div class="smm-telemetry-tag" style="color:#b91c1c;background:rgba(254,242,242,0.92);border:1px solid rgba(254,202,202,0.95);">⚠️ API: ${escapeHtml(order.providerError)}</div>`
                                : ''}
                            ${buildManualVerifyCardMarkup(order, flags)}
                        </div>
                    </td>
                    <td style="min-width:236px;">
                        <div class="smm-actions-dock">
                            <div class="smm-actions-row">
                                <button type="button" onclick="openSmmOrderDetailModal('${jsOrderId}')" class="smm-glass-btn primary" style="flex:1;" title="Inspect full order telemetry"><i class="ri-eye-line"></i> Details</button>
                                <select onchange="updateStatus('${jsOrderId}', this.value)" class="smm-status-select" style="flex:1.15;" title="Update work status">
                                    <option value="Work Pending" ${workStatus === 'Work Pending' ? 'selected' : ''}>Work Pending</option>
                                    <option value="In Progress" ${isInProgress ? 'selected' : ''}>In Progress</option>
                                    <option value="Completed" ${workStatus === 'Completed' ? 'selected' : ''}>Completed</option>
                                    <option value="Review" ${workStatus === 'Review' ? 'selected' : ''}>Client Review</option>
                                    <option value="Partial" ${workStatus === 'Partial' ? 'selected' : ''}>Partial</option>
                                    <option value="Cancelled" ${workStatus === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                                </select>
                            </div>
                            <div class="smm-actions-row">
                                ${order.providerOrderId
                                    ? `<button type="button" onclick="syncSmmProviderOrderStatus('${jsOrderId}', this)" class="smm-glass-btn compact" title="Sync Status from Provider">🔄 Sync API</button>
                                       <button type="button" onclick="refillSmmProviderOrder('${jsOrderId}', this)" class="smm-glass-btn compact" title="Trigger Provider Refill">♻️ Refill</button>`
                                    : (canSendSmmOrderToApi(order) ? `<button type="button" onclick="forwardSmmProviderOrder('${jsOrderId}', this)" class="smm-glass-btn compact" title="Send Order to Connected Provider API">🔌 Send API</button>` : '')}
                                ${flags.isPaid && order.refundStatus !== 'Refunded'
                                    ? `<button type="button" onclick="openSmmRefundModal('${jsOrderId}')" class="smm-glass-btn compact danger" title="Initiate Wallet or Original Source Refund">💸 Refund</button>`
                                    : ''}
                                <button type="button" onclick="openOrderPaymentModal('${jsOrderId}')" class="smm-glass-btn compact" title="Update Payment Status / Method / Ref">💳 Payment</button>
                                <button type="button" onclick="window.open('/api/download-invoice/${encodeURIComponent(order.orderId)}')" class="smm-glass-btn compact" style="flex:1;" title="Download Invoice"><i class="ri-download-2-line"></i> Invoice</button>
                                <button type="button" onclick="resendInvoice('${jsOrderId}')" class="smm-glass-btn compact" style="flex:1;" title="Resend Invoice"><i class="ri-mail-send-line"></i> Resend</button>
                            </div>
                        </div>
                    </td>
                </tr>
            `;
        }).join('') + loadMoreSmmRow;
    }

    window.showMoreSmmOrders = function (step = ORDERS_PAGE_SIZE) {
        smmRenderLimit = Math.max(ORDERS_PAGE_SIZE, Number(smmRenderLimit || ORDERS_PAGE_SIZE) + Number(step || ORDERS_PAGE_SIZE));
        renderSmmOrdersFromCache();
    };

    async function fetchSmmOrders() {
        const tbody = document.getElementById('smmOrdersTable');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:28px;font-weight:600;">Loading SMM orders...</td></tr>';
        }
        try {
            const res = await fetch(`${API_URL}/admin/orders?type=smm`, { credentials: 'include' });

            if (res.status === 401 || res.status === 403) return logout();

            const orders = await res.json();
            latestSmmOrdersList = Array.isArray(orders) ? orders : [];
            window.__latestAllOrdersById = window.__latestAllOrdersById || {};
            window.__latestSmmOrdersById = {};
            latestSmmOrdersList.forEach((o) => {
                if (o?.orderId) {
                    window.__latestSmmOrdersById[o.orderId] = o;
                    window.__latestAllOrdersById[o.orderId] = o;
                }
            });

            renderSmmOrdersFromCache();
        } catch (error) {
            console.error('Admin SMM Fetch Error:', error);
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#be123c;padding:28px;font-weight:700;">Failed to load SMM orders. Please refresh.</td></tr>';
            }
        }
    }

    window.openSmmOrderDetailModal = function (orderId) {
        const order = window.__latestSmmOrdersById?.[orderId];
        const modal = document.getElementById('smmOrderDetailModal');
        if (!order || !modal) return;
        if (modal.parentElement !== document.body) document.body.appendChild(modal);

        const flags = classifySmmOrderFlags(order);
        const jsOrderId = escHtml(order.orderId || '');
        const paidAmt = Number(order.finalAmount || order.orderAmount || 0);
        const qty = Math.max(0, Number(order.quantity || 0));
        const remains = Math.max(0, Math.min(qty, Number(order.providerRemains || 0)));
        const delivered = flags.isCompleted
            ? qty
            : (order.deliveredQuantity !== undefined && order.deliveredQuantity !== null
                ? Number(order.deliveredQuantity)
                : Math.max(0, qty - remains));
        const pct = qty > 0 ? Math.min(100, Math.max(0, Math.round((delivered / qty) * 100))) : 0;
        const targetUrl = String(order.targetLink || order.instaLink || '').trim();
        const smmTs = getOrderTimestamp(order);

        const idBadge = document.getElementById('smmDetailOrderIdBadge');
        if (idBadge) idBadge.textContent = order.orderId || '#ORD';
        const badgesWrap = document.getElementById('smmDetailBadgesWrap');
        if (badgesWrap) {
            const workLabel = flags.workStatus === 'Review' ? 'Client Review' : flags.workStatus;
            badgesWrap.innerHTML = `${renderModernStatusBadge(flags.paymentStatus, `Payment: ${flags.paymentStatus}`)} ${renderModernStatusBadge(flags.workStatus, `Work: ${workLabel}`)}`;
        }
        const subMeta = document.getElementById('smmDetailSubMeta');
        if (subMeta) subMeta.textContent = `Placed ${formatAdminDateTime(smmTs)} • Service ID: ${order.serviceId || '—'}${order.selectedVariantId ? ` • Variant #${order.selectedVariantId}` : ''}`;

        const progWrap = document.getElementById('smmDetailProgressWrap');
        if (progWrap) {
            if (qty > 0) {
                progWrap.style.display = 'block';
                const barColor = flags.isCancelled ? '#ef4444' : (flags.isPartial ? '#f59e0b' : (flags.isCompleted ? '#10b981' : '#4f46e5'));
                progWrap.innerHTML = `
                    <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.78rem;font-weight:800;color:#1e293b;margin-bottom:6px;">
                        <span>📊 Fulfillment Progress</span>
                        <span>${delivered.toLocaleString()} / ${qty.toLocaleString()} (${pct}%)${remains > 0 ? ` • ${remains.toLocaleString()} remaining` : ''}</span>
                    </div>
                    <div style="height:8px;border-radius:999px;background:rgba(226,232,240,0.9);overflow:hidden;">
                        <div style="height:100%;width:${pct}%;background:${barColor};border-radius:999px;transition:width 0.3s ease;"></div>
                    </div>
                `;
            } else {
                progWrap.style.display = 'none';
            }
        }

        const panelsEl = document.getElementById('smmDetailPanels');
        if (panelsEl) {
            const serviceTitle = order.package || order.orderItems?.[0]?.title || 'SMM Service';
            const variantLine = [order.selectedVariantName, order.selectedCountry, order.selectedSpeed, order.selectedRefill].filter(Boolean).join(' • ') || 'Standard';
            const refundDestLabel = order.refundMethod === 'original_source' ? 'Original Source' : (order.refundMethod === 'wallet' ? 'VibeSphere Wallet' : '—');
            panelsEl.innerHTML = `
                <div class="smm-detail-panel">
                    <h4><i class="ri-shopping-bag-3-line"></i> Order &amp; Service</h4>
                    <div class="smm-detail-kv"><span class="k">Service</span><span class="v">${escapeHtml(serviceTitle)}</span></div>
                    <div class="smm-detail-kv"><span class="k">Variant / Specs</span><span class="v">${escapeHtml(variantLine)}</span></div>
                    <div class="smm-detail-kv"><span class="k">Quantity</span><span class="v">${qty.toLocaleString()}</span></div>
                    <div class="smm-detail-kv"><span class="k">Drip Feed</span><span class="v">${order.isDripFeed ? `${order.runs || 0} runs / ${(Number(order.interval || 0) / 60)}h (${order.quantityPerRun || 0}/run)` : 'No'}</span></div>
                    <div class="smm-detail-kv"><span class="k">Order Note</span><span class="v">${escapeHtml(order.cancelReason || '—')}</span></div>
                </div>
                <div class="smm-detail-panel">
                    <h4><i class="ri-user-3-line"></i> Customer &amp; Target Link</h4>
                    <div class="smm-detail-kv"><span class="k">Customer</span><span class="v">${escapeHtml(order.customerName || 'Unknown')}</span></div>
                    <div class="smm-detail-kv"><span class="k">Email</span><span class="v">${escapeHtml(order.email || '—')}</span></div>
                    <div class="smm-detail-kv"><span class="k">Phone</span><span class="v">${escapeHtml(order.phone || '—')}</span></div>
                    <div class="smm-detail-kv"><span class="k">Target Link</span><span class="v">${targetUrl ? `<a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none;">Open Link ↗</a>` : 'Not provided'}</span></div>
                </div>
                <div class="smm-detail-panel">
                    <h4><i class="ri-bank-card-line"></i> Payment &amp; Refund Ledger</h4>
                    <div class="smm-detail-kv"><span class="k">Amount Paid</span><span class="v">₹${paidAmt.toFixed(2)}</span></div>
                    <div class="smm-detail-kv"><span class="k">Method</span><span class="v">${escapeHtml(order.paymentMethod || 'Online')}</span></div>
                    <div class="smm-detail-kv"><span class="k">Payment / UTR ID</span><span class="v">${escapeHtml(order.paymentId || '—')}</span></div>
                    ${order.manualPaymentProof ? `<div class="smm-detail-kv"><span class="k">Payment Proof</span><span class="v"><a href="${escapeHtml(order.manualPaymentProof)}" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none;font-weight:700;">View Screenshot ↗</a></span></div>` : ''}
                    <div class="smm-detail-kv"><span class="k">Refund Status</span><span class="v">${escapeHtml(order.refundStatus || 'None')}${order.partialRefundAmount > 0 ? ` (₹${Number(order.partialRefundAmount).toFixed(2)})` : ''}</span></div>
                    <div class="smm-detail-kv"><span class="k">Refund Dest / Ref</span><span class="v">${escapeHtml(refundDestLabel)}${order.refundReferenceId ? ` • ${escapeHtml(order.refundReferenceId)}` : ''}</span></div>
                </div>
                <div class="smm-detail-panel">
                    <h4><i class="ri-plug-line"></i> Reseller Provider Sync</h4>
                    <div class="smm-detail-kv"><span class="k">Provider</span><span class="v">${escapeHtml(order.providerName || 'Not Connected')}</span></div>
                    <div class="smm-detail-kv"><span class="k">Provider Order ID</span><span class="v">${escapeHtml(order.providerOrderId || 'Not sent yet')}</span></div>
                    <div class="smm-detail-kv"><span class="k">Provider Status</span><span class="v">${escapeHtml(order.providerStatus || '—')}</span></div>
                    <div class="smm-detail-kv"><span class="k">Remains / Charge</span><span class="v">${order.providerRemains !== undefined && order.providerRemains !== null ? order.providerRemains : '—'}${order.providerCharge ? ` • ${escapeHtml(order.providerCharge)}` : ''}</span></div>
                </div>
            `;
        }

        const alertBox = document.getElementById('smmDetailAlertBox');
        if (alertBox) {
            if (order.providerError) {
                alertBox.style.display = 'block';
                alertBox.innerHTML = `<div style="padding:10px 14px;border-radius:12px;background:rgba(254,242,242,0.92);border:1px solid #fecaca;color:#991b1b;font-size:0.81rem;font-weight:700;">⚠️ Last Provider API Error: ${escapeHtml(order.providerError)}</div>`;
            } else {
                alertBox.style.display = 'none';
                alertBox.innerHTML = '';
            }
        }

        const footer = document.getElementById('smmDetailFooterActions');
        if (footer) {
            footer.innerHTML = `
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    ${flags.isPendingVerification
                        ? `<button type="button" onclick="verifyOrderManualPayment('${jsOrderId}', 'approve', this)" class="smm-glass-btn" style="background:rgba(220,252,231,0.95);border-color:rgba(134,239,172,0.95);color:#15803d;font-weight:800;">✅ Approve Payment</button>
                           <button type="button" onclick="verifyOrderManualPayment('${jsOrderId}', 'reject', this)" class="smm-glass-btn danger" style="font-weight:800;">❌ Reject Payment</button>`
                        : ''}
                    ${order.providerOrderId
                        ? `<button type="button" onclick="syncSmmProviderOrderStatus('${jsOrderId}', this)" class="smm-glass-btn">🔄 Sync Provider</button>
                           <button type="button" onclick="refillSmmProviderOrder('${jsOrderId}', this)" class="smm-glass-btn">♻️ Trigger Refill</button>`
                        : (canSendSmmOrderToApi(order) ? `<button type="button" onclick="forwardSmmProviderOrder('${jsOrderId}', this)" class="smm-glass-btn primary">🔌 Send to Provider</button>` : '')}
                    ${flags.isPaid && order.refundStatus !== 'Refunded'
                        ? `<button type="button" onclick="closeSmmOrderDetailModal(); openSmmRefundModal('${jsOrderId}')" class="smm-glass-btn danger">💸 Initiate Refund</button>`
                        : ''}
                    <button type="button" onclick="closeSmmOrderDetailModal(); openOrderPaymentModal('${jsOrderId}')" class="smm-glass-btn">💳 Update Payment</button>
                    <button type="button" onclick="window.open('/api/download-invoice/${encodeURIComponent(order.orderId)}')" class="smm-glass-btn"><i class="ri-download-2-line"></i> Invoice</button>
                    <button type="button" onclick="resendInvoice('${jsOrderId}')" class="smm-glass-btn"><i class="ri-mail-send-line"></i> Resend</button>
                </div>
                <button type="button" onclick="closeSmmOrderDetailModal()" class="smm-glass-btn">Close</button>
            `;
        }

        modal.style.display = 'flex';
    };

    window.closeSmmOrderDetailModal = function () {
        const modal = document.getElementById('smmOrderDetailModal');
        if (modal) modal.style.display = 'none';
    };

    async function assignStaffManual(orderId) {
        const selectId = makeOrderSelectId(orderId);
        return assignStaffFromDropdown(orderId, selectId);
    }

    async function assignStaffFromDropdown(orderId, selectId) {
        const selectNode = document.getElementById(selectId);
        const staffEmail = String(selectNode?.value || '').trim().toLowerCase();
        if (!staffEmail) {
            alert('⚠️ Please select a staff member first.');
            return;
        }

        try {
            const res = await fetch('/api/admin/assign-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, staffEmail }),
                credentials: 'include'
            });
            const result = await res.json();

            if (result.success) {
                alert('✅ ' + result.message);
                fetchOrders();
            } else {
                alert('⚠️ Error: ' + result.message);
            }
        } catch (error) {
            alert('Server Error');
        }
    }

    async function resendInvoice(orderId) {
        if (!confirm(`Do you want to resend the invoice to the client for ${orderId}?`)) return;
        try {
            const res = await fetch('/api/admin/resend-invoice', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId }),
                credentials: 'include'
            });
            const result = await res.json();
            if (result.success) alert('✅ ' + result.message);
            else alert('❌ Error: ' + result.message);
        } catch (error) {
            alert('Server connection failed');
        }
    }

    async function fetchAdminServices() {
        const tbody = document.getElementById('servicesTable');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#888">Loading...</td></tr>';
        try {
            const res = await fetch('/api/admin/services', { headers: { 'x-admin': 'true' } });
            const data = await res.json();
            if (!data.success || !data.services.length) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#888">No services yet.</td></tr>';
                return;
            }
            tbody.innerHTML = data.services.map((service) => `
                <tr>
                    <td>${service.icon || '🚀'}</td>
                    <td><strong>${service.title}</strong></td>
                    <td><code>${service.slug}</code></td>
                    <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${service.description || '-'}</td>
                    <td style="display:flex;gap:8px;">
                        <button class="btn-publish" style="padding:6px 14px;font-size:13px;" onclick="editService(${JSON.stringify(JSON.stringify(service)).replace(/"/g, '&quot;')})">✏️ Edit</button>
                        <button class="delete-btn" style="font-size:13px;" onclick="deleteService('${service._id}')">🗑️ Delete</button>
                    </td>
                </tr>
            `).join('');
        } catch (error) {
            tbody.innerHTML = '<tr><td colspan="5" style="color:red;text-align:center">Error loading</td></tr>';
        }
    }

    function addBenefitField(iconUrl = '', title = '', desc = '') {
        const div = document.createElement('div');
        div.style.display = 'grid';
        div.style.gridTemplateColumns = '1fr 2fr 3fr auto';
        div.style.gap = '8px';
        div.innerHTML = `
            <input type="text" class="ben-icon" placeholder="Icon Class (e.g. ri-star-line)" value="${iconUrl}" style="padding:6px;border:1px solid #ddd;border-radius:4px;">
            <input type="text" class="ben-title" placeholder="Title" value="${title}" style="padding:6px;border:1px solid #ddd;border-radius:4px;">
            <input type="text" class="ben-desc" placeholder="Description" value="${desc}" style="padding:6px;border:1px solid #ddd;border-radius:4px;">
            <button type="button" onclick="this.parentElement.remove()" style="background:#ff4757;color:white;border:none;border-radius:4px;padding:0 10px;cursor:pointer;">X</button>
        `;
        document.getElementById('benefits-container')?.appendChild(div);
    }

    function addProcessField(stepNumber = '', title = '', desc = '') {
        const div = document.createElement('div');
        div.style.display = 'grid';
        div.style.gridTemplateColumns = '60px 2fr 3fr auto';
        div.style.gap = '8px';
        div.innerHTML = `
            <input type="number" class="proc-num" placeholder="01" value="${stepNumber}" style="padding:6px;border:1px solid #ddd;border-radius:4px;">
            <input type="text" class="proc-title" placeholder="Title" value="${title}" style="padding:6px;border:1px solid #ddd;border-radius:4px;">
            <input type="text" class="proc-desc" placeholder="Description" value="${desc}" style="padding:6px;border:1px solid #ddd;border-radius:4px;">
            <button type="button" onclick="this.parentElement.remove()" style="background:#ff4757;color:white;border:none;border-radius:4px;padding:0 10px;cursor:pointer;">X</button>
        `;
        document.getElementById('process-container')?.appendChild(div);
    }

    function addFaqField(question = '', answer = '') {
        const div = document.createElement('div');
        div.style.display = 'grid';
        div.style.gridTemplateColumns = '2fr 3fr auto';
        div.style.gap = '8px';
        div.innerHTML = `
            <input type="text" class="faq-q" placeholder="Question" value="${question}" style="padding:6px;border:1px solid #ddd;border-radius:4px;">
            <input type="text" class="faq-a" placeholder="Answer" value="${answer}" style="padding:6px;border:1px solid #ddd;border-radius:4px;">
            <button type="button" onclick="this.parentElement.remove()" style="background:#ff4757;color:white;border:none;border-radius:4px;padding:0 10px;cursor:pointer;">X</button>
        `;
        document.getElementById('faq-container')?.appendChild(div);
    }

    function getDynamicArray(containerId, keys, classes) {
        const rows = document.querySelectorAll(`#${containerId} > div`);
        const arr = [];
        rows.forEach((row) => {
            const obj = {};
            let hasData = false;
            classes.forEach((cls, index) => {
                const val = row.querySelector(`.${cls}`)?.value.trim() || '';
                obj[keys[index]] = val;
                if (val) hasData = true;
            });
            if (hasData) arr.push(obj);
        });
        return arr;
    }

    function editService(jsonStr) {
        const service = JSON.parse(jsonStr);
        document.getElementById('svcEditId').value = service._id;
        document.getElementById('svcTitle').value = service.title || '';
        document.getElementById('svcSlug').value = service.slug || '';
        document.getElementById('svcIcon').value = service.icon || '';
        document.getElementById('svcDesc').value = service.description || '';
        document.getElementById('svcFullDesc').value = service.fullDescription || '';
        document.getElementById('svcTagline').value = service.tagline || '';
        document.getElementById('svcAboutText').value = service.aboutText || '';

        document.getElementById('benefits-container').innerHTML = '';
        document.getElementById('process-container').innerHTML = '';
        document.getElementById('faq-container').innerHTML = '';

        if (service.benefits) service.benefits.forEach((item) => addBenefitField(item.iconUrl, item.title, item.description));
        if (service.processSteps) service.processSteps.forEach((item) => addProcessField(item.stepNumber, item.title, item.description));
        if (service.faqs) service.faqs.forEach((item) => addFaqField(item.question, item.answer));

        document.getElementById('svc-form-title').textContent = '✏️ Edit Service';
        document.getElementById('svc-cancel-btn').style.display = 'inline-block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function resetServiceForm() {
        ['svcEditId', 'svcTitle', 'svcSlug', 'svcIcon', 'svcDesc', 'svcFullDesc', 'svcTagline', 'svcAboutText']
            .forEach((id) => {
                const node = document.getElementById(id);
                if (node) node.value = '';
            });
        document.getElementById('benefits-container').innerHTML = '';
        document.getElementById('process-container').innerHTML = '';
        document.getElementById('faq-container').innerHTML = '';
        document.getElementById('svc-form-title').textContent = '➕ Add New Service';
        document.getElementById('svc-cancel-btn').style.display = 'none';
    }

    async function saveService() {
        const editId = document.getElementById('svcEditId').value;
        const benefits = getDynamicArray('benefits-container', ['iconUrl', 'title', 'description'], ['ben-icon', 'ben-title', 'ben-desc']);
        const processSteps = getDynamicArray('process-container', ['stepNumber', 'title', 'description'], ['proc-num', 'proc-title', 'proc-desc']);
        const faqs = getDynamicArray('faq-container', ['question', 'answer'], ['faq-q', 'faq-a']);

        const payload = {
            title: document.getElementById('svcTitle').value.trim(),
            slug: document.getElementById('svcSlug').value.trim().toLowerCase().replace(/\s+/g, '-'),
            icon: document.getElementById('svcIcon').value.trim(),
            description: document.getElementById('svcDesc').value.trim(),
            fullDescription: document.getElementById('svcFullDesc').value.trim(),
            tagline: document.getElementById('svcTagline').value.trim(),
            aboutText: document.getElementById('svcAboutText').value.trim(),
            benefits,
            processSteps,
            faqs
        };

        if (!payload.title || !payload.slug) return alert('Title and Slug are required.');

        try {
            const url = editId ? `/api/admin/services/${editId}` : '/api/admin/services';
            const method = editId ? 'PUT' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                alert(editId ? '✅ Service updated!' : '✅ Service created!');
                resetServiceForm();
                fetchAdminServices();
            } else {
                alert('Error: ' + data.error);
            }
        } catch (error) {
            alert('Request failed.');
        }
    }

    async function deleteService(id) {
        if (!confirm('Delete this service AND all its packages?')) return;
        const res = await fetch(`/api/admin/services/${id}`, { credentials: 'include', method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            alert('✅ Deleted.');
            fetchAdminServices();
        } else {
            alert('Error: ' + data.error);
        }
    }

    async function fetchAdminPackages() {
        const tbody = document.getElementById('packagesTable');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#888">Loading...</td></tr>';
        populateServiceDropdown();
        try {
            const res = await fetch('/api/admin/packages', { credentials: 'include' });
            const data = await res.json();
            if (!data.success || !data.packages.length) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#888">No packages yet.</td></tr>';
                return;
            }
            tbody.innerHTML = data.packages.map((pkg) => `
                <tr>
                    <td><strong>${pkg.title}</strong>${pkg.isFeatured ? ' ⭐' : ''}</td>
                    <td>${pkg.serviceId?.title || '-'}</td>
                    <td style="color:#6B46C1;font-weight:700">₹${(pkg.pricing?.priceIN || 0).toLocaleString()}</td>
                    <td style="color:#0284c7;font-weight:700">$${pkg.pricing?.priceUS || 0}</td>
                    <td style="color:#0891b2;font-weight:700">$${pkg.pricing?.priceGlobal || 0}</td>
                    <td>★ ${pkg.rating}</td>
                    <td style="display:flex;gap:8px;">
                        <button class="btn-publish" style="padding:6px 14px;font-size:13px;" onclick="editPackage(${JSON.stringify(JSON.stringify(pkg)).replace(/"/g, '&quot;')})">✏️</button>
                        <button class="delete-btn" style="font-size:13px;" onclick="deletePackage('${pkg._id}')">🗑️</button>
                    </td>
                </tr>
            `).join('');
        } catch (error) {
            tbody.innerHTML = '<tr><td colspan="7" style="color:red;text-align:center">Error loading</td></tr>';
        }
    }

    async function populateServiceDropdown() {
        const select = document.getElementById('pkgServiceId');
        if (!select) return;
        try {
            const res = await fetch('/api/admin/services', { credentials: 'include' });
            const data = await res.json();
            if (data.success) {
                const current = select.value;
                select.innerHTML = '<option value="">-- Select Service --</option>' +
                    data.services.map((service) => `<option value="${service._id}" ${service._id === current ? 'selected' : ''}>${service.icon || '🚀'} ${service.title}</option>`).join('');
            }
        } catch (error) {
        }
    }

    function editPackage(jsonStr) {
        const pkg = JSON.parse(jsonStr);
        document.getElementById('pkgEditId').value = pkg._id;
        document.getElementById('pkgTitle').value = pkg.title;
        document.getElementById('pkgServiceId').value = pkg.serviceId?._id || pkg.serviceId || '';
        document.getElementById('pkgRating').value = pkg.rating;
        document.getElementById('pkgFeatured').checked = pkg.isFeatured;
        document.getElementById('pkgPriceIN').value = pkg.pricing?.priceIN || '';
        document.getElementById('pkgPriceUS').value = pkg.pricing?.priceUS || '';
        document.getElementById('pkgPriceGlobal').value = pkg.pricing?.priceGlobal || '';
        document.getElementById('pkgDesc').value = pkg.description || '';
        document.getElementById('pkgFeatures').value = (pkg.features || []).join('\n');

        const faqContainer = document.getElementById('pkgFaqsContainer');
        faqContainer.innerHTML = '';
        if (pkg.faqs && pkg.faqs.length > 0) {
            pkg.faqs.forEach((faq) => addPkgFaq(faq.question, faq.answer));
        }

        document.getElementById('pkg-form-title').textContent = '✏️ Edit Package';
        document.getElementById('pkg-cancel-btn').style.display = 'inline-block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function resetPackageForm() {
        ['pkgEditId', 'pkgTitle', 'pkgDesc', 'pkgFeatures', 'pkgPriceIN', 'pkgPriceUS', 'pkgPriceGlobal']
            .forEach((id) => {
                const node = document.getElementById(id);
                if (node) node.value = '';
            });
        document.getElementById('pkgServiceId').value = '';
        document.getElementById('pkgRating').value = '4.9';
        document.getElementById('pkgFeatured').checked = false;
        document.getElementById('pkgFaqsContainer').innerHTML = '';
        document.getElementById('pkg-form-title').textContent = '➕ Add New Package';
        document.getElementById('pkg-cancel-btn').style.display = 'none';
    }

    async function savePackage() {
        const editId = document.getElementById('pkgEditId').value;
        const features = document.getElementById('pkgFeatures').value.split('\n').map((line) => line.trim()).filter(Boolean);
        const faqs = [];
        document.querySelectorAll('.pkg-faq-row').forEach((row) => {
            const question = row.querySelector('.faq-q-input').value.trim();
            const answer = row.querySelector('.faq-a-input').value.trim();
            if (question && answer) faqs.push({ question, answer });
        });

        const payload = {
            title: document.getElementById('pkgTitle').value.trim(),
            serviceId: document.getElementById('pkgServiceId').value,
            rating: parseFloat(document.getElementById('pkgRating').value) || 4.9,
            isFeatured: document.getElementById('pkgFeatured').checked,
            description: document.getElementById('pkgDesc').value.trim(),
            features,
            faqs,
            pricing: {
                priceIN: parseFloat(document.getElementById('pkgPriceIN').value),
                priceUS: parseFloat(document.getElementById('pkgPriceUS').value),
                priceGlobal: parseFloat(document.getElementById('pkgPriceGlobal').value)
            }
        };

        if (!payload.title || !payload.serviceId) return alert('Title and Service are required.');
        if (!payload.pricing.priceIN || !payload.pricing.priceUS || !payload.pricing.priceGlobal) return alert('All 3 prices are required.');

        try {
            const url = editId ? `/api/admin/packages/${editId}` : '/api/admin/packages';
            const method = editId ? 'PUT' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                alert(editId ? '✅ Package updated!' : '✅ Package created!');
                resetPackageForm();
                fetchAdminPackages();
            } else {
                alert('Error: ' + data.error);
            }
        } catch (error) {
            alert('Request failed.');
        }
    }

    function addPkgFaq(question = '', answer = '') {
        const container = document.getElementById('pkgFaqsContainer');
        if (!container) return;
        const div = document.createElement('div');
        div.className = 'pkg-faq-row';
        div.style = 'background:white; border:1px solid #e2e8f0; border-radius:8px; padding:12px; margin-bottom:10px; display:flex; flex-direction:column; gap:8px;';
        div.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:11px; font-weight:bold; color:#64748b; text-transform:uppercase;">FAQ Item</span>
                <button type="button" onclick="this.parentElement.parentElement.remove()" style="color:#ef4444; border:none; background:none; cursor:pointer; font-size:18px;">&times;</button>
            </div>
            <input type="text" class="faq-q-input" placeholder="Question..." value="${escHtml(question)}" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
            <textarea class="faq-a-input" placeholder="Answer..." rows="2" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px; resize:vertical;">${escHtml(answer)}</textarea>
        `;
        container.appendChild(div);
    }

    async function deletePackage(id) {
        if (!confirm('Delete this package?')) return;
        const res = await fetch(`/api/admin/packages/${id}`, { credentials: 'include', method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            alert('✅ Deleted.');
            fetchAdminPackages();
        } else {
            alert('Error: ' + data.error);
        }
    }

    function escHtml(str) {
        return String(str)
            .replace(/'/g, "\\'")
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    async function callSmmProviderOrderAction(orderId, endpointSuffix, btn) {
        const oldHtml = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = '...'; }
        try {
            const res = await fetch(`/api/admin/smm/orders/${encodeURIComponent(orderId)}/${endpointSuffix}`, {
                method: 'POST',
                credentials: 'include'
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || 'Action failed');
            if (data.message) alert('✅ ' + data.message);
            await fetchSmmOrders();
        } catch (err) {
            alert('❌ ' + (err.message || 'Provider API action failed'));
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
        }
    }
    window.syncSmmProviderOrderStatus = (orderId, btn) => callSmmProviderOrderAction(orderId, 'sync-status', btn);
    window.forwardSmmProviderOrder = (orderId, btn) => callSmmProviderOrderAction(orderId, 'forward', btn);
    window.refillSmmProviderOrder = (orderId, btn) => callSmmProviderOrderAction(orderId, 'refill', btn);

    window.toggleSmmRefundDestFields = function () {
        const dest = document.querySelector('input[name="smmRefundDest"]:checked')?.value || 'wallet';
        const refWrap = document.getElementById('smmRefundRefWrap');
        const order = window.__latestSmmOrdersById?.[document.getElementById('smmRefundOrderId')?.value];
        const isRazorpay = /^pay_/i.test(String(order?.paymentId || ''));
        if (refWrap) refWrap.style.display = (dest === 'original_source' && !isRazorpay) ? 'block' : 'none';
    };

    window.openSmmRefundModal = function (orderId) {
        const order = window.__latestAllOrdersById?.[orderId] || window.__latestSmmOrdersById?.[orderId];
        const modal = document.getElementById('smmRefundModal');
        if (!order || !modal) return;
        if (modal.parentElement !== document.body) document.body.appendChild(modal);
        const paid = parseNumericOrderAmount(resolveAdminOrderRawAmount(order));
        const qty = Math.max(0, Number(order.quantity || 0));
        const remains = Math.max(0, Math.min(qty, Number(order.providerRemains || 0)));
        const delivered = Math.max(0, qty - remains);
        const isPartial = String(order.status || order.workStatus || '').toLowerCase() === 'partial' && qty > 0 && remains > 0;
        const autoAmt = order.partialRefundAmount > 0
            ? Number(order.partialRefundAmount)
            : (isPartial ? Number(((remains / qty) * paid).toFixed(2)) : paid);

        document.getElementById('smmRefundOrderId').value = order.orderId;
        document.getElementById('smmRefundOrderMeta').textContent = `${order.orderId} • ${order.customerName || 'Customer'} • Paid: ₹${paid.toFixed(2)} (${order.paymentId || 'N/A'})`;
        document.getElementById('smmRefundAmountInput').value = autoAmt.toFixed(2);
        document.getElementById('smmRefundAmountInput').max = paid.toFixed(2);
        document.getElementById('smmRefundRefInput').value = '';

        const bd = document.getElementById('smmRefundBreakdownBox');
        if (bd) {
            if (isPartial) {
                bd.style.display = 'block';
                bd.textContent = `📊 Partial Order Auto-Calc: ${delivered.toLocaleString()} of ${qty.toLocaleString()} delivered (${remains.toLocaleString()} undelivered) → Suggested Refund = ₹${autoAmt.toFixed(2)} of ₹${paid.toFixed(2)}`;
            } else {
                bd.style.display = 'block';
                bd.textContent = `📊 Full Cancellation Refund Suggested: ₹${paid.toFixed(2)}`;
            }
        }

        const isRazorpay = /^pay_/i.test(String(order.paymentId || ''));
        const origHint = document.getElementById('smmRefundOrigHint');
        if (origHint) {
            origHint.textContent = isRazorpay ? 'Razorpay API instant refund' : 'Enter UPI / Gateway Ref ID';
        }
        document.getElementById('smmRefundReasonInput').value = isPartial
            ? `Partially completed (${delivered.toLocaleString()} of ${qty.toLocaleString()} delivered, ${remains.toLocaleString()} remaining).`
            : 'Service temporarily unavailable due to server maintenance.';

        const walletRadio = document.querySelector('input[name="smmRefundDest"][value="wallet"]');
        if (walletRadio) walletRadio.checked = true;
        window.toggleSmmRefundDestFields();
        modal.style.display = 'flex';
    };

    window.closeSmmRefundModal = function () {
        const modal = document.getElementById('smmRefundModal');
        if (modal) modal.style.display = 'none';
    };

    window.submitSmmOrderRefund = async function () {
        const orderId = document.getElementById('smmRefundOrderId')?.value;
        const amount = Number(document.getElementById('smmRefundAmountInput')?.value || 0);
        const destination = document.querySelector('input[name="smmRefundDest"]:checked')?.value || 'wallet';
        const referenceId = document.getElementById('smmRefundRefInput')?.value.trim() || '';
        const reason = document.getElementById('smmRefundReasonInput')?.value.trim() || '';
        const btn = document.getElementById('smmRefundSubmitBtn');
        if (!orderId || !Number.isFinite(amount) || amount <= 0) {
            alert('Valid refund amount required.');
            return;
        }
        if (!confirm(`Confirm refund of ₹${amount.toFixed(2)} for ${orderId} to ${destination === 'wallet' ? 'User Wallet' : 'Original Payment Source'}?`)) {
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Processing...'; }
        try {
            const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/refund`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ amount, destination, referenceId, reason })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || 'Refund failed');
            alert('✅ ' + data.message);
            window.closeSmmRefundModal();
            if (window.fetchSmmOrders) await window.fetchSmmOrders();
            if (window.fetchOrders) await window.fetchOrders();
        } catch (err) {
            alert('❌ ' + (err.message || 'Refund failed'));
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Confirm Refund'; }
        }
    };

    window.openOrderPaymentModal = function (orderId) {
        const order = window.__latestAllOrdersById?.[orderId] || window.__latestSmmOrdersById?.[orderId];
        const modal = document.getElementById('smmPaymentModal');
        if (!order || !modal) return;
        if (modal.parentElement !== document.body) document.body.appendChild(modal);

        const paid = parseNumericOrderAmount(resolveAdminOrderRawAmount(order));
        const currentPayStatus = String(order.paymentStatus || (String(order.status || '').toLowerCase() === 'pending' ? 'Pending' : 'Paid')).trim();

        document.getElementById('smmPayOrderId').value = order.orderId;
        document.getElementById('smmPayOrderMeta').textContent = `${order.orderId} • ${order.customerName || 'Customer'} • Amount: ₹${paid.toFixed(2)}`;

        const sel = document.getElementById('smmPayStatusSelect');
        if (sel) {
            const matchOpt = Array.from(sel.options).find((opt) => opt.value.toLowerCase() === currentPayStatus.toLowerCase());
            sel.value = matchOpt ? matchOpt.value : 'Paid';
        }
        document.getElementById('smmPayMethodInput').value = order.paymentMethod || '';
        document.getElementById('smmPayIdInput').value = order.paymentId || '';

        const fwdWrap = document.getElementById('smmPayAutoFwdWrap');
        const fwdCheck = document.getElementById('smmPayAutoFwdCheck');
        if (fwdCheck) fwdCheck.checked = false;
        if (fwdWrap) {
            fwdWrap.style.display = (order.orderType === 'smm' && !order.providerOrderId && (order.selectedVariantId || order.serviceId)) ? 'flex' : 'none';
        }
        modal.style.display = 'flex';
    };

    window.closeOrderPaymentModal = function () {
        const modal = document.getElementById('smmPaymentModal');
        if (modal) modal.style.display = 'none';
    };

    window.submitOrderPaymentUpdate = async function () {
        const orderId = document.getElementById('smmPayOrderId')?.value;
        const paymentStatus = document.getElementById('smmPayStatusSelect')?.value || '';
        const paymentMethod = document.getElementById('smmPayMethodInput')?.value.trim() || '';
        const paymentId = document.getElementById('smmPayIdInput')?.value.trim() || '';
        const autoForward = Boolean(document.getElementById('smmPayAutoFwdCheck')?.checked);
        const btn = document.getElementById('smmPaySubmitBtn');
        if (!orderId || !paymentStatus) return;

        if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
        try {
            const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/payment`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ paymentStatus, paymentMethod, paymentId, autoForward })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || 'Payment update failed');
            alert('✅ ' + (data.message || 'Payment updated successfully!'));
            window.closeOrderPaymentModal();
            if (window.fetchSmmOrders) await window.fetchSmmOrders();
            if (window.fetchOrders) await window.fetchOrders();
        } catch (err) {
            alert('❌ ' + (err.message || 'Payment update failed'));
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Save Payment'; }
        }
    };

    async function fetchAdminDeals() {
        const listEl = document.getElementById('adminCustomDealsList');
        if (listEl) listEl.innerHTML = '<div style="font-size:0.8rem;color:#64748b;padding:8px 0;">Loading custom deals...</div>';
        try {
            const res = await fetch('/api/admin/deals', { credentials: 'include' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to fetch deals');
            const deals = Array.isArray(data.deals) ? data.deals : [];
            if (!listEl) return;
            if (!deals.length) {
                listEl.innerHTML = '<div style="font-size:0.8rem;color:#94a3b8;padding:8px 0;">No custom deals created yet.</div>';
                return;
            }
            listEl.innerHTML = deals.slice(0, 20).map((d) => {
                const dealUrl = `${window.location.origin}/checkout?deal=${encodeURIComponent(d.token)}`;
                const jsToken = escHtml(d.token || '');
                const jsUrl = escHtml(dealUrl);
                const statusColor = d.status === 'Paid' ? '#047857' : (d.status === 'Cancelled' ? '#b91c1c' : '#b45309');
                const statusBg = d.status === 'Paid' ? 'rgba(209,250,229,0.9)' : (d.status === 'Cancelled' ? 'rgba(254,226,226,0.9)' : 'rgba(254,243,199,0.9)');
                return `
                    <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.85);border:1px solid rgba(203,213,225,0.85);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                        <div style="min-width:190px;flex:1;">
                            <div style="font-size:0.84rem;font-weight:800;color:#0f172a;">${escapeHtml(d.title || 'Custom Deal')}</div>
                            <div style="font-size:0.75rem;color:#475569;margin-top:2px;">Total: ₹${Number(d.totalAmount || 0).toLocaleString('en-IN')} • Paid: ₹${Number(d.paidAmount || 0).toLocaleString('en-IN')} • Due: ₹${Number(d.remainingAmount || 0).toLocaleString('en-IN')}</div>
                            ${(d.clientEmail || d.clientName) ? `<div style="font-size:0.72rem;color:#64748b;margin-top:2px;">${escapeHtml(d.clientName || '')} ${d.clientEmail ? `(${escapeHtml(d.clientEmail)})` : ''} ${d.orderId ? `• Order: ${escapeHtml(d.orderId)}` : ''}</div>` : ''}
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <span style="font-size:0.72rem;font-weight:800;padding:3px 8px;border-radius:999px;background:${statusBg};color:${statusColor};">${escapeHtml(d.status || 'Open')}</span>
                            <button type="button" onclick="copyCustomDealLink('${jsUrl}', this)" class="smm-glass-btn compact" title="Copy Deal Link">📋 Copy</button>
                            ${d.status !== 'Paid' && d.status !== 'Cancelled'
                                ? `<button type="button" onclick="cancelAdminDeal('${jsToken}', this)" class="smm-glass-btn compact danger" title="Cancel Deal">✕</button>`
                                : ''}
                        </div>
                    </div>
                `;
            }).join('');
        } catch (err) {
            if (listEl) listEl.innerHTML = `<div style="font-size:0.8rem;color:#b91c1c;">❌ ${escapeHtml(err.message || 'Could not load deals')}</div>`;
        }
    }

    function openCustomDealModal() {
        const modal = document.getElementById('customDealModal');
        if (!modal) return;
        if (modal.parentElement !== document.body) document.body.appendChild(modal);
        const linkWrap = document.getElementById('dealGeneratedLinkWrap');
        if (linkWrap) linkWrap.style.display = 'none';
        modal.style.display = 'flex';
        fetchAdminDeals();
    }

    function closeCustomDealModal() {
        const modal = document.getElementById('customDealModal');
        if (modal) modal.style.display = 'none';
    }

    function copyCustomDealLink(url, btnEl) {
        if (!url) return;
        navigator.clipboard?.writeText(url).then(() => {
            if (btnEl) {
                const prev = btnEl.innerHTML;
                btnEl.innerHTML = '✅ Copied';
                setTimeout(() => { btnEl.innerHTML = prev; }, 1600);
            }
        }).catch(() => {
            window.prompt('Copy deal link:', url);
        });
    }

    async function createAdminCustomDeal() {
        const title = String(document.getElementById('dealTitleInput')?.value || '').trim();
        const totalAmount = Number(document.getElementById('dealTotalAmountInput')?.value || 0);
        const advanceAmount = Number(document.getElementById('dealAdvanceAmountInput')?.value || 0);
        const clientName = String(document.getElementById('dealClientNameInput')?.value || '').trim();
        const clientEmail = String(document.getElementById('dealClientEmailInput')?.value || '').trim();
        const clientPhone = String(document.getElementById('dealClientPhoneInput')?.value || '').trim();
        const notes = String(document.getElementById('dealNotesInput')?.value || '').trim();
        const allowFullToggle = Boolean(document.getElementById('dealAllowFullToggle')?.checked);

        if (!title || !Number.isFinite(totalAmount) || totalAmount < 1 || !Number.isFinite(advanceAmount) || advanceAmount < 1 || advanceAmount > totalAmount) {
            alert('Please enter a valid title, final total amount, and advance amount (1 to total).');
            return;
        }

        const btn = document.getElementById('createDealSubmitBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }
        try {
            const res = await fetch('/api/admin/deals', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({
                    title,
                    totalAmount,
                    advanceAmount,
                    clientName,
                    clientEmail,
                    clientPhone,
                    notes,
                    allowFullToggle,
                    currency: 'INR'
                })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success || !data.deal) throw new Error(data.error || 'Failed to create deal');

            const link = `${window.location.origin}/checkout?deal=${encodeURIComponent(data.deal.token)}`;
            const linkWrap = document.getElementById('dealGeneratedLinkWrap');
            const linkInput = document.getElementById('dealGeneratedLinkInput');
            if (linkInput) linkInput.value = link;
            if (linkWrap) linkWrap.style.display = 'block';
            await fetchAdminDeals();
        } catch (err) {
            alert('❌ ' + (err.message || 'Deal creation failed'));
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '🔗 Generate Checkout Link'; }
        }
    }

    async function cancelAdminDeal(token, btnEl) {
        if (!token || !confirm('Cancel this custom deal link?')) return;
        if (btnEl) btnEl.disabled = true;
        try {
            const res = await fetch(`/api/admin/deals/${encodeURIComponent(token)}/cancel`, {
                method: 'POST',
                credentials: 'include'
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || 'Could not cancel deal');
            await fetchAdminDeals();
        } catch (err) {
            alert('❌ ' + (err.message || 'Could not cancel deal'));
            if (btnEl) btnEl.disabled = false;
        }
    }

    async function collectOrderBalanceLink(orderId, btnEl) {
        if (!orderId) return;
        const order = window.__latestAllOrdersById?.[orderId];
        const prevText = btnEl ? btnEl.innerHTML : '';
        if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '⏳ Generating...'; }
        try {
            let dealToken = String(order?.dealToken || '').trim();
            if (!dealToken) {
                const res = await fetch('/api/admin/deals', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ fromOrderId: orderId })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success || !data.deal?.token) throw new Error(data.error || 'Could not generate balance link');
                dealToken = data.deal.token;
                await fetchOrders();
            }
            const url = `${window.location.origin}/checkout?deal=${encodeURIComponent(dealToken)}`;
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(url).catch(() => {});
            }
            openCustomDealModal();
            const linkWrap = document.getElementById('dealGeneratedLinkWrap');
            const linkInput = document.getElementById('dealGeneratedLinkInput');
            if (linkInput) linkInput.value = url;
            if (linkWrap) linkWrap.style.display = 'block';
        } catch (err) {
            alert('❌ ' + (err.message || 'Could not generate balance link'));
        } finally {
            if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = prevText || '🔗 Balance Link'; }
        }
    }

    window.mountAdminOrdersCommerceSections = function () {
        mountSections(["reviews","review-moderation","handover-doc","orders","services-section","packages-section","smm-orders-section"]);
    };
    window.openCustomDealModal = openCustomDealModal;
    window.closeCustomDealModal = closeCustomDealModal;
    window.fetchAdminDeals = fetchAdminDeals;
    window.createAdminCustomDeal = createAdminCustomDeal;
    window.cancelAdminDeal = cancelAdminDeal;
    window.collectOrderBalanceLink = collectOrderBalanceLink;
    window.copyCustomDealLink = copyCustomDealLink;
    window.fetchOrders = fetchOrders;
    window.renderAgencyOrdersFromCache = renderAgencyOrdersFromCache;
    window.setAgencyOrderFilter = setAgencyOrderFilter;
    window.fetchSmmOrders = fetchSmmOrders;
    window.renderSmmOrdersFromCache = renderSmmOrdersFromCache;
    window.setSmmOrderFilter = setSmmOrderFilter;
    window.copySmmFieldText = copySmmFieldText;
    window.updateStatus = updateStatus;
    window.assignStaffManual = assignStaffManual;
    window.assignStaffFromDropdown = assignStaffFromDropdown;
    window.resendInvoice = resendInvoice;
    window.fetchAdminServices = fetchAdminServices;
    window.addBenefitField = addBenefitField;
    window.addProcessField = addProcessField;
    window.addFaqField = addFaqField;
    window.editService = editService;
    window.resetServiceForm = resetServiceForm;
    window.saveService = saveService;
    window.deleteService = deleteService;
    window.fetchAdminPackages = fetchAdminPackages;
    window.populateServiceDropdown = populateServiceDropdown;
    window.editPackage = editPackage;
    window.resetPackageForm = resetPackageForm;
    window.savePackage = savePackage;
    window.addPkgFaq = addPkgFaq;
    window.deletePackage = deletePackage;
})();


// --- AUTOMATICALLY EXTRACTED MODULE FUNCTIONS ---

// ==========================================
// 💼 5. MANAGE CAREERS / JOBS
// ==========================================
window.fetchAdminJobs = async function () {
    try {
        const res = await fetch('/api/jobs', { credentials: 'include' });
        const data = await res.json();
        const tbody = document.getElementById('jobsTableBody');
        tbody.innerHTML = '';
        if (data.success && data.jobs) {
            if (data.jobs.length === 0) { tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">No jobs posted.</td></tr>'; return; }
            data.jobs.forEach(job => {
                tbody.innerHTML += `
        <tr>
            <td><strong>${job.title}</strong></td>
            <td>${job.type} • ${job.location}</td>
            <td>${new Date(job.date).toLocaleDateString()}</td>
            <td><button onclick="deleteJob('${job._id}')" class="delete-btn">Remove</button></td>
        </tr>`;
            });
        }
    } catch (e) { }
}
window.submitJob = async function (e) {
    e.preventDefault();
    const btn = document.getElementById('btnJob');
    btn.innerText = "Posting...";
    try {
        const res = await fetch('/api/admin/add-job', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: document.getElementById('jobTitle').value,
                type: document.getElementById('jobType').value,
                location: document.getElementById('jobLocation').value,
                description: document.getElementById('jobDesc').value
            }), credentials: 'include'
        });
        const result = await res.json();
        if (result.success) {
            alert("✅ " + result.message);
            document.getElementById('addJobForm').reset();
            fetchAdminJobs();
        }
    } catch (err) { alert("Server connection failed"); }
    btn.innerText = "Post Job 🚀";
};
window.deleteJob = async function (id) {
    if (confirm("Are you sure? This job will be removed!")) {
        await fetch(`/api/admin/delete-job/${id}`, { method: 'DELETE', credentials: 'include' });
        fetchAdminJobs();
    }
};
// ==========================================
// 📄 6. HANDOVER CERTIFICATES
// ==========================================
async function generateHandover(e) {
    e.preventDefault();
    const btn = document.getElementById('btnHandover');
    btn.innerText = "Processing...";
    const payload = {
        orderNumber: document.getElementById('hOrder').value,
        clientName: document.getElementById('hClient').value,
        projectName: document.getElementById('hProject').value,
        deliveryDate: document.getElementById('hDelDate').value,
        supportDate: document.getElementById('hSupDate').value,
        liveLink: document.getElementById('hLink').value,
        remarks: document.getElementById('hNotes').value
    };
    try {
        const res = await fetch('/api/admin/generate-handover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
            , credentials: 'include'
        });
        if (res.ok) {
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `VibeSphere_Handover_${payload.orderNumber}.pdf`;
            a.click();
            document.getElementById('secureHandoverForm').reset();
            fetchHandovers();
        } else { alert("Failed to generate PDF. Check auth."); }
    } catch (err) { alert("Server error"); }
    btn.innerText = "📥 Download PDF";
};
window.emailHandover = async function (e) {
    e.preventDefault();
    const payload = {
        orderNumber: document.getElementById('hOrder').value,
        clientName: document.getElementById('hClient').value,
        projectName: document.getElementById('hProject').value,
        deliveryDate: document.getElementById('hDelDate').value,
        supportDate: document.getElementById('hSupDate').value,
        liveLink: document.getElementById('hLink').value,
        remarks: document.getElementById('hNotes').value
    };
    if (!payload.orderNumber || !payload.clientName || !payload.projectName) return alert("⚠️ Please fill Order No, Client Name, and Project Title!");
    if (!confirm(`Send official handover email to the client?`)) return;
    const btn = document.getElementById('btnEmailHandover');
    btn.innerText = "Sending... ⏳";
    try {
        const res = await fetch('/api/admin/email-handover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
            , credentials: 'include'
        });
        const result = await res.json();
        if (result.success) {
            alert("✅ " + result.message);
            document.getElementById('secureHandoverForm').reset();
            fetchHandovers();
        } else { alert("❌ Error: " + result.message); }
    } catch (err) { alert("Server connection failed"); }
    btn.innerText = "📧 Email to Client";
}
window.fetchHandovers = async function () {
    try {
        const res = await fetch('/api/admin/handovers', { credentials: 'include' });
        const data = await res.json();
        const tbody = document.getElementById('certificatesTableBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        if (data.success) {
            const certs = Array.isArray(data.certs) ? data.certs : [];
            if (certs.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:24px;">No certificates generated yet.</td></tr>';
                return;
            }
            tbody.innerHTML = certs.map((c) => `
                <tr>
                    <td>
                        <div style="font-weight:700;color:#0f172a;">${formatAdminDate(c.dateGenerated)}</div>
                        <div style="margin-top:4px;font-size:0.8rem;color:#64748b;">Delivery record</div>
                    </td>
                    <td>
                        <div style="font-weight:800;color:#059669;">${escapeHtml(c.certId || '—')}</div>
                        <div style="margin-top:4px;font-size:0.8rem;color:#64748b;">Verified certificate ID</div>
                    </td>
                    <td>
                        <div style="font-weight:700;color:#0f172a;">${escapeHtml(c.orderNumber || '—')}</div>
                    </td>
                    <td>
                        <div style="font-weight:700;color:#0f172a;">${escapeHtml(c.clientName || 'Unknown Client')}</div>
                        <div style="margin-top:4px;font-size:0.82rem;color:#64748b;">${escapeHtml(c.projectName || 'Untitled Project')}</div>
                    </td>
                    <td>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;">
                            <button onclick="window.open('/api/admin/download-saved-handover/${c._id}')" class="modern-action-btn" title="Download PDF"><i class="ri-download-2-line"></i> PDF</button>
                            <button onclick="reEmailSavedHandover('${c._id}')" class="modern-action-btn" title="Resend to Client"><i class="ri-mail-send-line"></i> Email</button>
                            <button onclick="deleteHandover('${c._id}')" class="modern-action-btn" title="Delete Certificate"><i class="ri-delete-bin-6-line"></i> Delete</button>
                        </div>
                    </td>
                </tr>
            `).join('');
        }
    } catch (e) { }
};
window.deleteHandover = async function (id) {
    if (confirm("Are you sure? QR Code will become FAKE!")) {
        await fetch(`/api/admin/delete-handover/${id}`, { method: 'DELETE', credentials: 'include' });
        fetchHandovers();
    }
};
window.reEmailSavedHandover = async function (id) {
    if (!confirm("Resend this handover certificate to the client's email?")) return;
    try {
        const res = await fetch(`/api/admin/re-email-handover/${id}`, { method: 'POST', credentials: 'include' });
        const result = await res.json();
        if (result.success) alert("✅ " + result.message);
        else alert("❌ Error: " + result.message);
    } catch (e) { alert("Server connection failed"); }
};

// Window Bindings
window.generateHandover = generateHandover;
