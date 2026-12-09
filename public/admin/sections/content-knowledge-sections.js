(function () {
    const SECTION_HTML = {
        "resources-section": "<div id=\"resources-section\" class=\"section\" data-module-mounted=\"true\">\n                <div class=\"premium-section resource-shell\">\n                    <div class=\"section-header\">\n                        <div>\n                            <h2 class=\"section-title\">Resource Management</h2>\n                            <p class=\"section-subtitle\">A cleaner cloud-drive style knowledge base with upload-first actions and richer file cards.</p>\n                        </div>\n                        <div class=\"section-actions\">\n                            <button class=\"section-refresh-btn\" onclick=\"fetchAdminResources()\"><i class=\"ri-refresh-line\"></i> Refresh</button>\n                        </div>\n                    </div>\n\n                    <div class=\"resource-dropzone\" id=\"resourceDropzone\" onclick=\"document.getElementById('resType').value='pdf'; toggleResourceInput(); document.getElementById('resFile').click();\">\n                        <div>\n                            <div style=\"font-size:2rem;margin-bottom:8px;\">☁️</div>\n                            <strong style=\"display:block;font-size:1.05rem;color:var(--text);\">Drag and drop files here to upload</strong>\n                            <p class=\"section-subtitle\" style=\"margin-top:8px;\">Perfect for PDFs, playbooks, reference docs, and shareable links.</p>\n                        </div>\n                    </div>\n\n                    <div class=\"staff-card\" style=\"padding:20px;margin:0;\">\n                        <div class=\"resource-form-grid\">\n                            <div class=\"toolbar-field\" style=\"margin:0;\">\n                                <label>Title</label>\n                                <input type=\"text\" id=\"resTitle\" placeholder=\"e.g. Sales Script v2\">\n                            </div>\n                            <div class=\"toolbar-field\" style=\"margin:0;\">\n                                <label>Type</label>\n                                <select id=\"resType\" onchange=\"toggleResourceInput()\">\n                                    <option value=\"link\">Link</option>\n                                    <option value=\"text\">Text</option>\n                                    <option value=\"pdf\">PDF Upload</option>\n                                </select>\n                            </div>\n                            <div id=\"resContentWrap\" class=\"toolbar-field\" style=\"margin:0;\">\n                                <label>Content / URL</label>\n                                <input type=\"text\" id=\"resContent\" placeholder=\"https://... or paste notes\">\n                            </div>\n                            <div id=\"resFileWrap\" class=\"toolbar-field\" style=\"display:none;margin:0;\">\n                                <label>PDF File</label>\n                                <input type=\"file\" id=\"resFile\" accept=\".pdf\">\n                            </div>\n                            <button onclick=\"addResource()\" class=\"btn-publish\">Add Resource</button>\n                        </div>\n                    </div>\n\n                    <div id=\"resourcesList\" class=\"resource-drive-grid\"></div>\n                </div>\n            </div>",
        "blogs": "<div id=\"blogs\" class=\"section\" data-module-mounted=\"true\">\n                <div class=\"premium-section\">\n                    <div class=\"section-header\">\n                        <div>\n                            <h2 id=\"formTitle\" class=\"section-title\">Write Blog</h2>\n                            <p class=\"section-subtitle\">A clean, distraction-free manual editorial workspace with cover upload and SEO settings.</p>\n                        </div>\n                        <div class=\"section-actions\">\n                            <button type=\"button\" id=\"openAllBlogsLibraryBtn\" class=\"ai-tracker-btn-ghost\" style=\"padding:10px 14px;font-size:0.86rem;\"><i class=\"ri-article-line\" style=\"color:#0ea5e9;\"></i> All Blogs Library ↗</button>\n                            <button type=\"button\" id=\"openAiBlogStudioBtn\" class=\"ai-tracker-btn-ghost\" style=\"padding:10px 16px;font-size:0.86rem;\"><i class=\"ri-robot-2-line\" style=\"color:#4f46e5;\"></i> Open AI Blog Studio &amp; Scheduler ↗</button>\n                        </div>\n                    </div>\n\n                    <div class=\"blog-shell\">\n                        <div class=\"editor-shell\">\n                            <form id=\"blogForm\">\n                                <input type=\"hidden\" id=\"editBlogId\">\n                                <input type=\"hidden\" id=\"bImage\">\n\n                                <div id=\"blogCoverDropzone\" class=\"cover-dropzone\" onclick=\"document.getElementById('blogCoverFile').click()\">\n                                    <img id=\"blogCoverPreviewImg\" referrerpolicy=\"no-referrer\" alt=\"Blog cover preview\" style=\"display:none;position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;\">\n                                    <div class=\"cover-copy\">\n                                        <div style=\"font-size:2rem;margin-bottom:10px;\">🖼️</div>\n                                        <strong id=\"blogCoverStatusTitle\" style=\"display:block;font-size:1.08rem;\">Upload Cover Image</strong>\n                                        <p id=\"blogCoverStatusHint\" style=\"margin:8px 0 0;color:inherit;\">Drag an image here or click to choose a cover. Image URLs still work too.</p>\n                                    </div>\n                                </div>\n                                <input type=\"file\" id=\"blogCoverFile\" accept=\"image/*\" style=\"display:none;\">\n\n                                <input type=\"text\" id=\"bTitle\" class=\"blog-title-input\" placeholder=\"Untitled story\" required onkeyup=\"generateSlug()\">\n\n                                <div class=\"toolbar-field\" style=\"margin-bottom:16px;\">\n                                    <label>Slug</label>\n                                    <input type=\"text\" id=\"bSlug\" readonly style=\"background:#f8fafc;color:#64748b;\">\n                                </div>\n\n                                <div class=\"form-group\" style=\"margin-bottom:0;\">\n                                    <label style=\"margin-bottom:10px;\">Story Content</label>\n                                    <textarea id=\"bContent\" rows=\"15\" placeholder=\"Start writing your next article...\"></textarea>\n                                </div>\n\n                                <div style=\"display:flex;gap:10px;flex-wrap:wrap;margin-top:18px;\">\n                                    <button type=\"submit\" class=\"btn-publish\" id=\"submitBtn\">Save Blog</button>\n                                    <button type=\"button\" class=\"btn-cancel\" id=\"cancelBtn\" onclick=\"resetForm()\" style=\"display:none;\">Cancel</button>\n                                </div>\n                            </form>\n                        </div>\n\n                        <aside class=\"editor-settings\">\n                            <div class=\"settings-block\">\n                                <strong style=\"display:block;font-size:1rem;color:var(--text);margin-bottom:12px;\">Publishing</strong>\n                                <div class=\"toolbar-field\" style=\"margin-bottom:12px;\">\n                                    <label>Status</label>\n                                    <select id=\"bStatus\" required>\n                                        <option value=\"Published\">Published</option>\n                                        <option value=\"Draft\">Draft</option>\n                                    </select>\n                                </div>\n                                <div class=\"toolbar-field\" style=\"margin:0;\">\n                                    <label>Category</label>\n                                    <select id=\"bCategory\" required>\n                                        <option value=\"\">Select Category</option>\n                                        <option value=\"General\">General</option>\n                                        <option value=\"Digital Marketing\">Digital Marketing</option>\n                                        <option value=\"Web Development\">Web Development</option>\n                                        <option value=\"Instagram Growth\">Instagram Growth</option>\n                                        <option value=\"Business Tips\">Business Tips</option>\n                                        <option value=\"Tech News\">Tech News</option>\n                                        <option value=\"College News\">College News</option>\n                                        <option value=\"Education\">Education</option>\n                                        <option value=\"Career Tips\">Career Tips</option>\n                                        <option value=\"__custom__\">+ Custom Category...</option>\n                                    </select>\n                                    <div id=\"bCategoryCustomWrap\" style=\"display:none;margin-top:8px;\">\n                                        <input type=\"text\" id=\"bCategoryCustom\" maxlength=\"40\" placeholder=\"Enter custom category (e.g. College News)\">\n                                    </div>\n                                </div>\n                            </div>\n\n                            <div class=\"settings-block\">\n                                <strong style=\"display:block;font-size:1rem;color:var(--text);margin-bottom:12px;\">Discoverability</strong>\n                                <div class=\"toolbar-field\" style=\"margin-bottom:12px;\">\n                                    <label>Tags</label>\n                                    <input type=\"text\" id=\"bTags\" placeholder=\"SEO, growth, strategy\">\n                                </div>\n                                <div class=\"toolbar-field\" style=\"margin:0;\">\n                                    <label>Cover Image URL</label>\n                                    <input type=\"text\" id=\"bImageProxy\" placeholder=\"Paste image link here...\">\n                                </div>\n                            </div>\n\n                            <div class=\"settings-block\">\n                                <strong style=\"display:block;font-size:1rem;color:var(--text);margin-bottom:12px;\">SEO Settings</strong>\n                                <div class=\"toolbar-field\" style=\"margin-bottom:12px;\">\n                                    <label>Meta Title</label>\n                                    <input type=\"text\" id=\"bMetaTitle\" maxlength=\"60\" placeholder=\"SEO optimized title for Google...\">\n                                </div>\n                                <div class=\"toolbar-field\" style=\"margin:0;\">\n                                    <label>Meta Description</label>\n                                    <textarea id=\"bMetaDesc\" rows=\"4\" maxlength=\"160\" placeholder=\"Write a short, catchy description for search results...\"></textarea>\n                                </div>\n                            </div>\n\n                            <div class=\"settings-block\">\n                                <strong style=\"display:block;font-size:1rem;color:var(--text);margin-bottom:12px;\">Bottom CTA Box</strong>\n                                <div class=\"toolbar-field\" style=\"margin-bottom:12px;\">\n                                    <label>CTA Mode</label>\n                                    <select id=\"bCtaMode\">\n                                        <option value=\"auto\">✨ Smart Auto (Matches Category &amp; Topic)</option>\n                                        <option value=\"custom\">✏️ Custom CTA for This Blog</option>\n                                        <option value=\"none\">🚫 Hide CTA Box</option>\n                                    </select>\n                                </div>\n                                <div id=\"bCtaCustomWrap\" style=\"display:none;flex-direction:column;gap:10px;\">\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Badge</label>\n                                        <input type=\"text\" id=\"bCtaBadge\" maxlength=\"80\" placeholder=\"e.g. 🎓 Exam & Campus Alerts\">\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Headline</label>\n                                        <input type=\"text\" id=\"bCtaHeading\" maxlength=\"140\" placeholder=\"e.g. Stay Updated on CCSU Notices\">\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Description</label>\n                                        <textarea id=\"bCtaBody\" rows=\"2\" maxlength=\"260\" placeholder=\"Short helpful message for readers...\"></textarea>\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Button Text</label>\n                                        <input type=\"text\" id=\"bCtaBtnLabel\" maxlength=\"60\" placeholder=\"e.g. More College News →\">\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Button Link (URL / Path)</label>\n                                        <input type=\"text\" id=\"bCtaBtnHref\" maxlength=\"260\" placeholder=\"/blog?category=College%20News\">\n                                    </div>\n                                    <label style=\"display:inline-flex;align-items:center;gap:8px;font-size:0.8rem;font-weight:600;color:var(--muted);cursor:pointer;margin:0;text-transform:none;letter-spacing:0;\">\n                                        <input type=\"checkbox\" id=\"bCtaShowWa\" checked style=\"width:16px;height:16px;min-height:16px;\"> Show WhatsApp Button\n                                    </label>\n                                </div>\n                            </div>\n                        </aside>\n                    </div>\n                </div>\n            </div>",
        "all-blogs-section": "<div id=\"all-blogs-section\" class=\"section\" data-module-mounted=\"true\">\n                <div class=\"premium-section\">\n                    <div class=\"section-header\">\n                        <div>\n                            <h2 class=\"section-title\">All Blogs Library</h2>\n                            <p class=\"section-subtitle\">Browse, search, filter, preview, edit, and track exact publish date &amp; time of every blog.</p>\n                        </div>\n                        <div class=\"section-actions\" style=\"display:flex;gap:8px;flex-wrap:wrap;\">\n                            <button type=\"button\" id=\"allBlogsNewBtn\" class=\"btn-publish\" style=\"padding:10px 16px;font-size:0.86rem;display:inline-flex;align-items:center;gap:6px;\"><i class=\"ri-add-line\"></i> Write New Blog</button>\n                            <button type=\"button\" id=\"allBlogsAiStudioBtn\" class=\"ai-tracker-btn-ghost\" style=\"padding:10px 14px;font-size:0.86rem;\"><i class=\"ri-robot-2-line\" style=\"color:#4f46e5;\"></i> AI Studio</button>\n                            <button type=\"button\" onclick=\"fetchBlogs()\" class=\"section-refresh-btn\"><i class=\"ri-refresh-line\"></i> Refresh</button>\n                        </div>\n                    </div>\n\n                    <div class=\"ai-tracker-kpis\" style=\"margin-bottom:18px;\">\n                        <div class=\"ai-tracker-kpi\">\n                            <div class=\"ai-tracker-kpi-label\">Total Blogs</div>\n                            <div id=\"allBlogsTotalVal\" class=\"ai-tracker-kpi-val\">0</div>\n                            <div class=\"ai-tracker-kpi-sub\">All saved posts</div>\n                        </div>\n                        <div class=\"ai-tracker-kpi\">\n                            <div class=\"ai-tracker-kpi-label\">Published Live</div>\n                            <div id=\"allBlogsPubVal\" class=\"ai-tracker-kpi-val\">0</div>\n                            <div class=\"ai-tracker-kpi-sub\">Visible on site</div>\n                        </div>\n                        <div class=\"ai-tracker-kpi\">\n                            <div class=\"ai-tracker-kpi-label\">Drafts</div>\n                            <div id=\"allBlogsDraftVal\" class=\"ai-tracker-kpi-val\">0</div>\n                            <div class=\"ai-tracker-kpi-sub\">Unpublished drafts</div>\n                        </div>\n                        <div class=\"ai-tracker-kpi\">\n                            <div class=\"ai-tracker-kpi-label\">Latest Post</div>\n                            <div id=\"allBlogsLatestVal\" class=\"ai-tracker-kpi-val\" style=\"font-size:0.9rem;\">—</div>\n                            <div id=\"allBlogsCatVal\" class=\"ai-tracker-kpi-sub\">0 Categories</div>\n                        </div>\n                    </div>\n\n                    <div class=\"modern-table-shell\">\n                        <div class=\"blog-library-toolbar\">\n                            <div class=\"blog-library-controls\">\n                                <input type=\"text\" id=\"allBlogsSearch\" placeholder=\"Search title, slug, category, or tags...\" style=\"flex:1;min-width:210px;\">\n                                <select id=\"allBlogsCategoryFilter\">\n                                    <option value=\"all\">All Categories</option>\n                                </select>\n                                <select id=\"allBlogsSort\">\n                                    <option value=\"newest\">Newest First</option>\n                                    <option value=\"oldest\">Oldest First</option>\n                                    <option value=\"title\">Title (A–Z)</option>\n                                    <option value=\"views\">Most Viewed</option>\n                                </select>\n                            </div>\n                            <div style=\"display:flex;align-items:center;gap:8px;flex-wrap:wrap;\">\n                                <div class=\"ai-tracker-filters\">\n                                    <button type=\"button\" class=\"ai-tracker-filter-btn active\" data-blog-status-filter=\"all\">All</button>\n                                    <button type=\"button\" class=\"ai-tracker-filter-btn\" data-blog-status-filter=\"Published\">Published</button>\n                                    <button type=\"button\" class=\"ai-tracker-filter-btn\" data-blog-status-filter=\"Draft\">Drafts</button>\n                                </div>\n                                <button type=\"button\" id=\"allBlogsViewToggleBtn\" class=\"ai-tracker-btn-ghost\" title=\"Toggle Grid / List View\"><i class=\"ri-list-check-2\"></i> List View</button>\n                            </div>\n                        </div>\n                        <div id=\"allBlogsBulkBar\" class=\"blog-bulk-bar\" style=\"display:none;\">\n                            <div style=\"display:flex;align-items:center;gap:10px;flex-wrap:wrap;\">\n                                <label style=\"display:inline-flex;align-items:center;gap:6px;font-size:0.82rem;font-weight:700;color:#1e1b4b;cursor:pointer;margin:0;\">\n                                    <input type=\"checkbox\" id=\"allBlogsSelectAll\" style=\"width:16px;height:16px;min-height:16px;accent-color:#4f46e5;\"> Select All Visible\n                                </label>\n                                <span id=\"allBlogsSelectedCount\" class=\"modern-status-badge completed\">0 Selected</span>\n                            </div>\n                            <div style=\"display:flex;align-items:center;gap:8px;flex-wrap:wrap;\">\n                                <button type=\"button\" class=\"ai-tracker-btn-ghost\" data-bulk-blog-action=\"publish\" style=\"min-height:34px;padding:6px 10px;\">✅ Publish</button>\n                                <button type=\"button\" class=\"ai-tracker-btn-ghost\" data-bulk-blog-action=\"draft\" style=\"min-height:34px;padding:6px 10px;\">📝 Move to Draft</button>\n                                <select id=\"allBlogsBulkCatSelect\" style=\"background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:5px 10px;font-size:0.78rem;min-height:34px;\">\n                                    <option value=\"Digital Marketing\">Digital Marketing</option>\n                                    <option value=\"Web Development\">Web Development</option>\n                                    <option value=\"Instagram Growth\">Instagram Growth</option>\n                                    <option value=\"Business Tips\">Business Tips</option>\n                                    <option value=\"Tech News\">Tech News</option>\n                                    <option value=\"College News\">College News</option>\n                                    <option value=\"Education\">Education</option>\n                                    <option value=\"Career Tips\">Career Tips</option>\n                                    <option value=\"General\">General</option>\n                                    <option value=\"__custom__\">+ Custom Category...</option>\n                                </select>\n                                <button type=\"button\" class=\"ai-tracker-btn-ghost\" data-bulk-blog-action=\"category\" style=\"min-height:34px;padding:6px 10px;\">Move Cat</button>\n                                <button type=\"button\" class=\"ai-tracker-btn-ghost\" data-bulk-blog-action=\"delete\" style=\"min-height:34px;padding:6px 10px;color:#dc2626;border-color:#fecaca;\">🗑️ Delete</button>\n                            </div>\n                        </div>\n                        <div style=\"display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 24px 0;\">\n                            <div id=\"allBlogsResultMeta\" style=\"font-size:0.8rem;color:#64748b;font-weight:600;\"></div>\n                            <label style=\"display:inline-flex;align-items:center;gap:6px;font-size:0.78rem;font-weight:700;color:#475569;cursor:pointer;margin:0;\">\n                                <input type=\"checkbox\" id=\"allBlogsQuickSelectToggle\" style=\"width:15px;height:15px;min-height:15px;accent-color:#4f46e5;\"> Bulk Select Mode\n                            </label>\n                        </div>\n                        <div id=\"blogsTable\" class=\"record-card-grid\"></div>\n                    </div>\n                </div>\n            </div>",
        "ai-blogs-section": "<div id=\"ai-blogs-section\" class=\"section\" data-module-mounted=\"true\">\n                <div class=\"premium-section\">\n                    <div class=\"section-header\">\n                        <div>\n                            <h2 class=\"section-title\">AI Blog Studio &amp; Scheduler</h2>\n                            <p class=\"section-subtitle\">Cross-AI editorial writer, multi-category auto-scheduler, smart topic queue, and live execution trace.</p>\n                        </div>\n                        <div class=\"section-actions\">\n                            <button type=\"button\" id=\"openManualWriteBlogBtn\" class=\"ai-tracker-btn-ghost\" style=\"padding:10px 16px;font-size:0.86rem;\"><i class=\"ri-quill-pen-line\"></i> Open Manual Write Blog ↗</button>\n                        </div>\n                    </div>\n\n                    <div id=\"aiSchedulerStrip\" class=\"ai-scheduler-strip\">\n                        <div class=\"ai-scheduler-strip-main\">\n                            <div class=\"ai-scheduler-strip-title\">\n                                <strong><i class=\"ri-sparkling-2-fill\" style=\"color:#a5b4fc;margin-right:6px;\"></i>Auto-Pilot Command Center</strong>\n                                <span id=\"aiStripStatusPill\" class=\"modern-status-badge draft\">Scheduler: Off</span>\n                                <span id=\"aiStripBusyPill\" class=\"modern-status-badge pending\" style=\"display:none;\">⏳ Generating Now...</span>\n                            </div>\n                            <div class=\"ai-scheduler-strip-meta\">\n                                <span class=\"ai-strip-chip\"><i class=\"ri-timer-line\"></i> Next: <strong id=\"aiStripCountdown\">Loading...</strong></span>\n                                <span class=\"ai-strip-chip\"><i class=\"ri-stack-line\"></i> Queue: <strong id=\"aiStripQueue\">0 topics</strong></span>\n                                <span class=\"ai-strip-chip\"><i class=\"ri-history-line\"></i> Last: <strong id=\"aiStripLastRun\">Never</strong></span>\n                            </div>\n                        </div>\n                        <div class=\"ai-scheduler-strip-actions\">\n                            <button type=\"button\" id=\"aiStripOpenTrackerBtn\" class=\"ai-strip-btn\"><i class=\"ri-bar-chart-box-line\"></i> AI History &amp; Logs</button>\n                            <button type=\"button\" id=\"aiStripToggleBtn\" class=\"ai-strip-btn\"><i class=\"ri-play-circle-line\"></i> Enable</button>\n                            <button type=\"button\" id=\"aiStripRunNowBtn\" class=\"ai-strip-btn primary\"><i class=\"ri-flashlight-line\"></i> Run Next Now</button>\n                        </div>\n                    </div>\n\n                    <div id=\"aiBlogPanel\" class=\"ai-blog-panel\" style=\"display:block;\">\n                        <div class=\"ai-blog-panel-head\">\n                            <div>\n                                <div style=\"display:flex;align-items:center;gap:10px;flex-wrap:wrap;\">\n                                    <strong style=\"font-size:1.08rem;color:#0f172a;display:inline-flex;align-items:center;gap:8px;\"><i class=\"ri-robot-2-line\" style=\"color:#4f46e5;\"></i> Multi-AI Editorial Pipeline</strong>\n                                    <span id=\"aiSchedulerStatusPill\" class=\"modern-status-badge draft\">Scheduler: Off</span>\n                                </div>\n                                <p style=\"margin:4px 0 0;font-size:0.84rem;color:#64748b;\">Research + Clean Photo Guard &rarr; Writer AI &rarr; Cross-AI Fact-Checker &amp; SEO Verifier.</p>\n                                <div id=\"aiResearchStatusBar\" class=\"ai-api-pill-row\"><span class=\"ai-api-pill\">🌐 Checking Live Research APIs...</span></div>\n                            </div>\n                            <div class=\"ai-blog-tabs\">\n                                <button type=\"button\" class=\"ai-blog-tab-btn active\" data-ai-tab=\"instant\">⚡ Instant AI Writer</button>\n                                <button type=\"button\" class=\"ai-blog-tab-btn\" data-ai-tab=\"schedule\">⏱️ Schedule &amp; Queue</button>\n                                <button type=\"button\" class=\"ai-blog-tab-btn\" data-ai-tab=\"tracker\">📊 AI History &amp; Tracker</button>\n                            </div>\n                        </div>\n\n                        <div id=\"aiTabInstant\">\n                            <div class=\"ai-studio-card\">\n                                <div class=\"ai-studio-card-title\">\n                                    <span>🎯 Topic &amp; Editorial Setup</span>\n                                    <span style=\"font-size:0.75rem;color:#64748b;font-weight:600;\">Leave topic blank for AI to invent a trending topic</span>\n                                </div>\n                                <div class=\"ai-blog-grid\">\n                                    <div class=\"toolbar-field\" style=\"margin:0;grid-column:1 / -1;\">\n                                        <label>Blog Topic</label>\n                                        <input type=\"text\" id=\"aiBlogTopic\" placeholder=\"e.g. Instagram Reels Algorithm Tips for 2026 or College A vs College B Honest Review...\">\n                                        <div id=\"aiTopicDupWarning\" class=\"ai-dup-warning\"></div>\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Category</label>\n                                        <select id=\"aiBlogCategory\">\n                                            <option value=\"Auto\">✨ Auto (Match Topic)</option>\n                                            <option value=\"Digital Marketing\">Digital Marketing</option>\n                                            <option value=\"Web Development\">Web Development</option>\n                                            <option value=\"Instagram Growth\">Instagram Growth</option>\n                                            <option value=\"Business Tips\">Business Tips</option>\n                                            <option value=\"Tech News\">Tech News</option>\n                                            <option value=\"College News\">College News</option>\n                                            <option value=\"Education\">Education</option>\n                                            <option value=\"Career Tips\">Career Tips</option>\n                                            <option value=\"General\">General</option>\n                                            <option value=\"__custom__\">+ Custom Category...</option>\n                                        </select>\n                                        <div id=\"aiBlogCustomCategoryWrap\" style=\"display:none;margin-top:8px;\">\n                                            <input type=\"text\" id=\"aiBlogCustomCategory\" maxlength=\"40\" placeholder=\"Enter custom category (e.g. College News)\">\n                                        </div>\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Publish Status</label>\n                                        <select id=\"aiBlogStatus\">\n                                            <option value=\"Published\">Published (Go Live)</option>\n                                            <option value=\"Draft\">Save as Draft</option>\n                                        </select>\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Blog Length (Size)</label>\n                                        <select id=\"aiBlogLength\">\n                                            <option value=\"short\">Short (~450–600 words)</option>\n                                            <option value=\"medium\" selected>Medium (~800–1100 words)</option>\n                                            <option value=\"long\">Long / In-Depth (~1400–1800 words)</option>\n                                            <option value=\"comprehensive\">Mega Guide (~2200–2800 words)</option>\n                                            <option value=\"custom\">Custom Word Count...</option>\n                                        </select>\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>In-Body Photos (Clean No-Poster)</label>\n                                        <select id=\"aiBlogInlineImageCount\">\n                                            <option value=\"0\">0 Photos (Cover Only)</option>\n                                            <option value=\"1\">1 Photo inside blog</option>\n                                            <option value=\"2\" selected>2 Photos inside blog (Recommended)</option>\n                                            <option value=\"3\">3 Photos inside blog</option>\n                                            <option value=\"4\">4 Photos inside blog</option>\n                                            <option value=\"5\">5 Photos inside blog</option>\n                                        </select>\n                                    </div>\n                                    <div id=\"aiBlogCustomWordsWrap\" class=\"toolbar-field\" style=\"margin:0;display:none;grid-column:1 / -1;\">\n                                        <label>Custom Words (250–4000)</label>\n                                        <input type=\"number\" id=\"aiBlogCustomWords\" min=\"250\" max=\"4000\" step=\"50\" value=\"1200\">\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Extra Instructions / Keywords (Optional)</label>\n                                        <input type=\"text\" id=\"aiBlogNotes\" placeholder=\"e.g. Hinglish-friendly tone, include comparison table or checklist...\">\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Custom Cover Image URL (Optional — auto-picked if blank)</label>\n                                        <input type=\"text\" id=\"aiBlogCustomImage\" placeholder=\"Paste ImgBB or direct image URL...\">\n                                    </div>\n                                </div>\n                            </div>\n\n                            <div class=\"ai-studio-card\" style=\"margin-bottom:14px;\">\n                                <div class=\"ai-studio-card-title\">\n                                    <span>🎛️ Pipeline &amp; Publishing Controls</span>\n                                </div>\n                                <div class=\"ai-blog-grid\">\n                                    <label class=\"ai-switch-card\" for=\"aiBlogUseLiveResearch\">\n                                        <div>\n                                            <div style=\"font-size:0.86rem;font-weight:700;color:#0f172a;\">Live Web, Reddit &amp; Clean Photos</div>\n                                            <div style=\"font-size:0.75rem;color:#64748b;margin-top:2px;\">Fetches real reviews, facts &amp; Vision-verified unique images.</div>\n                                        </div>\n                                        <span class=\"ai-switch\">\n                                            <input type=\"checkbox\" id=\"aiBlogUseLiveResearch\" checked>\n                                            <span class=\"ai-switch-slider\"></span>\n                                        </span>\n                                    </label>\n                                    <label class=\"ai-switch-card\" for=\"aiBlogMirrorImages\" style=\"grid-column:1 / -1;\">\n                                        <div>\n                                            <div style=\"font-size:0.86rem;font-weight:700;color:#0f172a;\">Mirror Photos to Permanent CDN (Cloudinary / ImgBB)</div>\n                                            <div style=\"font-size:0.75rem;color:#64748b;margin-top:2px;\">Downloads external cover &amp; inline images to your host so links never expire or break.</div>\n                                        </div>\n                                        <span class=\"ai-switch\">\n                                            <input type=\"checkbox\" id=\"aiBlogMirrorImages\" checked>\n                                            <span class=\"ai-switch-slider\"></span>\n                                        </span>\n                                    </label>\n                                    <label class=\"ai-switch-card\" for=\"aiBlogAutoPublish\">\n                                        <div>\n                                            <div style=\"font-size:0.86rem;font-weight:700;color:#0f172a;\">Auto-Post After Verification</div>\n                                            <div style=\"font-size:0.75rem;color:#64748b;margin-top:2px;\">Turn off to load the AI draft into Write Blog editor first.</div>\n                                        </div>\n                                        <span class=\"ai-switch\">\n                                            <input type=\"checkbox\" id=\"aiBlogAutoPublish\" checked>\n                                            <span class=\"ai-switch-slider\"></span>\n                                        </span>\n                                    </label>\n                                </div>\n                            </div>\n\n                            <div class=\"ai-launch-bar\">\n                                <div style=\"font-size:0.82rem;color:#475569;\">\n                                    <strong style=\"color:#1e1b4b;\">Ready to run:</strong> Live progress bar &amp; instant Cancel available once started.\n                                </div>\n                                <button type=\"button\" id=\"aiBlogGenerateBtn\" class=\"btn-publish\" style=\"display:inline-flex;align-items:center;gap:8px;padding:12px 24px;\"><i class=\"ri-magic-line\"></i> Create Blog via AI</button>\n                            </div>\n\n                            <div id=\"aiBlogLiveProgressBox\" class=\"ai-live-progress-card\" style=\"display:none;\"></div>\n                            <div id=\"aiBlogLiveResult\" class=\"ai-blog-status-box\" style=\"display:none;\"></div>\n                        </div>\n\n                        <div id=\"aiTabSchedule\" style=\"display:none;\">\n                            <div class=\"ai-studio-card\">\n                                <div class=\"ai-studio-card-title\">\n                                    <span>⏱️ Automation Status, Cadence &amp; IST Window</span>\n                                </div>\n                                <div class=\"ai-blog-grid\">\n                                    <div style=\"grid-column:1 / -1;\">\n                                        <label class=\"ai-switch-card\" for=\"aiScheduleEnabled\">\n                                            <div>\n                                                <div style=\"font-size:0.9rem;font-weight:800;color:#0f172a;\">Enable Automatic Scheduled Blog Posting</div>\n                                                <div style=\"font-size:0.76rem;color:#64748b;margin-top:2px;\">Server automatically generates, cross-AI verifies, and posts fresh blogs across your selected categories.</div>\n                                            </div>\n                                            <span class=\"ai-switch\">\n                                                <input type=\"checkbox\" id=\"aiScheduleEnabled\">\n                                                <span class=\"ai-switch-slider\"></span>\n                                            </span>\n                                        </label>\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Upload Timing (Interval)</label>\n                                        <select id=\"aiScheduleInterval\">\n                                            <option value=\"30\">Every 30 Minutes</option>\n                                            <option value=\"60\">Every 1 Hour</option>\n                                            <option value=\"180\">Every 3 Hours</option>\n                                            <option value=\"360\">Every 6 Hours</option>\n                                            <option value=\"720\">Every 12 Hours</option>\n                                            <option value=\"1440\" selected>Every 24 Hours (Daily)</option>\n                                            <option value=\"2880\">Every 48 Hours (2 Days)</option>\n                                            <option value=\"10080\">Every 7 Days (Weekly)</option>\n                                            <option value=\"custom\">Custom Minutes...</option>\n                                        </select>\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Next Run Date &amp; Time (Optional Override)</label>\n                                        <input type=\"datetime-local\" id=\"aiScheduleNextRunInput\">\n                                    </div>\n\n                                    <div id=\"aiScheduleCustomWrap\" class=\"toolbar-field\" style=\"margin:0;display:none;grid-column:1 / -1;\">\n                                        <label>Custom Interval (Minutes, min 15)</label>\n                                        <input type=\"number\" id=\"aiScheduleCustomMinutes\" min=\"15\" max=\"10080\" value=\"60\">\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;grid-column:1 / -1;\">\n                                        <div class=\"ai-window-box\">\n                                            <label style=\"display:inline-flex;align-items:center;gap:12px;margin:0;cursor:pointer;text-transform:none;letter-spacing:0;\">\n                                                <span class=\"ai-switch\">\n                                                    <input type=\"checkbox\" id=\"aiScheduleWindowEnabled\">\n                                                    <span class=\"ai-switch-slider\"></span>\n                                                </span>\n                                                <span style=\"font-size:0.85rem;color:#0f172a;font-weight:700;\">Active Posting Hours Only (IST)</span>\n                                            </label>\n                                            <div style=\"display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.82rem;color:#475569;\">\n                                                <span>Between</span>\n                                                <select id=\"aiScheduleStartHour\" style=\"width:auto;min-width:104px;\">\n                                                    <option value=\"6\">06:00 AM</option><option value=\"7\">07:00 AM</option><option value=\"8\">08:00 AM</option>\n                                                    <option value=\"9\" selected>09:00 AM</option><option value=\"10\">10:00 AM</option><option value=\"11\">11:00 AM</option>\n                                                    <option value=\"12\">12:00 PM</option>\n                                                </select>\n                                                <span>and</span>\n                                                <select id=\"aiScheduleEndHour\" style=\"width:auto;min-width:104px;\">\n                                                    <option value=\"18\">06:00 PM</option><option value=\"19\">07:00 PM</option><option value=\"20\">08:00 PM</option>\n                                                    <option value=\"21\">09:00 PM</option><option value=\"22\" selected>10:00 PM</option><option value=\"23\">11:00 PM</option>\n                                                </select>\n                                            </div>\n                                        </div>\n                                    </div>\n                                </div>\n                            </div>\n\n                            <div class=\"ai-studio-card\">\n                                <div class=\"ai-studio-card-title\">\n                                    <span>📚 Categories, Writing Style &amp; Media Rules</span>\n                                </div>\n                                <div class=\"ai-blog-grid\">\n                                    <div class=\"toolbar-field\" style=\"margin:0;grid-column:1 / -1;\">\n                                        <div style=\"display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;\">\n                                            <label style=\"margin:0;\">Target Categories (Select 1 or Multiple — Auto-Rotates!)</label>\n                                            <button type=\"button\" id=\"aiScheduleSelectAllCatsBtn\" class=\"ai-tracker-btn-ghost\" style=\"padding:4px 10px;font-size:0.74rem;min-height:28px;\">Select All</button>\n                                        </div>\n                                        <div id=\"aiScheduleCategoryChips\" class=\"ai-cat-chip-grid\">\n                                            <label class=\"ai-cat-chip selected\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"Digital Marketing\" checked> Digital Marketing</label>\n                                            <label class=\"ai-cat-chip\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"Web Development\"> Web Development</label>\n                                            <label class=\"ai-cat-chip\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"Instagram Growth\"> Instagram Growth</label>\n                                            <label class=\"ai-cat-chip\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"Business Tips\"> Business Tips</label>\n                                            <label class=\"ai-cat-chip\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"Tech News\"> Tech News</label>\n                                            <label class=\"ai-cat-chip\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"College News\"> College News</label>\n                                            <label class=\"ai-cat-chip\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"Education\"> Education</label>\n                                            <label class=\"ai-cat-chip\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"Career Tips\"> Career Tips</label>\n                                            <label class=\"ai-cat-chip\"><input type=\"checkbox\" name=\"aiSchedCat\" value=\"General\"> General</label>\n                                        </div>\n                                        <div style=\"display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap;\">\n                                            <input type=\"text\" id=\"aiScheduleNewCatInput\" maxlength=\"40\" placeholder=\"Add custom category (e.g. Exam Updates)\" style=\"flex:1;min-width:190px;max-width:300px;\">\n                                            <button type=\"button\" id=\"aiScheduleAddCatBtn\" class=\"ai-tracker-btn-ghost\" style=\"padding:6px 12px;font-size:0.78rem;min-height:34px;\">+ Add Category</button>\n                                        </div>\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Category Rotation Mode</label>\n                                        <select id=\"aiScheduleRotationMode\">\n                                            <option value=\"round_robin\" selected>Rotate Evenly (Round-Robin)</option>\n                                            <option value=\"auto_match\">Smart Auto-Match per Topic</option>\n                                            <option value=\"random\">Random Mix from Selected</option>\n                                        </select>\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Scheduled Post Status</label>\n                                        <select id=\"aiScheduleStatus\">\n                                            <option value=\"Published\">Published (Auto-Live)</option>\n                                            <option value=\"Draft\">Draft (Review First)</option>\n                                        </select>\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Default Blog Length</label>\n                                        <select id=\"aiScheduleLength\">\n                                            <option value=\"short\">Short (~450–600 words)</option>\n                                            <option value=\"medium\" selected>Medium (~800–1100 words)</option>\n                                            <option value=\"long\">Long / In-Depth (~1400–1800 words)</option>\n                                            <option value=\"comprehensive\">Mega Guide (~2200–2800 words)</option>\n                                            <option value=\"custom\">Custom Word Count...</option>\n                                        </select>\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Writing Tone &amp; Audience Style</label>\n                                        <select id=\"aiScheduleTone\">\n                                            <option value=\"editorial\" selected>Editorial &amp; Analytical (Pro SEO)</option>\n                                            <option value=\"conversational\">Friendly &amp; Conversational</option>\n                                            <option value=\"hinglish_friendly\">Indian Audience (Clear &amp; Relatable)</option>\n                                            <option value=\"news_brief\">Crisp News &amp; Takeaways</option>\n                                        </select>\n                                    </div>\n\n                                    <div id=\"aiScheduleCustomWordsWrap\" class=\"toolbar-field\" style=\"margin:0;display:none;grid-column:1 / -1;\">\n                                        <label>Custom Words (250–4000)</label>\n                                        <input type=\"number\" id=\"aiScheduleCustomWords\" min=\"250\" max=\"4000\" step=\"50\" value=\"1200\">\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label>Default In-Body Photos (Clean No-Poster)</label>\n                                        <select id=\"aiScheduleInlineImageCount\">\n                                            <option value=\"0\">0 Photos (Cover Only)</option>\n                                            <option value=\"1\">1 Photo inside blog</option>\n                                            <option value=\"2\" selected>2 Photos inside blog</option>\n                                            <option value=\"3\">3 Photos inside blog</option>\n                                            <option value=\"4\">4 Photos inside blog</option>\n                                            <option value=\"5\">5 Photos inside blog</option>\n                                        </select>\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;display:flex;align-items:flex-end;\">\n                                        <label class=\"ai-switch-card\" for=\"aiScheduleLiveResearch\" style=\"width:100%;padding:9px 13px;\">\n                                            <span style=\"font-size:0.84rem;color:#0f172a;font-weight:700;text-transform:none;letter-spacing:0;\">Live Web, Reddit &amp; Clean Photos</span>\n                                            <span class=\"ai-switch\">\n                                                <input type=\"checkbox\" id=\"aiScheduleLiveResearch\" checked>\n                                                <span class=\"ai-switch-slider\"></span>\n                                            </span>\n                                        </label>\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label class=\"ai-switch-card\" for=\"aiScheduleMirrorImages\" style=\"width:100%;padding:10px 13px;\">\n                                            <span style=\"font-size:0.84rem;color:#0f172a;font-weight:700;text-transform:none;letter-spacing:0;\">Mirror Photos to Cloudinary/ImgBB</span>\n                                            <span class=\"ai-switch\">\n                                                <input type=\"checkbox\" id=\"aiScheduleMirrorImages\" checked>\n                                                <span class=\"ai-switch-slider\"></span>\n                                            </span>\n                                        </label>\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;\">\n                                        <label class=\"ai-switch-card\" for=\"aiScheduleWaAlerts\" style=\"width:100%;padding:10px 13px;\">\n                                            <span style=\"font-size:0.84rem;color:#0f172a;font-weight:700;text-transform:none;letter-spacing:0;\">📲 WhatsApp Alerts on Auto-Post</span>\n                                            <span class=\"ai-switch\">\n                                                <input type=\"checkbox\" id=\"aiScheduleWaAlerts\">\n                                                <span class=\"ai-switch-slider\"></span>\n                                            </span>\n                                        </label>\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;grid-column:1 / -1;\">\n                                        <label>WhatsApp Alert Number (Optional — uses .env ADMIN_WHATSAPP_NUMBER if blank)</label>\n                                        <input type=\"text\" id=\"aiScheduleWaNumber\" placeholder=\"e.g. 918302485826 (leave blank to use default .env admin number)\">\n                                    </div>\n                                    <div class=\"toolbar-field\" style=\"margin:0;grid-column:1 / -1;\">\n                                        <label>Default Niche / Topic Theme</label>\n                                        <input type=\"text\" id=\"aiScheduleNiche\" placeholder=\"Digital Marketing, SEO, Social Media Growth, Web Development, College Reviews...\">\n                                    </div>\n\n                                    <div class=\"toolbar-field\" style=\"margin:0;grid-column:1 / -1;\">\n                                        <label>Default Extra Instructions / Keywords for Scheduled Posts (Optional)</label>\n                                        <input type=\"text\" id=\"aiScheduleNotes\" placeholder=\"e.g. Include pros/cons table for vs topics, practical checklist, actionable Indian examples...\">\n                                    </div>\n                                </div>\n                            </div>\n\n                            <div class=\"ai-studio-card\">\n                                <div class=\"ai-studio-card-title\">\n                                    <span>🧠 Smart Topic Queue (Optional — Auto-picks fresh trends when empty)</span>\n                                    <span id=\"aiQueueCountBadge\" class=\"modern-status-badge draft\">0 Topics Queued</span>\n                                </div>\n                                <div class=\"ai-queue-builder\" style=\"border:none;padding:0;background:transparent;\">\n                                    <div class=\"ai-queue-quick-row\">\n                                        <input type=\"text\" id=\"aiQueueQuickTopic\" placeholder=\"Type a new blog topic to add to queue...\" style=\"background:#fff;border:1.5px solid #cbd5e1;border-radius:12px;padding:10px 13px;font-size:0.9rem;\">\n                                        <select id=\"aiQueueQuickCategory\" style=\"background:#fff;border:1.5px solid #cbd5e1;border-radius:12px;padding:10px 12px;font-size:0.88rem;\">\n                                            <option value=\"\">Auto-Rotate Category</option>\n                                            <option value=\"Auto\">Auto (Match Topic)</option>\n                                            <option value=\"Digital Marketing\">Digital Marketing</option>\n                                            <option value=\"Web Development\">Web Development</option>\n                                            <option value=\"Instagram Growth\">Instagram Growth</option>\n                                            <option value=\"Business Tips\">Business Tips</option>\n                                            <option value=\"Tech News\">Tech News</option>\n                                            <option value=\"College News\">College News</option>\n                                            <option value=\"Education\">Education</option>\n                                            <option value=\"Career Tips\">Career Tips</option>\n                                            <option value=\"General\">General</option>\n                                            <option value=\"__custom__\">+ Custom...</option>\n                                        </select>\n                                        <button type=\"button\" id=\"aiQueueQuickAddBtn\" class=\"ai-tracker-btn-ghost\" style=\"min-height:44px;\"><i class=\"ri-add-line\"></i> Add Topic</button>\n                                    </div>\n                                    <textarea id=\"aiScheduleQueue\" rows=\"5\" placeholder=\"Instagram Reels Growth Tips 2026&#10;Tech News | Best AI Coding Tools Compared&#10;General | College A vs College B Honest Review\" style=\"width:100%;box-sizing:border-box;background:#fff;border:1.5px solid #cbd5e1;border-radius:12px;padding:11px 13px;font-size:0.9rem;line-height:1.5;\"></textarea>\n                                    <div class=\"ai-queue-actions-bar\">\n                                        <div style=\"display:flex;gap:8px;flex-wrap:wrap;\">\n                                            <button type=\"button\" id=\"aiSuggestTopicsBtn\" class=\"ai-tracker-btn-ghost\" style=\"border-color:#a5b4fc;color:#4338ca;background:#eef2ff;\"><i class=\"ri-sparkling-line\"></i> AI Suggest 6 Topics</button>\n                                            <button type=\"button\" id=\"aiShuffleQueueBtn\" class=\"ai-tracker-btn-ghost\"><i class=\"ri-shuffle-line\"></i> Shuffle</button>\n                                            <button type=\"button\" id=\"aiClearQueueBtn\" class=\"ai-tracker-btn-ghost\" style=\"color:#dc2626;border-color:#fecaca;\"><i class=\"ri-delete-bin-line\"></i> Clear</button>\n                                        </div>\n                                        <small style=\"color:#64748b;\">Tip: Prefix any line with <code>Category | Topic</code> to override category.</small>\n                                    </div>\n                                    <div id=\"aiSuggestTopicsBox\" class=\"ai-suggest-box\" style=\"display:none;\"></div>\n                                </div>\n                            </div>\n\n                            <div class=\"ai-launch-bar\" style=\"margin-bottom:16px;\">\n                                <div id=\"aiScheduleMetaInfo\" style=\"font-size:0.82rem;color:#475569;\">Next run: Not scheduled</div>\n                                <button type=\"button\" id=\"aiScheduleSaveBtn\" class=\"btn-publish\" style=\"display:inline-flex;align-items:center;gap:8px;\"><i class=\"ri-save-line\"></i> Save Schedule Settings</button>\n                            </div>\n\n                            <div class=\"ai-tracker-card\" style=\"margin-bottom:0;\">\n                                <div class=\"ai-tracker-card-head\" style=\"margin-bottom:6px;\">\n                                    <strong style=\"font-size:0.92rem;color:#0f172a;\">Recent AI Auto-Blog Runs</strong>\n                                </div>\n                                <div id=\"aiBlogHistoryList\" class=\"ai-blog-history-list\"></div>\n                            </div>\n                        </div>\n\n                        <div id=\"aiTabTracker\" style=\"display:none;\">\n                            <div class=\"ai-tracker-kpis\">\n                                <div class=\"ai-tracker-kpi\">\n                                    <div class=\"ai-tracker-kpi-label\">Scheduler Status</div>\n                                    <div id=\"aiTrackStateVal\" class=\"ai-tracker-kpi-val\">Paused</div>\n                                    <div id=\"aiTrackStateSub\" class=\"ai-tracker-kpi-sub\">Interval: —</div>\n                                </div>\n                                <div class=\"ai-tracker-kpi\">\n                                    <div class=\"ai-tracker-kpi-label\">Next Scheduled Run</div>\n                                    <div id=\"aiTrackCountdownVal\" class=\"ai-tracker-kpi-val\">Not Scheduled</div>\n                                    <div id=\"aiTrackCountdownSub\" class=\"ai-tracker-kpi-sub\">—</div>\n                                </div>\n                                <div class=\"ai-tracker-kpi\">\n                                    <div class=\"ai-tracker-kpi-label\">Topic Queue</div>\n                                    <div id=\"aiTrackQueueVal\" class=\"ai-tracker-kpi-val\">0 Queued</div>\n                                    <div id=\"aiTrackQueueSub\" class=\"ai-tracker-kpi-sub\">Auto-trending mode</div>\n                                </div>\n                                <div class=\"ai-tracker-kpi\">\n                                    <div class=\"ai-tracker-kpi-label\">Run Health (Last 50)</div>\n                                    <div id=\"aiTrackHealthVal\" class=\"ai-tracker-kpi-val\">0 Success</div>\n                                    <div id=\"aiTrackHealthSub\" class=\"ai-tracker-kpi-sub\">0 Scheduled • 0 Manual</div>\n                                </div>\n                            </div>\n\n                            <div class=\"ai-tracker-card\">\n                                <div class=\"ai-tracker-card-head\">\n                                    <div>\n                                        <strong style=\"font-size:0.95rem;color:#0f172a;\">Active Schedule Blueprint</strong>\n                                        <div id=\"aiTrackerBlueprintText\" style=\"font-size:0.8rem;color:#475569;margin-top:4px;line-height:1.5;\">Loading settings...</div>\n                                        <div id=\"aiTrackerErrorBanner\" style=\"display:none;margin-top:6px;padding:8px 10px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:0.78rem;font-weight:600;\"></div>\n                                    </div>\n                                    <div style=\"display:flex;gap:8px;flex-wrap:wrap;\">\n                                        <button type=\"button\" id=\"aiTrackerRefreshBtn\" class=\"ai-tracker-btn-ghost\"><i class=\"ri-refresh-line\"></i> Refresh</button>\n                                        <button type=\"button\" id=\"aiTrackerToggleBtn\" class=\"ai-tracker-btn-ghost\"><i class=\"ri-play-circle-line\"></i> Enable</button>\n                                        <button type=\"button\" id=\"aiTrackerRunNowBtn\" class=\"btn-publish\" style=\"padding:8px 14px;font-size:0.82rem;display:inline-flex;align-items:center;gap:6px;\"><i class=\"ri-flashlight-line\"></i> Run Next Slot Now</button>\n                                    </div>\n                                </div>\n                            </div>\n\n                            <div class=\"ai-tracker-card\">\n                                <div class=\"ai-tracker-card-head\" style=\"margin-bottom:6px;\">\n                                    <div>\n                                        <strong style=\"font-size:0.95rem;color:#0f172a;\">📈 Blog Views &amp; Top Performing Posts</strong>\n                                        <div id=\"aiAnalyticsSummaryLine\" style=\"font-size:0.78rem;color:#64748b;margin-top:2px;\">Loading blog analytics...</div>\n                                    </div>\n                                </div>\n                                <div id=\"aiTopBlogsList\" class=\"ai-top-blogs-list\"></div>\n                            </div>\n\n                            <div class=\"ai-tracker-card\">\n                                <div class=\"ai-tracker-card-head\">\n                                    <div>\n                                        <strong style=\"font-size:0.95rem;color:#0f172a;\">Upcoming Scheduled Posts</strong>\n                                        <div style=\"font-size:0.78rem;color:#64748b;margin-top:2px;\">Exact future slots based on your active interval, rotation &amp; topic queue.</div>\n                                    </div>\n                                </div>\n                                <div id=\"aiTrackerUpcomingList\" class=\"ai-tracker-upcoming-list\"></div>\n                            </div>\n\n                            <div class=\"ai-tracker-card\" style=\"margin-bottom:0;\">\n                                <div class=\"ai-tracker-card-head\">\n                                    <div>\n                                        <strong style=\"font-size:0.95rem;color:#0f172a;\">Complete AI Blog History &amp; Execution Logs</strong>\n                                        <div style=\"font-size:0.78rem;color:#64748b;margin-top:2px;\">Inspect every AI model step, response excerpt, cover photo, and errors.</div>\n                                    </div>\n                                    <div class=\"ai-tracker-filters\">\n                                        <button type=\"button\" class=\"ai-tracker-filter-btn active\" data-ai-log-filter=\"all\">All</button>\n                                        <button type=\"button\" class=\"ai-tracker-filter-btn\" data-ai-log-filter=\"scheduled\">Auto-Scheduled</button>\n                                        <button type=\"button\" class=\"ai-tracker-filter-btn\" data-ai-log-filter=\"manual\">Manual AI</button>\n                                        <button type=\"button\" class=\"ai-tracker-filter-btn\" data-ai-log-filter=\"failed\">Failed</button>\n                                        <input type=\"text\" id=\"aiTrackerHistorySearch\" placeholder=\"Search title/model...\" style=\"padding:6px 10px;border:1.5px solid #cbd5e1;border-radius:10px;font-size:0.78rem;min-width:165px;\">\n                                    </div>\n                                </div>\n                                <div id=\"aiTrackerHistoryList\" class=\"ai-blog-history-list\" style=\"max-height:420px;\"></div>\n                            </div>\n                        </div>\n                    </div>\n                </div>\n            </div>"
    };

    function mountSections(sectionIds) {
        sectionIds.forEach((sectionId) => {
            const target = document.getElementById(sectionId);
            const markup = SECTION_HTML[sectionId];
            if (!target || !markup || target.dataset.moduleMounted === 'true') return;
            target.outerHTML = markup;
        });
    }

    window.mountAdminContentKnowledgeSections = function () {
        mountSections(["resources-section", "blogs", "all-blogs-section", "ai-blogs-section"]);
        if (typeof window.bindContentKnowledgeEvents === 'function') {
            window.bindContentKnowledgeEvents();
        }
        const blogsSection = document.getElementById('blogs');
        if (blogsSection?.classList.contains('active') && typeof window.initBlogEditor === 'function') {
            window.initBlogEditor();
        }
        const allBlogsSection = document.getElementById('all-blogs-section');
        if (allBlogsSection?.classList.contains('active') && typeof window.fetchBlogs === 'function') {
            window.fetchBlogs();
        }
        const aiBlogsSection = document.getElementById('ai-blogs-section');
        if (aiBlogsSection?.classList.contains('active') && typeof window.fetchAutoBlogConfig === 'function') {
            window.fetchAutoBlogConfig();
        }
    };
})();

// ==========================================
// ⭐ 1. REVIEWS MANAGEMENT
// ==========================================
async function fetchReviews() {
    try {
        const res = await fetch(`${API_URL}/reviews`, { credentials: 'include' });
        const data = await res.json();
        const tbody = document.getElementById('reviewsTable');
        tbody.innerHTML = '';
        (data.reviews || []).forEach(r => {
            const initial = (r.name || 'U')[0].toUpperCase();
            const avatar = r.avatar 
                ? `<img src="${r.avatar}" style="width:44px;height:44px;min-width:44px;border-radius:50%;object-fit:cover;border:1.5px solid #e2e8f0;box-shadow:0 2px 4px rgba(0,0,0,0.05);" onerror="this.outerHTML='<div style=\\'width:44px;height:44px;min-width:44px;background:#6c63ff;color:white;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:bold;\\'>${initial}</div>'">` 
                : `<div style="width:44px;height:44px;min-width:44px;background:#6c63ff;color:white;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:bold;">${initial}</div>`;
            tbody.innerHTML += `
    <tr>
        <td>${new Date(r.date).toLocaleDateString()}</td>
        <td style="display:flex; gap:12px; align-items:center;">${avatar}<div><strong style="color:#1e293b;">${r.name}</strong><br><small style="color:#6c63ff;font-weight:500;">${r.instaId}</small></div></td>
        <td>${'⭐'.repeat(r.rating)}</td>
        <td>${r.message}</td>
        <td><button class="delete-btn" onclick="deleteReview('${r._id}')">Delete</button></td>
    </tr>`;
        });
    } catch (e) { }
}
async function deleteReview(id) {
    if (confirm("Delete Review?")) {
        await fetch(`${API_URL}/admin/delete-review/${id}`, { method: 'DELETE', credentials: 'include' });
        fetchReviews();
    }
}
// --- PACKAGE REVIEW MODERATION ---
async function fetchPendingReviews() {
    const tbody = document.getElementById('pendingReviewsTable');
    try {
        const res = await fetch('/api/admin/reviews/pending', { credentials: 'include' });
        const data = await res.json();
        if (!data.success || !data.reviews.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#888;">No pending reviews.</td></tr>';
            return;
        }
        tbody.innerHTML = data.reviews.map(r => `
        <tr>
            <td><strong>${r.packageTitle}</strong></td>
            <td>${r.userName}</td>
            <td>${'★'.repeat(r.rating)}</td>
            <td>${r.comment}</td>
            <td style="display:flex; gap:8px;">
                <button onclick="moderateReview('${r.packageId}', '${r.reviewId}', 'approved')" style="background:#22c55e; color:white; border:none; padding:8px 12px; border-radius:6px; cursor:pointer; font-weight:bold;">Approve</button>
                <button onclick="moderateReview('${r.packageId}', '${r.reviewId}', 'rejected')" style="background:#ef4444; color:white; border:none; padding:8px 12px; border-radius:6px; cursor:pointer; font-weight:bold;">Reject</button>
            </td>
        </tr>
    `).join('');
    } catch (e) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:red;">Failed to load reviews</td></tr>';
    }
}
async function moderateReview(packageId, reviewId, status) {
    if (!confirm(`Are you sure you want to ${status} this review?`)) return;
    try {
        const res = await fetch(`/api/admin/packages/${packageId}/reviews/${reviewId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
            credentials: 'include'
        });
        const data = await res.json();
        if (data.success) {
            fetchPendingReviews();
        } else {
            alert("Error: " + data.error);
        }
    } catch (e) {
        alert("Update failed");
    }
}
// ==========================================
// ✍️ 3. BLOGS MANAGEMENT
// ==========================================
let isBlogCoverUploading = false;
let blogEditorInitPromise = null;

async function initBlogEditor() {
    const textarea = document.getElementById('bContent');
    if (!textarea || typeof tinymce === 'undefined') return null;

    const existing = tinymce.get('bContent');
    if (existing) return existing;

    if (blogEditorInitPromise) return blogEditorInitPromise;

    blogEditorInitPromise = tinymce.init({
        selector: '#bContent',
        height: 520,
        plugins: 'link image lists table wordcount autoresize',
        toolbar: 'blocks | bold italic underline | bullist numlist blockquote | link image | undo redo',
        toolbar_mode: 'floating',
        menubar: false,
        branding: false,
        statusbar: false,
        automatic_uploads: true,
        images_upload_handler: async (blobInfo) => {
            const formData = new FormData();
            formData.append('image', blobInfo.blob(), blobInfo.filename());
            const res = await fetch('/api/admin/blogs/upload-image', {
                method: 'POST',
                body: formData,
                credentials: 'include'
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success || !data.imageUrl) {
                throw new Error(data.error || data.message || 'Image upload failed');
            }
            return data.imageUrl;
        },
        content_style: "body{font-family:Inter,Roboto,sans-serif;font-size:16px;line-height:1.8;color:#0f172a;max-width:760px;margin:0 auto;padding:24px;background:#fff;}h1,h2,h3{letter-spacing:-0.03em;}"
    }).then((editors) => {
        blogEditorInitPromise = null;
        return (editors && editors[0]) || tinymce.get('bContent') || null;
    }).catch((err) => {
        console.error('TinyMCE init failed:', err);
        blogEditorInitPromise = null;
        return null;
    });

    return blogEditorInitPromise;
}

function getBlogEditorContent() {
    const editor = typeof tinymce !== 'undefined' ? tinymce.get('bContent') : null;
    if (editor) return editor.getContent();
    return document.getElementById('bContent')?.value || '';
}

function setBlogEditorContent(html) {
    const value = html || '';
    const textarea = document.getElementById('bContent');
    if (textarea) textarea.value = value;

    const editor = typeof tinymce !== 'undefined' ? tinymce.get('bContent') : null;
    if (editor) {
        editor.setContent(value);
        return;
    }

    initBlogEditor().then((initializedEditor) => {
        if (initializedEditor) initializedEditor.setContent(value);
    });
}

let blogLibraryStatusFilter = 'all';
let blogLibraryListView = false;
let selectedBlogIds = new Set();
let blogLibrarySelectMode = false;

async function copyTextWithButtonFeedback(text, btn, fallbackLabel = 'Copy text:') {
    const value = String(text || '').trim();
    if (!value) return;
    try {
        await navigator.clipboard.writeText(value);
        if (btn) {
            const oldHtml = btn.innerHTML;
            btn.innerHTML = '<i class="ri-check-line" style="color:#16a34a;"></i>';
            setTimeout(() => { btn.innerHTML = oldHtml; }, 1300);
        }
    } catch (_e) {
        prompt(fallbackLabel, value);
    }
}

function buildAdminBlogFallbackCaption(item) {
    const title = String(item?.title || 'New Blog Post').trim();
    const slug = String(item?.slug || '').trim();
    const url = slug ? `${window.location.origin}/blog/${encodeURIComponent(slug)}` : '';
    const rawCat = String(item?.category || 'VibeSphere').replace(/[^a-zA-Z0-9]+/g, '');
    return `🚀 ${title}\n\nRead the full breakdown on VibeSphere Media${url ? `:\n👉 ${url}` : ''}\n\n#${rawCat || 'VibeSphere'} #VibeSphereMedia #DigitalGrowth`;
}

function updateAllBlogsBulkBarUI(visibleFiltered = []) {
    const bulkBar = document.getElementById('allBlogsBulkBar');
    const countEl = document.getElementById('allBlogsSelectedCount');
    const selectAllEl = document.getElementById('allBlogsSelectAll');
    const quickBtn = document.getElementById('allBlogsQuickSelectToggle');
    const selectedCount = selectedBlogIds.size;

    if (bulkBar) {
        bulkBar.style.display = (blogLibrarySelectMode || selectedCount > 0) ? 'flex' : 'none';
    }
    if (countEl) {
        countEl.textContent = `${selectedCount} selected`;
    }
    if (selectAllEl) {
        const visibleIds = visibleFiltered.map((b) => String(b._id)).filter(Boolean);
        const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedBlogIds.has(id));
        selectAllEl.checked = allVisibleSelected;
        selectAllEl.indeterminate = !allVisibleSelected && visibleIds.some((id) => selectedBlogIds.has(id));
    }
    if (quickBtn) {
        quickBtn.classList.toggle('active', blogLibrarySelectMode || selectedCount > 0);
        quickBtn.innerHTML = blogLibrarySelectMode
            ? '<i class="ri-checkbox-multiple-line"></i> Done Selecting'
            : '<i class="ri-checkbox-multiple-line"></i> Select';
    }
}

function getBlogPostedTimestamp(blog) {
    if (blog?.date) return blog.date;
    if (blog?.createdAt) return blog.createdAt;
    if (blog?._id && String(blog._id).length === 24) {
        try { return new Date(parseInt(String(blog._id).substring(0, 8), 16) * 1000).toISOString(); } catch (_e) { }
    }
    return null;
}

function renderAllBlogsLibrary() {
    const grid = document.getElementById('blogsTable');
    if (!grid) return;

    const list = Array.isArray(allBlogs) ? allBlogs : [];
    const validIdSet = new Set(list.map((b) => String(b._id)));
    selectedBlogIds = new Set([...selectedBlogIds].filter((id) => validIdSet.has(id)));
    const totalEl = document.getElementById('allBlogsTotalVal');
    const pubEl = document.getElementById('allBlogsPubVal');
    const draftEl = document.getElementById('allBlogsDraftVal');
    const latestEl = document.getElementById('allBlogsLatestVal');
    const catCountEl = document.getElementById('allBlogsCatVal');
    const catSelectEl = document.getElementById('allBlogsCategoryFilter');
    const metaEl = document.getElementById('allBlogsResultMeta');

    const pubCount = list.filter((b) => (b.status || 'Published') === 'Published').length;
    const draftCount = list.length - pubCount;
    const uniqueCats = [...new Set(list.map((b) => String(b.category || 'General').trim()).filter(Boolean))];
    if (totalEl) totalEl.textContent = String(list.length);
    if (pubEl) pubEl.textContent = String(pubCount);
    if (draftEl) draftEl.textContent = String(draftCount);
    if (catCountEl) catCountEl.textContent = `${uniqueCats.length} Categor${uniqueCats.length === 1 ? 'y' : 'ies'}`;

    const sortedByDateDesc = [...list].sort((a, b) => new Date(getBlogPostedTimestamp(b) || 0) - new Date(getBlogPostedTimestamp(a) || 0));
    if (latestEl) {
        latestEl.textContent = sortedByDateDesc[0] ? formatAdminDateTime(getBlogPostedTimestamp(sortedByDateDesc[0])) : '—';
    }

    if (catSelectEl) {
        const prevCat = catSelectEl.value || 'all';
        catSelectEl.innerHTML = `<option value="all">All Categories (${list.length})</option>` +
            uniqueCats.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
        catSelectEl.value = uniqueCats.includes(prevCat) ? prevCat : 'all';
    }
    syncDynamicBlogCategorySelects(uniqueCats);

    const searchQ = String(document.getElementById('allBlogsSearch')?.value || '').trim().toLowerCase();
    const catFilter = catSelectEl?.value || 'all';
    const sortMode = document.getElementById('allBlogsSort')?.value || 'newest';

    const filtered = list.filter((blog) => {
        const statusLabel = blog.status || 'Published';
        const catLabel = String(blog.category || 'General').trim();
        if (blogLibraryStatusFilter !== 'all' && statusLabel !== blogLibraryStatusFilter) return false;
        if (catFilter !== 'all' && catLabel !== catFilter) return false;
        if (searchQ) {
            const hay = `${blog.title || ''} ${blog.slug || ''} ${catLabel} ${blog.tags || ''} ${blog.metaDesc || ''}`.toLowerCase();
            if (!hay.includes(searchQ)) return false;
        }
        return true;
    });

    filtered.sort((a, b) => {
        if (sortMode === 'views') {
            return Number(b.views || 0) - Number(a.views || 0);
        }
        if (sortMode === 'oldest') {
            return new Date(getBlogPostedTimestamp(a) || 0) - new Date(getBlogPostedTimestamp(b) || 0);
        }
        if (sortMode === 'title') {
            return String(a.title || '').localeCompare(String(b.title || ''));
        }
        return new Date(getBlogPostedTimestamp(b) || 0) - new Date(getBlogPostedTimestamp(a) || 0);
    });

    grid.classList.toggle('list-view', blogLibraryListView);
    if (metaEl) {
        metaEl.textContent = `Showing ${filtered.length} of ${list.length} blog${list.length === 1 ? '' : 's'}`;
    }

    updateAllBlogsBulkBarUI(filtered);

    if (!filtered.length) {
        grid.innerHTML = `<div class="chat-empty" style="grid-column:1/-1;">${list.length ? 'No blogs match your current search/filter.' : 'No blogs found yet. Drafts and published stories will appear here.'}</div>`;
        return;
    }

    grid.innerHTML = filtered.map((blog) => {
        const blogId = String(blog._id || '');
        const isSelected = selectedBlogIds.has(blogId);
        const displayTitle = blog.title || blog.titleHinglish || blog.titleHindi || 'Untitled';
        const statusLabel = blog.status || 'Published';
        const nextStatus = statusLabel === 'Published' ? 'Draft' : 'Published';
        const catLabel = blog.category || 'General';
        const postedDateTime = formatAdminDateTime(getBlogPostedTimestamp(blog));
        const viewsCount = Number(blog.views || 0);
        const isAi = Boolean(blog.aiGenerated);
        const captionText = String(blog.socialCaption || '').trim() || buildAdminBlogFallbackCaption(blog);
        const plainBody = String(blog.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const wordCount = plainBody ? plainBody.split(' ').length : 0;
        const snippet = String(blog.metaDesc || blog.excerpt || plainBody || 'Saved in the editorial library.').slice(0, 120);

        return `
            <article class="blog-archive-card${isSelected ? ' is-selected' : ''}" data-blog-card-id="${escapeHtml(blogId)}">
                <div class="blog-archive-cover-wrap">
                    <input type="checkbox" class="blog-card-select-check" data-select-blog-id="${escapeHtml(blogId)}" ${isSelected ? 'checked' : ''} title="Select for bulk actions">
                    ${blog.image
                        ? `<img src="${escapeHtml(blog.image)}" referrerpolicy="no-referrer" alt="${escapeHtml(displayTitle)}" onerror="this.style.display='none'">`
                        : `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:#64748b;font-weight:700;font-size:0.86rem;">No Cover Image</div>`}
                    <span class="blog-archive-cat-pill">${escapeHtml(catLabel)}</span>
                </div>
                <div class="blog-archive-body">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                        <button type="button" class="blog-status-toggle-btn ${statusLabel === 'Published' ? 'is-published' : 'is-draft'}" data-toggle-blog-status-id="${escapeHtml(blogId)}" data-next-status="${nextStatus}" title="Click to switch to ${nextStatus}">
                            ${statusLabel === 'Published' ? '● Published' : '○ Draft'}
                        </button>
                        <span style="font-size:0.74rem;font-weight:700;padding:2px 8px;border-radius:999px;background:${isAi ? '#eef2ff' : '#f1f5f9'};color:${isAi ? '#4338ca' : '#475569'};">
                            ${isAi ? '🤖 AI' : '✍️ Manual'}
                        </span>
                    </div>
                    <h3 style="margin:10px 0 6px;font-size:1rem;line-height:1.35;color:#0f172a;">${escapeHtml(displayTitle)}</h3>
                    <p style="margin:0;color:#64748b;font-size:0.84rem;line-height:1.55;">${escapeHtml(snippet)}${snippet.length >= 120 ? '…' : ''}</p>
                    <div style="margin-top:8px;font-size:0.74rem;color:#64748b;display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
                        <span title="Total Views">👁️ <strong>${viewsCount.toLocaleString('en-IN')}</strong></span>
                        ${wordCount ? `<span>📝 ${wordCount}w</span>` : ''}
                        <span title="Posted date & time"><i class="ri-time-line" style="color:#6366f1;"></i> ${escapeHtml(postedDateTime)}</span>
                    </div>
                    <div class="blog-archive-footer">
                        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                            ${blog.slug ? `<a class="modern-action-btn" href="/blog/${encodeURIComponent(blog.slug)}" target="_blank" rel="noopener" title="Open Live Blog"><i class="ri-external-link-line"></i></a>` : ''}
                            ${blog.slug ? `<button type="button" class="modern-action-btn" data-copy-blog-slug="${escapeHtml(blog.slug)}" title="Copy Live URL"><i class="ri-link"></i></button>` : ''}
                            <button type="button" class="modern-action-btn" data-copy-blog-caption="${escapeHtml(captionText)}" title="Copy Ready WhatsApp/LinkedIn Caption"><i class="ri-share-forward-line"></i></button>
                            <button type="button" class="modern-action-btn" data-ai-refresh-blog-id="${escapeHtml(blogId)}" title="AI Rewrite & Refresh for 2026 (keeps URL & views)">✨</button>
                        </div>
                        <div style="display:flex;gap:8px;align-items:center;">
                            <button type="button" class="modern-action-btn" onclick="prepareEdit('${blog._id}')" title="Edit in Write Blog"><i class="ri-pencil-line"></i></button>
                            <button type="button" class="modern-action-btn" onclick="deleteBlog('${blog._id}')" title="Delete Blog"><i class="ri-delete-bin-6-line"></i></button>
                        </div>
                    </div>
                </div>
            </article>
        `;
    }).join('');
}

async function fetchBlogs() {
    try {
        const res = await fetch('/api/blogs?raw=1', { credentials: 'include' });
        if (!res.ok) throw new Error('Failed to fetch blogs');
        const data = await res.json();
        allBlogs = Array.isArray(data) ? data : [];
        renderAllBlogsLibrary();
    } catch (e) {
        console.error('Fetch blogs error:', e);
    }
}
function generateSlug() {
    const titleEl = document.getElementById('bTitle');
    const slugEl = document.getElementById('bSlug');
    if (!titleEl || !slugEl) return;
    slugEl.value = titleEl.value.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');
}
let blogLinkResolveTimer = null;

function normalizeBlogImageInput(rawUrl) {
    let url = String(rawUrl || '').trim();
    if (!url) return '';
    // Extract direct image URL if user pasted ImgBB HTML (<img src="...">), BBCode ([img]...[/img]), or Markdown (![](...))
    const htmlImgMatch = url.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
    if (htmlImgMatch?.[1]) url = htmlImgMatch[1].replace(/&amp;/g, '&').trim();
    else {
        const bbMatch = url.match(/\[img\](https?:\/\/[^\s\[]+?)\[\/img\]/i);
        if (bbMatch?.[1]) url = bbMatch[1].trim();
        else {
            const mdMatch = url.match(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/i);
            if (mdMatch?.[1]) url = mdMatch[1].trim();
        }
    }
    if (url.startsWith('data:image/') || url.startsWith('blob:') || url.startsWith('/')) return url;

    if (!/^https?:\/\//i.test(url)) {
        if (/^\/\//.test(url)) url = `https:${url}`;
        else if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(url)) url = `https://${url}`;
    }

    try {
        const parsed = new URL(url);
        const host = parsed.hostname.toLowerCase();
        if (host === 'drive.google.com') {
            const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
            const fileId = (fileMatch && fileMatch[1]) || parsed.searchParams.get('id');
            if (fileId) {
                return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`;
            }
        }
        if (host === 'www.dropbox.com' || host === 'dropbox.com') {
            parsed.searchParams.delete('dl');
            parsed.searchParams.set('raw', '1');
            return parsed.toString();
        }
        return parsed.toString();
    } catch (_err) {
        return url;
    }
}

function isViewerImageHost(url) {
    try {
        const host = new URL(url).hostname.toLowerCase();
        return ['ibb.co', 'www.ibb.co', 'ibb.co.com', 'www.ibb.co.com', 'imgur.com', 'www.imgur.com', 'postimg.cc', 'www.postimg.cc', 'prnt.sc', 'www.prnt.sc'].includes(host);
    } catch (_err) {
        return false;
    }
}

function applyDropzonePreviewImage(url) {
    const dropzone = document.getElementById('blogCoverDropzone');
    const previewImg = document.getElementById('blogCoverPreviewImg');
    if (!dropzone) return;

    const cleanUrl = String(url || '').trim();
    dropzone.style.backgroundImage = 'none';
    if (!cleanUrl) {
        dropzone.classList.remove('has-image');
        if (previewImg) {
            previewImg.onload = null;
            previewImg.onerror = null;
            previewImg.removeAttribute('src');
            previewImg.style.display = 'none';
        }
        return;
    }

    dropzone.classList.add('has-image');
    if (previewImg) {
        previewImg.onload = () => {
            previewImg.style.display = 'block';
            if (!isBlogCoverUploading) {
                setBlogCoverUploadStatus('Cover Image Ready', 'Click or drag another image to replace the current cover.');
            }
        };
        previewImg.onerror = () => {
            previewImg.style.display = 'none';
            dropzone.classList.remove('has-image');
            if (!isBlogCoverUploading) {
                setBlogCoverUploadStatus('Preview Could Not Load', 'If this is an ImgBB/viewer page link, saving will still try to resolve it — or paste the direct image link (e.g. i.ibb.co).');
            }
        };
        previewImg.src = cleanUrl;
    }
}

function setBlogCoverUploadStatus(titleText, hintText) {
    const titleEl = document.getElementById('blogCoverStatusTitle');
    const hintEl = document.getElementById('blogCoverStatusHint');
    if (titleEl) titleEl.textContent = titleText;
    if (hintEl) hintEl.textContent = hintText;
}

function updateBlogCoverPreview(imageUrl, syncProxy = true) {
    const dropzone = document.getElementById('blogCoverDropzone');
    const hiddenInput = document.getElementById('bImage');
    const proxyInput = document.getElementById('bImageProxy');
    if (!dropzone || !hiddenInput) return;
    const cleanUrl = normalizeBlogImageInput(imageUrl);
    hiddenInput.value = cleanUrl;
    if (syncProxy && proxyInput && proxyInput.value !== cleanUrl) proxyInput.value = cleanUrl;
    if (cleanUrl) {
        if (isViewerImageHost(cleanUrl)) {
            applyDropzonePreviewImage('');
            setBlogCoverUploadStatus('Resolving ImgBB / Viewer Link...', 'Converting viewer link into direct image URL...');
        } else {
            setBlogCoverUploadStatus('Loading Cover Preview...', 'Checking your image link...');
            applyDropzonePreviewImage(cleanUrl);
        }
    } else {
        applyDropzonePreviewImage('');
        setBlogCoverUploadStatus('Upload Cover Image', 'Drag an image here or click to choose a cover. Image URLs (ImgBB, Drive, etc.) work too.');
    }
}

async function resolveViewerImageLinkIfNeeded(rawUrl) {
    const normalized = normalizeBlogImageInput(rawUrl);
    if (!normalized || !isViewerImageHost(normalized)) return normalized;

    setBlogCoverUploadStatus('Resolving Image Link...', 'Converting viewer link to direct image URL...');
    try {
        const res = await fetch('/api/admin/blogs/resolve-image-url', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: normalized }),
            credentials: 'include'
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.imageUrl) {
            const currentProxy = normalizeBlogImageInput(document.getElementById('bImageProxy')?.value || '');
            if (data.unresolvedViewer || isViewerImageHost(data.imageUrl)) {
                applyDropzonePreviewImage('');
                setBlogCoverUploadStatus('Direct Image Link Needed', 'ImgBB page link could not be auto-extracted — please copy "Direct link" (i.ibb.co/...) from ImgBB or upload the image file here.');
                return data.imageUrl;
            }
            if (!currentProxy || currentProxy === normalized || currentProxy === data.imageUrl) {
                updateBlogCoverPreview(data.imageUrl, true);
            }
            return data.imageUrl;
        }
    } catch (err) {
        console.warn('Viewer image link resolve failed:', err);
    }
    return normalized;
}

async function loadBlogCoverFile(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
        alert('Please select a valid image file (PNG, JPG, WEBP, GIF).');
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        alert('Cover image must be under 10 MB.');
        return;
    }

    const previousUrl = document.getElementById('bImage')?.value || '';
    const tempPreviewUrl = URL.createObjectURL(file);
    isBlogCoverUploading = true;
    applyDropzonePreviewImage(tempPreviewUrl);
    setBlogCoverUploadStatus('Uploading Cover Image...', 'Uploading to ImgBB / cloud storage...');

    try {
        const formData = new FormData();
        formData.append('image', file);

        const res = await fetch('/api/admin/blogs/upload-image', {
            method: 'POST',
            body: formData,
            credentials: 'include'
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success || !data.imageUrl) {
            throw new Error(data.error || data.message || 'Cover image upload failed.');
        }

        isBlogCoverUploading = false;
        updateBlogCoverPreview(data.imageUrl);
        if (typeof showToast === 'function') {
            showToast('Cover image uploaded successfully!', 'success');
        }
    } catch (err) {
        isBlogCoverUploading = false;
        console.error('Blog cover upload error:', err);
        updateBlogCoverPreview(previousUrl);
        alert('Error: ' + (err.message || 'Failed to upload cover image.'));
    } finally {
        isBlogCoverUploading = false;
        URL.revokeObjectURL(tempPreviewUrl);
    }
}
const BASE_BLOG_CATEGORIES = [
    'General',
    'Digital Marketing',
    'Web Development',
    'Instagram Growth',
    'Business Tips',
    'Tech News',
    'College News',
    'Education',
    'Career Tips'
];

function formatBlogCategoryLabel(raw) {
    return String(raw || '')
        .replace(/[\r\n\t<>|[\]{}]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim()
        .slice(0, 40);
}

function getKnownBlogCategories(extraCats = []) {
    const merged = [];
    const seen = new Set();
    const pushUnique = (raw) => {
        const clean = formatBlogCategoryLabel(raw);
        if (!clean || clean === '__custom__' || /^auto(\s*\(.*\))?$/i.test(clean)) return;
        const low = clean.toLowerCase();
        if (seen.has(low)) return;
        seen.add(low);
        merged.push(clean);
    };
    BASE_BLOG_CATEGORIES.forEach(pushUnique);
    (Array.isArray(allBlogs) ? allBlogs : []).forEach((b) => pushUnique(b?.category));
    document.querySelectorAll('input[name="aiSchedCat"]').forEach((cb) => pushUnique(cb.value));
    (Array.isArray(extraCats) ? extraCats : []).forEach(pushUnique);
    return merged;
}

function syncDynamicBlogCategorySelects(extraCats = []) {
    const cats = getKnownBlogCategories(extraCats);

    const bCat = document.getElementById('bCategory');
    if (bCat) {
        const prev = bCat.value;
        bCat.innerHTML = '<option value="">Select Category</option>' +
            cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
            '<option value="__custom__">+ Custom Category...</option>';
        if (prev && Array.from(bCat.options).some((o) => o.value === prev)) {
            bCat.value = prev;
        }
    }

    const bulkCat = document.getElementById('allBlogsBulkCatSelect');
    if (bulkCat) {
        const prev = bulkCat.value || 'Digital Marketing';
        bulkCat.innerHTML = cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
            '<option value="__custom__">+ Custom Category...</option>';
        bulkCat.value = Array.from(bulkCat.options).some((o) => o.value === prev) ? prev : (cats[0] || 'General');
    }

    const aiCat = document.getElementById('aiBlogCategory');
    if (aiCat) {
        const prev = aiCat.value || 'Auto';
        aiCat.innerHTML = '<option value="Auto">✨ Auto (Match Topic)</option>' +
            cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
            '<option value="__custom__">+ Custom Category...</option>';
        aiCat.value = Array.from(aiCat.options).some((o) => o.value === prev) ? prev : 'Auto';
    }

    const quickCat = document.getElementById('aiQueueQuickCategory');
    if (quickCat) {
        const prev = quickCat.value || '';
        quickCat.innerHTML = '<option value="">Auto-Rotate Category</option>' +
            '<option value="Auto">Auto (Match Topic)</option>' +
            cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
            '<option value="__custom__">+ Custom...</option>';
        quickCat.value = Array.from(quickCat.options).some((o) => o.value === prev) ? prev : '';
    }
}

function renderAiScheduleCategoryChips(selectedList = []) {
    const wrap = document.getElementById('aiScheduleCategoryChips');
    if (!wrap) return;
    const selectedSet = new Set(
        (Array.isArray(selectedList) ? selectedList : [])
            .map((c) => formatBlogCategoryLabel(c).toLowerCase())
            .filter(Boolean)
    );
    const cats = getKnownBlogCategories(selectedList);
    wrap.innerHTML = cats.map((c) => {
        const checked = selectedSet.has(c.toLowerCase());
        return `<label class="ai-cat-chip${checked ? ' selected' : ''}"><input type="checkbox" name="aiSchedCat" value="${escapeHtml(c)}"${checked ? ' checked' : ''}> ${escapeHtml(c)}</label>`;
    }).join('');
    if (!wrap.querySelector('input[name="aiSchedCat"]:checked')) {
        const firstCb = wrap.querySelector('input[name="aiSchedCat"]');
        if (firstCb) {
            firstCb.checked = true;
            firstCb.closest('.ai-cat-chip')?.classList.add('selected');
        }
    }
    const selectAllBtn = document.getElementById('aiScheduleSelectAllCatsBtn');
    if (selectAllBtn) {
        const allBoxes = Array.from(wrap.querySelectorAll('input[name="aiSchedCat"]'));
        selectAllBtn.textContent = allBoxes.length && allBoxes.every((cb) => cb.checked) ? 'Reset to 1' : 'Select All';
    }
}

window.prepareEdit = function (id) {
    const blog = allBlogs.find(b => b._id === id);
    if (!blog) return;
    document.getElementById('editBlogId').value = blog._id;
    document.getElementById('bTitle').value = blog.title || blog.titleHinglish || blog.titleHindi || '';
    document.getElementById('bSlug').value = blog.slug || '';
    if (!document.getElementById('bSlug').value) generateSlug();
    updateBlogCoverPreview(blog.image || '');

    const catSelect = document.getElementById('bCategory');
    const blogCat = blog.category || '';
    syncDynamicBlogCategorySelects([blogCat]);
    if (catSelect) catSelect.value = blogCat;
    const customWrap = document.getElementById('bCategoryCustomWrap');
    const customInput = document.getElementById('bCategoryCustom');
    if (customWrap) customWrap.style.display = 'none';
    if (customInput) customInput.value = '';

    document.getElementById('bStatus').value = blog.status || 'Published';
    document.getElementById('bTags').value = blog.tags || '';
    document.getElementById('bMetaTitle').value = blog.metaTitle || '';
    document.getElementById('bMetaDesc').value = blog.metaDesc || '';
    applyBlogCtaFieldsToForm(blog);
    const content = blog.content || blog.contentHinglish || blog.contentHindi || '';
    setBlogEditorContent(content);
    document.getElementById('formTitle').innerText = "Edit Blog Post ✏️";
    document.getElementById('submitBtn').innerText = "Update Blog 🔄";
    document.getElementById('cancelBtn').style.display = "inline-flex";
    const writeBlogNavBtn = document.querySelector('.sidebar-link[data-label="Write Blog"]');
    if (typeof navTo === 'function') navTo('blogs', writeBlogNavBtn);
    window.scrollTo({ top: 0, behavior: 'smooth' });
}
function applyBlogCtaFieldsToForm(source = null) {
    const mode = ['auto', 'custom', 'none'].includes(String(source?.ctaMode || '').trim()) ? String(source.ctaMode).trim() : 'auto';
    const modeEl = document.getElementById('bCtaMode');
    const customWrap = document.getElementById('bCtaCustomWrap');
    const badgeEl = document.getElementById('bCtaBadge');
    const headEl = document.getElementById('bCtaHeading');
    const bodyEl = document.getElementById('bCtaBody');
    const lblEl = document.getElementById('bCtaBtnLabel');
    const hrefEl = document.getElementById('bCtaBtnHref');
    const waEl = document.getElementById('bCtaShowWa');
    if (modeEl) modeEl.value = mode;
    if (badgeEl) badgeEl.value = source?.ctaBadge || '';
    if (headEl) headEl.value = source?.ctaHeading || '';
    if (bodyEl) bodyEl.value = source?.ctaBody || '';
    if (lblEl) lblEl.value = source?.ctaBtnLabel || '';
    if (hrefEl) hrefEl.value = source?.ctaBtnHref || '';
    if (waEl) waEl.checked = source?.ctaShowWa !== false;
    if (customWrap) customWrap.style.display = mode === 'custom' ? 'flex' : 'none';
}

window.resetForm = function () {
    document.getElementById('blogForm')?.reset();
    setBlogEditorContent("");
    const editIdEl = document.getElementById('editBlogId');
    if (editIdEl) editIdEl.value = "";
    const statusEl = document.getElementById('bStatus');
    if (statusEl) statusEl.value = 'Published';
    const catEl = document.getElementById('bCategory');
    if (catEl) catEl.value = '';
    const customWrapEl = document.getElementById('bCategoryCustomWrap');
    const customCatEl = document.getElementById('bCategoryCustom');
    if (customWrapEl) customWrapEl.style.display = 'none';
    if (customCatEl) customCatEl.value = '';
    const tagsEl = document.getElementById('bTags');
    if (tagsEl) tagsEl.value = '';
    const metaTitleEl = document.getElementById('bMetaTitle');
    if (metaTitleEl) metaTitleEl.value = '';
    const metaDescEl = document.getElementById('bMetaDesc');
    if (metaDescEl) metaDescEl.value = '';
    applyBlogCtaFieldsToForm(null);
    const coverFileEl = document.getElementById('blogCoverFile');
    if (coverFileEl) coverFileEl.value = '';
    updateBlogCoverPreview('');
    document.getElementById('formTitle').innerText = "Write Blog";
    document.getElementById('submitBtn').innerText = "Save Blog";
    document.getElementById('cancelBtn').style.display = "none";
}

function bindBlogEvents() {
    const bCatSelect = document.getElementById('bCategory');
    if (bCatSelect && bCatSelect.dataset.customBound !== 'true') {
        bCatSelect.dataset.customBound = 'true';
        syncDynamicBlogCategorySelects();
        bCatSelect.addEventListener('change', () => {
            const customWrap = document.getElementById('bCategoryCustomWrap');
            const customInput = document.getElementById('bCategoryCustom');
            if (!customWrap) return;
            const showCustom = bCatSelect.value === '__custom__';
            customWrap.style.display = showCustom ? 'block' : 'none';
            if (showCustom) customInput?.focus();
        });
    }

    const bCtaModeEl = document.getElementById('bCtaMode');
    if (bCtaModeEl && bCtaModeEl.dataset.bound !== 'true') {
        bCtaModeEl.dataset.bound = 'true';
        bCtaModeEl.addEventListener('change', () => {
            const customWrap = document.getElementById('bCtaCustomWrap');
            if (customWrap) customWrap.style.display = bCtaModeEl.value === 'custom' ? 'flex' : 'none';
        });
    }

    const blogForm = document.getElementById('blogForm');
    if (blogForm && blogForm.dataset.bound !== 'true') {
        blogForm.dataset.bound = 'true';
        blogForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (isBlogCoverUploading) {
                alert('Please wait for the cover image upload to finish.');
                return;
            }

            const id = document.getElementById('editBlogId').value;
            const isEdit = Boolean(id);
            const title = document.getElementById('bTitle').value.trim();
            const selectedCategory = document.getElementById('bCategory').value;
            const category = selectedCategory === '__custom__'
                ? formatBlogCategoryLabel(document.getElementById('bCategoryCustom')?.value || '')
                : selectedCategory;

            if (!title) {
                alert('Error: Please enter a blog title.');
                document.getElementById('bTitle')?.focus();
                return;
            }
            if (!category) {
                alert('Error: Please select or enter a category.');
                (selectedCategory === '__custom__' ? document.getElementById('bCategoryCustom') : document.getElementById('bCategory'))?.focus();
                return;
            }

            if (!document.getElementById('bSlug').value.trim()) {
                generateSlug();
            }

            let rawCoverImg = normalizeBlogImageInput(document.getElementById('bImage').value.trim() || document.getElementById('bImageProxy')?.value.trim() || '');
            if (rawCoverImg && isViewerImageHost(rawCoverImg)) {
                rawCoverImg = await resolveViewerImageLinkIfNeeded(rawCoverImg);
            }

            const blogData = {
                title,
                slug: document.getElementById('bSlug').value.trim(),
                category,
                status: document.getElementById('bStatus').value || 'Published',
                image: rawCoverImg,
                tags: document.getElementById('bTags').value.trim(),
                content: getBlogEditorContent(),
                metaTitle: document.getElementById('bMetaTitle').value.trim(),
                metaDesc: document.getElementById('bMetaDesc').value.trim(),
                ctaMode: document.getElementById('bCtaMode')?.value || 'auto',
                ctaBadge: document.getElementById('bCtaBadge')?.value.trim() || '',
                ctaHeading: document.getElementById('bCtaHeading')?.value.trim() || '',
                ctaBody: document.getElementById('bCtaBody')?.value.trim() || '',
                ctaBtnLabel: document.getElementById('bCtaBtnLabel')?.value.trim() || '',
                ctaBtnHref: document.getElementById('bCtaBtnHref')?.value.trim() || '',
                ctaShowWa: document.getElementById('bCtaShowWa') ? Boolean(document.getElementById('bCtaShowWa').checked) : true
            };

            const url = isEdit ? `/api/edit-blog/${id}` : `/api/add-blog`;
            const method = isEdit ? 'PUT' : 'POST';
            const btn = document.getElementById('submitBtn');
            btn.disabled = true;
            btn.innerText = isEdit ? "Updating..." : "Saving...";
            try {
                const res = await fetch(url, {
                    method,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(blogData),
                    credentials: 'include'
                });
                const result = await res.json().catch(() => ({}));
                if (res.ok && result.success) {
                    alert(isEdit ? '✅ Blog Updated!' : '✅ Blog Saved!');
                    resetForm();
                    await fetchBlogs();
                } else {
                    alert("Error: " + (result.error || result.message || `Request failed (${res.status})`));
                }
            } catch (err) {
                console.error('Blog save error:', err);
                alert("Server Error");
            } finally {
                btn.disabled = false;
                const stillEditing = Boolean(document.getElementById('editBlogId')?.value);
                btn.innerText = stillEditing ? "Update Blog 🔄" : "Save Blog";
            }
        });
    }

    const imageProxy = document.getElementById('bImageProxy');
    if (imageProxy && imageProxy.dataset.bound !== 'true') {
        imageProxy.dataset.bound = 'true';
        imageProxy.addEventListener('input', (event) => {
            const rawVal = event.target.value.trim();
            updateBlogCoverPreview(rawVal, false);
            clearTimeout(blogLinkResolveTimer);
            const normalized = normalizeBlogImageInput(rawVal);
            if (normalized && isViewerImageHost(normalized)) {
                blogLinkResolveTimer = setTimeout(() => {
                    resolveViewerImageLinkIfNeeded(normalized);
                }, 350);
            }
        });
        imageProxy.addEventListener('change', (event) => {
            const normalized = normalizeBlogImageInput(event.target.value.trim());
            if (normalized && normalized !== event.target.value.trim()) {
                updateBlogCoverPreview(normalized, true);
            }
            if (normalized && isViewerImageHost(normalized)) {
                resolveViewerImageLinkIfNeeded(normalized);
            }
        });
    }

    const coverFile = document.getElementById('blogCoverFile');
    if (coverFile && coverFile.dataset.bound !== 'true') {
        coverFile.dataset.bound = 'true';
        coverFile.addEventListener('change', (event) => {
            const file = event.target.files?.[0];
            if (file) loadBlogCoverFile(file);
            event.target.value = '';
        });
    }

    const dropzone = document.getElementById('blogCoverDropzone');
    if (dropzone && dropzone.dataset.bound !== 'true') {
        dropzone.dataset.bound = 'true';
        dropzone.addEventListener('dragover', (event) => {
            event.preventDefault();
        });
        dropzone.addEventListener('drop', (event) => {
            event.preventDefault();
            const file = event.dataTransfer?.files?.[0];
            if (file) loadBlogCoverFile(file);
        });
    }

    const openAllBlogsBtn = document.getElementById('openAllBlogsLibraryBtn');
    if (openAllBlogsBtn && openAllBlogsBtn.dataset.bound !== 'true') {
        openAllBlogsBtn.dataset.bound = 'true';
        openAllBlogsBtn.addEventListener('click', () => {
            const navBtn = document.querySelector('.sidebar-link[data-label="All Blogs"]');
            if (typeof navTo === 'function') navTo('all-blogs-section', navBtn);
        });
    }

    const allBlogsNewBtn = document.getElementById('allBlogsNewBtn');
    if (allBlogsNewBtn && allBlogsNewBtn.dataset.bound !== 'true') {
        allBlogsNewBtn.dataset.bound = 'true';
        allBlogsNewBtn.addEventListener('click', () => {
            if (typeof resetForm === 'function') resetForm();
            const navBtn = document.querySelector('.sidebar-link[data-label="Write Blog"]');
            if (typeof navTo === 'function') navTo('blogs', navBtn);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    const allBlogsAiBtn = document.getElementById('allBlogsAiStudioBtn');
    if (allBlogsAiBtn && allBlogsAiBtn.dataset.bound !== 'true') {
        allBlogsAiBtn.dataset.bound = 'true';
        allBlogsAiBtn.addEventListener('click', () => {
            const navBtn = document.querySelector('.sidebar-link[data-label="AI Blog Studio"]');
            if (typeof navTo === 'function') navTo('ai-blogs-section', navBtn);
        });
    }

    const allBlogsSearch = document.getElementById('allBlogsSearch');
    if (allBlogsSearch && allBlogsSearch.dataset.bound !== 'true') {
        allBlogsSearch.dataset.bound = 'true';
        allBlogsSearch.addEventListener('input', renderAllBlogsLibrary);
    }

    const allBlogsCatFilter = document.getElementById('allBlogsCategoryFilter');
    if (allBlogsCatFilter && allBlogsCatFilter.dataset.bound !== 'true') {
        allBlogsCatFilter.dataset.bound = 'true';
        allBlogsCatFilter.addEventListener('change', renderAllBlogsLibrary);
    }

    const allBlogsSort = document.getElementById('allBlogsSort');
    if (allBlogsSort && allBlogsSort.dataset.bound !== 'true') {
        allBlogsSort.dataset.bound = 'true';
        allBlogsSort.addEventListener('change', renderAllBlogsLibrary);
    }

    document.querySelectorAll('[data-blog-status-filter]').forEach((btn) => {
        if (btn.dataset.bound === 'true') return;
        btn.dataset.bound = 'true';
        btn.addEventListener('click', () => {
            blogLibraryStatusFilter = btn.dataset.blogStatusFilter || 'all';
            document.querySelectorAll('[data-blog-status-filter]').forEach((b) => b.classList.toggle('active', b === btn));
            renderAllBlogsLibrary();
        });
    });

    const viewToggleBtn = document.getElementById('allBlogsViewToggleBtn');
    if (viewToggleBtn && viewToggleBtn.dataset.bound !== 'true') {
        viewToggleBtn.dataset.bound = 'true';
        viewToggleBtn.addEventListener('click', () => {
            blogLibraryListView = !blogLibraryListView;
            viewToggleBtn.innerHTML = blogLibraryListView
                ? '<i class="ri-layout-grid-line"></i> Grid View'
                : '<i class="ri-list-check-2"></i> List View';
            renderAllBlogsLibrary();
        });
    }

    const quickSelectBtn = document.getElementById('allBlogsQuickSelectToggle');
    if (quickSelectBtn && quickSelectBtn.dataset.bound !== 'true') {
        quickSelectBtn.dataset.bound = 'true';
        quickSelectBtn.addEventListener('click', () => {
            blogLibrarySelectMode = !blogLibrarySelectMode;
            if (!blogLibrarySelectMode) {
                selectedBlogIds.clear();
            }
            renderAllBlogsLibrary();
        });
    }

    const selectAllCb = document.getElementById('allBlogsSelectAll');
    if (selectAllCb && selectAllCb.dataset.bound !== 'true') {
        selectAllCb.dataset.bound = 'true';
        selectAllCb.addEventListener('change', () => {
            const visibleCheckboxes = Array.from(document.querySelectorAll('#blogsTable [data-select-blog-id]'));
            visibleCheckboxes.forEach((cb) => {
                const id = cb.dataset.selectBlogId;
                if (!id) return;
                if (selectAllCb.checked) selectedBlogIds.add(id);
                else selectedBlogIds.delete(id);
                cb.checked = selectAllCb.checked;
                cb.closest('.blog-archive-card')?.classList.toggle('is-selected', selectAllCb.checked);
            });
            updateAllBlogsBulkBarUI();
        });
    }

    const bulkCatSelectEl = document.getElementById('allBlogsBulkCatSelect');
    if (bulkCatSelectEl && bulkCatSelectEl.dataset.customBound !== 'true') {
        bulkCatSelectEl.dataset.customBound = 'true';
        bulkCatSelectEl.addEventListener('change', () => {
            if (bulkCatSelectEl.value !== '__custom__') return;
            const typed = formatBlogCategoryLabel(window.prompt('Enter custom category name (e.g. College News):', '') || '');
            if (!typed) {
                bulkCatSelectEl.value = 'General';
                return;
            }
            syncDynamicBlogCategorySelects([typed]);
            bulkCatSelectEl.value = typed;
        });
    }

    document.querySelectorAll('[data-bulk-blog-action]').forEach((btn) => {
        if (btn.dataset.bound === 'true') return;
        btn.dataset.bound = 'true';
        btn.addEventListener('click', async () => {
            const action = btn.dataset.bulkBlogAction;
            const ids = [...selectedBlogIds];
            if (!ids.length) {
                alert('Pehle kam se kam 1 blog select karein.');
                return;
            }
            let category = '';
            if (action === 'category') {
                const rawBulkCat = document.getElementById('allBlogsBulkCatSelect')?.value || 'General';
                if (rawBulkCat === '__custom__') {
                    const typed = formatBlogCategoryLabel(window.prompt('Enter custom category name (e.g. College News):', '') || '');
                    if (!typed) return;
                    syncDynamicBlogCategorySelects([typed]);
                    document.getElementById('allBlogsBulkCatSelect').value = typed;
                    category = typed;
                } else {
                    category = rawBulkCat;
                }
            }
            if (action === 'delete' && !confirm(`Delete ${ids.length} selected blog(s)? Yeh action undo nahi hoga.`)) {
                return;
            }

            const oldHtml = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = 'Working...';
            try {
                const res = await fetch('/api/admin/blogs/bulk', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ids, action, ...(category ? { category } : {}) })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) {
                    selectedBlogIds.clear();
                    blogLibrarySelectMode = false;
                    await fetchBlogs();
                } else {
                    alert('Error: ' + (data.error || 'Bulk action failed'));
                }
            } catch (_e) {
                alert('Network error running bulk action');
            } finally {
                btn.disabled = false;
                btn.innerHTML = oldHtml;
            }
        });
    });

    const blogsTableEl = document.getElementById('blogsTable');
    if (blogsTableEl && blogsTableEl.dataset.copyBound !== 'true') {
        blogsTableEl.dataset.copyBound = 'true';
        blogsTableEl.addEventListener('change', (event) => {
            const cb = event.target.closest('[data-select-blog-id]');
            if (!cb) return;
            const id = cb.dataset.selectBlogId;
            if (!id) return;
            if (cb.checked) selectedBlogIds.add(id);
            else selectedBlogIds.delete(id);
            cb.closest('.blog-archive-card')?.classList.toggle('is-selected', cb.checked);
            updateAllBlogsBulkBarUI();
        });

        blogsTableEl.addEventListener('click', async (event) => {
            const copyBtn = event.target.closest('[data-copy-blog-slug]');
            if (copyBtn) {
                const slug = copyBtn.dataset.copyBlogSlug;
                if (!slug) return;
                await copyTextWithButtonFeedback(`${window.location.origin}/blog/${encodeURIComponent(slug)}`, copyBtn, 'Copy blog URL:');
                return;
            }

            const captionBtn = event.target.closest('[data-copy-blog-caption]');
            if (captionBtn) {
                await copyTextWithButtonFeedback(captionBtn.dataset.copyBlogCaption || '', captionBtn, 'Copy Social Caption:');
                return;
            }

            const toggleStatusBtn = event.target.closest('[data-toggle-blog-status-id]');
            if (toggleStatusBtn) {
                const id = toggleStatusBtn.dataset.toggleBlogStatusId;
                const nextStatus = toggleStatusBtn.dataset.nextStatus === 'Draft' ? 'Draft' : 'Published';
                toggleStatusBtn.disabled = true;
                try {
                    const res = await fetch(`/api/admin/blogs/${encodeURIComponent(id)}/status`, {
                        method: 'PATCH',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: nextStatus })
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok && data.success) {
                        const target = allBlogs.find((b) => String(b._id) === String(id));
                        if (target) target.status = nextStatus;
                        renderAllBlogsLibrary();
                    } else {
                        alert('Error: ' + (data.error || 'Status update failed'));
                    }
                } catch (_e) {
                    alert('Failed to update blog status');
                } finally {
                    toggleStatusBtn.disabled = false;
                }
                return;
            }

            const refreshBtn = event.target.closest('[data-ai-refresh-blog-id]');
            if (refreshBtn) {
                const id = refreshBtn.dataset.aiRefreshBlogId;
                const target = allBlogs.find((b) => String(b._id) === String(id));
                const title = target?.title || 'this blog';
                if (!confirm(`✨ AI Refresh "${title}" for 2026?\n\nIsse fresh facts, upgraded SEO content aur FAQs update honge — URL slug aur total views safe rahenge.`)) {
                    return;
                }
                const oldHtml = refreshBtn.innerHTML;
                refreshBtn.disabled = true;
                refreshBtn.innerHTML = '<i class="ri-loader-4-line ri-spin"></i>';
                try {
                    const res = await fetch(`/api/admin/blogs/${encodeURIComponent(id)}/ai-refresh`, {
                        method: 'POST',
                        credentials: 'include'
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok && data.success) {
                        await fetchBlogs();
                        alert('✅ ' + (data.message || 'Blog AI-refreshed successfully!'));
                    } else {
                        alert('Error: ' + (data.error || 'AI refresh failed'));
                    }
                } catch (_e) {
                    alert('AI Refresh network error');
                } finally {
                    refreshBtn.disabled = false;
                    refreshBtn.innerHTML = oldHtml;
                }
            }
        });
    }

    bindAiBlogEvents();
}

let latestAutoBlogState = null;
let aiTrackerCountdownTimer = null;
let aiTrackerHistoryFilter = 'all';
let aiTrackerAutoRefreshFiredForIso = '';

function formatAiIntervalLabel(mins) {
    const m = Number(mins || 1440);
    if (m === 30) return 'Every 30 Minutes';
    if (m === 60) return 'Every 1 Hour';
    if (m === 180) return 'Every 3 Hours';
    if (m === 360) return 'Every 6 Hours';
    if (m === 720) return 'Every 12 Hours';
    if (m === 1440) return 'Every 24 Hours (Daily)';
    if (m === 2880) return 'Every 48 Hours (2 Days)';
    if (m === 10080) return 'Every 7 Days (Weekly)';
    if (m % 60 === 0 && m >= 60) return `Every ${m / 60} Hours`;
    return `Every ${m} Minutes`;
}

function formatAiCountdown(targetIso) {
    if (!targetIso) return 'Not scheduled';
    const diffMs = new Date(targetIso).getTime() - Date.now();
    if (!Number.isFinite(diffMs)) return 'Not scheduled';
    if (diffMs <= 0) return 'Due now (running soon)';
    const totalSec = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (days > 0) return `${days}d ${hrs}h ${mins}m`;
    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
    return `${mins}m ${secs}s`;
}

function updateAiSchedulerCountdowns() {
    const config = latestAutoBlogState?.config;
    const isEnabled = Boolean(config?.enabled);
    const nextRunAt = config?.nextRunAt || null;
    const stripCd = document.getElementById('aiStripCountdown');
    const trackCdVal = document.getElementById('aiTrackCountdownVal');
    const trackCdSub = document.getElementById('aiTrackCountdownSub');

    if (!isEnabled || !nextRunAt) {
        if (stripCd) stripCd.textContent = 'Paused';
        if (trackCdVal) trackCdVal.textContent = 'Paused';
        if (trackCdSub) trackCdSub.textContent = 'Enable scheduler to start timer';
        return;
    }

    const cdText = formatAiCountdown(nextRunAt);
    const exactTime = formatAdminDateTime(nextRunAt);
    if (stripCd) stripCd.textContent = `${cdText} (${exactTime})`;
    if (trackCdVal) trackCdVal.textContent = cdText;
    if (trackCdSub) trackCdSub.textContent = exactTime;

    const diffMs = new Date(nextRunAt).getTime() - Date.now();
    if (diffMs <= -5000 && aiTrackerAutoRefreshFiredForIso !== String(nextRunAt)) {
        aiTrackerAutoRefreshFiredForIso = String(nextRunAt);
        fetchAutoBlogConfig();
    }
}

function startAiSchedulerCountdownTicker() {
    if (aiTrackerCountdownTimer) clearInterval(aiTrackerCountdownTimer);
    updateAiSchedulerCountdowns();
    aiTrackerCountdownTimer = setInterval(updateAiSchedulerCountdowns, 1000);
}

function formatAiDurationMs(ms) {
    const val = Number(ms || 0);
    if (!Number.isFinite(val) || val <= 0) return '';
    return val >= 1000 ? `${(val / 1000).toFixed(1)}s` : `${Math.round(val)}ms`;
}

function renderAiExecutionStepsHtml(steps = [], totalDurationMs = 0) {
    const list = Array.isArray(steps) ? steps : [];
    if (!list.length) {
        return '<div style="font-size:0.78rem;color:#64748b;padding:4px 0;">Detailed step-by-step AI trace is recorded for all newly generated runs.</div>';
    }
    const header = totalDurationMs
        ? `<div style="font-size:0.76rem;font-weight:700;color:#475569;">⏱️ Total Pipeline Time: ${escapeHtml(formatAiDurationMs(totalDurationMs))} &nbsp;•&nbsp; ${list.length} step${list.length === 1 ? '' : 's'}</div>`
        : '';
    return header + list.map((step, sIdx) => {
        const st = String(step?.status || 'success').toLowerCase();
        const dur = formatAiDurationMs(step?.durationMs);
        const resp = String(step?.responsePreview || '').trim();
        return `
            <div class="ai-trace-step ${st === 'failed' ? 'failed' : ''}">
                <div class="ai-trace-step-head">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <span class="ai-trace-pill ${escapeHtml(st)}">${escapeHtml(st)}</span>
                        <strong style="color:#0f172a;">${sIdx + 1}. ${escapeHtml(step?.stage || 'AI Step')}</strong>
                        <span style="color:#4f46e5;font-weight:700;">${escapeHtml(step?.actor || 'AI')}</span>
                    </div>
                    ${dur ? `<span style="font-size:0.73rem;color:#64748b;font-weight:700;">${escapeHtml(dur)}</span>` : ''}
                </div>
                ${step?.summary ? `<div style="font-size:0.78rem;color:#334155;margin-top:5px;">${escapeHtml(step.summary)}</div>` : ''}
                ${resp ? `<pre class="ai-trace-response">${escapeHtml(resp)}</pre>` : ''}
            </div>
        `;
    }).join('');
}

function renderAiTrackerHistoryList() {
    const container = document.getElementById('aiTrackerHistoryList');
    if (!container) return;
    const history = Array.isArray(latestAutoBlogState?.config?.history) ? latestAutoBlogState.config.history : [];
    const searchQuery = String(document.getElementById('aiTrackerHistorySearch')?.value || '').trim().toLowerCase();

    const filtered = history.filter((item) => {
        const isFailed = item?.outcome === 'failed' || item?.status === 'Failed';
        if (aiTrackerHistoryFilter === 'scheduled' && item?.source !== 'scheduled') return false;
        if (aiTrackerHistoryFilter === 'manual' && item?.source === 'scheduled') return false;
        if (aiTrackerHistoryFilter === 'failed' && !isFailed) return false;
        if (searchQuery) {
            const hay = `${item?.title || ''} ${item?.topic || ''} ${item?.category || ''} ${item?.writerModel || ''} ${item?.verifierModel || ''} ${item?.errorMessage || ''}`.toLowerCase();
            if (!hay.includes(searchQuery)) return false;
        }
        return true;
    });

    if (!filtered.length) {
        container.innerHTML = '<div style="font-size:0.84rem;color:#64748b;padding:12px 0;">No matching AI blog runs found.</div>';
        return;
    }

    container.innerHTML = filtered.map((item, idx) => {
        const isFailed = item?.outcome === 'failed' || item?.status === 'Failed';
        const thumbHtml = item?.image
            ? `<img src="${escapeHtml(item.image)}" class="ai-history-thumb" alt="Cover" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
            : `<div class="ai-history-thumb" style="display:flex;align-items:center;justify-content:center;font-size:1.1rem;">${isFailed ? '⚠️' : '📝'}</div>`;
        const badgeVariant = isFailed ? 'rejected' : (item?.status || 'Published');
        const badgeLabel = isFailed
            ? `${item?.source === 'scheduled' ? 'Auto' : 'Manual'} • Failed`
            : `${item?.source === 'scheduled' ? 'Auto' : 'Manual'} • ${item?.status || 'Published'}`;
        const steps = Array.isArray(item?.executionSteps) ? item.executionSteps : [];
        const durText = formatAiDurationMs(item?.durationMs);
        const traceId = `aiTraceDrawer_${idx}`;

        return `
            <div class="ai-blog-history-item" style="${isFailed ? 'border-color:#fecaca;background:#fffafa;' : ''}">
                <div style="display:flex;gap:12px;align-items:flex-start;flex:1;min-width:220px;">
                    ${thumbHtml}
                    <div style="flex:1;min-width:160px;">
                        <div style="font-weight:700;color:#0f172a;font-size:0.9rem;">${escapeHtml(item.title || item.topic || 'AI Blog')}</div>
                        ${item.topic && item.title && item.topic !== item.title ? `<div style="font-size:0.75rem;color:#64748b;margin-top:2px;">Topic: ${escapeHtml(item.topic)}</div>` : ''}
                        ${isFailed
                            ? `<div style="font-size:0.78rem;color:#b91c1c;margin-top:4px;font-weight:600;">Error: ${escapeHtml(item.errorMessage || 'Generation failed')}</div>`
                            : `<div style="font-size:0.78rem;color:#475569;margin-top:4px;">
                                <strong>Writer:</strong> ${escapeHtml(item.writerModel || 'AI')} &nbsp;→&nbsp; <strong>Verifier:</strong> ${escapeHtml(item.verifierModel || 'AI')}
                                ${item.category ? ` &nbsp;|&nbsp; <strong>Cat:</strong> ${escapeHtml(item.category)}` : ''}
                                ${item.wordCount ? ` &nbsp;|&nbsp; <strong>Words:</strong> ${escapeHtml(String(item.wordCount))}` : ''}
                                ${Number.isFinite(Number(item.inlineImageCount)) ? ` &nbsp;|&nbsp; <strong>Photos:</strong> ${escapeHtml(String(item.inlineImageCount + (item.image ? 1 : 0)))}` : ''}
                                ${durText ? ` &nbsp;|&nbsp; <strong>Time:</strong> ${escapeHtml(durText)}` : ''}
                            </div>`
                        }
                        ${item.researchProvider && !isFailed ? `<div style="font-size:0.74rem;color:#64748b;margin-top:2px;">Research: ${escapeHtml(item.researchProvider)}</div>` : ''}
                        ${item.verificationNotes && !isFailed ? `<div style="font-size:0.74rem;color:#475569;margin-top:2px;"><em>Verifier Note:</em> ${escapeHtml(item.verificationNotes)}</div>` : ''}
                    </div>
                </div>
                <div style="text-align:right;font-size:0.76rem;color:#64748b;">
                    <div>${renderModernStatusBadge(badgeVariant, badgeLabel)}</div>
                    <div style="margin-top:6px;">${formatAdminDateTime(item.createdAt)}</div>
                    <div style="display:flex;gap:8px;justify-content:flex-end;align-items:center;margin-top:6px;flex-wrap:wrap;">
                        ${!isFailed ? `<button type="button" class="ai-tracker-btn-ghost" data-copy-ai-caption="${escapeHtml(item.socialCaption || buildAdminBlogFallbackCaption(item))}" style="padding:4px 9px;font-size:0.72rem;min-height:28px;" title="Copy Ready Social Caption">📱 Caption</button>` : ''}
                        <button type="button" class="ai-tracker-btn-ghost" data-toggle-ai-trace="${traceId}" data-closed-label="🔍 AI Trace &amp; Responses ${steps.length ? `(${steps.length})` : ''}" style="padding:4px 9px;font-size:0.72rem;min-height:28px;">
                            🔍 AI Trace &amp; Responses ${steps.length ? `(${steps.length})` : ''}
                        </button>
                        ${item.slug ? `<a href="/blog/${encodeURIComponent(item.slug)}" target="_blank" rel="noopener" style="color:#4f46e5;font-weight:700;text-decoration:none;">Open Blog ↗</a>` : ''}
                    </div>
                </div>
                <div id="${traceId}" class="ai-trace-drawer" style="display:none;">
                    ${renderAiExecutionStepsHtml(steps, item?.durationMs)}
                </div>
            </div>
        `;
    }).join('');
}

function renderAiBlogConfigUI(payloadOrConfig, capabilitiesArg) {
    if (!payloadOrConfig) return;
    const isFullPayload = Boolean(payloadOrConfig.config);
    const config = isFullPayload ? payloadOrConfig.config : payloadOrConfig;
    const capabilities = capabilitiesArg || payloadOrConfig.capabilities || latestAutoBlogState?.capabilities;
    const upcomingSchedule = isFullPayload
        ? (Array.isArray(payloadOrConfig.upcomingSchedule) ? payloadOrConfig.upcomingSchedule : [])
        : [];
    const stats = isFullPayload ? (payloadOrConfig.stats || null) : null;
    const blogAnalytics = isFullPayload
        ? (payloadOrConfig.blogAnalytics || latestAutoBlogState?.blogAnalytics || null)
        : (latestAutoBlogState?.blogAnalytics || null);
    const isWorkerRunning = Boolean(isFullPayload ? payloadOrConfig.isWorkerRunning : false);

    latestAutoBlogState = {
        config,
        capabilities,
        upcomingSchedule,
        stats,
        blogAnalytics,
        isWorkerRunning
    };

    const researchBar = document.getElementById('aiResearchStatusBar');
    if (researchBar) {
        const caps = capabilities || {};
        const pills = [
            { label: 'Serper Search', ok: Boolean(caps.serper) },
            { label: 'Tavily Reddit', ok: Boolean(caps.tavily) },
            { label: 'News + Wiki + Vision Guard', ok: caps.googleNewsAndJina !== false },
            { label: 'Image Mirror', ok: Boolean(caps.canMirrorImages) },
            { label: 'WA Alert Ready', ok: Boolean(caps.hasAdminWhatsapp || config.whatsappAlertNumber) }
        ];
        researchBar.innerHTML = pills.map((p) =>
            `<span class="ai-api-pill ${p.ok ? 'active' : ''}">${p.ok ? '●' : '○'} ${escapeHtml(p.label)}</span>`
        ).join('');
    }

    const isEnabled = Boolean(config.enabled);
    const mins = Number(config.intervalMinutes || 1440);
    const queue = Array.isArray(config.topicQueue) ? config.topicQueue : [];
    const history = Array.isArray(config.history) ? config.history : [];

    // Update top always-visible Scheduler Strip
    const stripPill = document.getElementById('aiStripStatusPill');
    const stripBusy = document.getElementById('aiStripBusyPill');
    const stripQueue = document.getElementById('aiStripQueue');
    const stripLastRun = document.getElementById('aiStripLastRun');
    const stripToggleBtn = document.getElementById('aiStripToggleBtn');
    if (stripPill) {
        stripPill.textContent = isEnabled ? `Scheduler: ON (${formatAiIntervalLabel(mins)})` : 'Scheduler: Off';
        stripPill.className = `modern-status-badge ${isEnabled ? 'completed' : 'draft'}`;
    }
    if (stripBusy) stripBusy.style.display = isWorkerRunning ? 'inline-flex' : 'none';
    if (stripQueue) stripQueue.textContent = queue.length ? `${queue.length} topic${queue.length === 1 ? '' : 's'} queued` : 'Auto-trending topics';
    if (stripLastRun) {
        stripLastRun.textContent = config.lastRunAt
            ? `${formatAdminDateTime(config.lastRunAt)}${config.lastStatus ? ` • ${config.lastStatus}` : ''}`
            : 'Never';
    }
    if (stripToggleBtn) {
        stripToggleBtn.innerHTML = isEnabled
            ? '<i class="ri-pause-circle-line"></i> Pause'
            : '<i class="ri-play-circle-line"></i> Enable';
    }

    const pill = document.getElementById('aiSchedulerStatusPill');
    const enabledEl = document.getElementById('aiScheduleEnabled');
    const intervalEl = document.getElementById('aiScheduleInterval');
    const customWrap = document.getElementById('aiScheduleCustomWrap');
    const customInput = document.getElementById('aiScheduleCustomMinutes');
    const nextRunInput = document.getElementById('aiScheduleNextRunInput');
    const rotModeEl = document.getElementById('aiScheduleRotationMode');
    const statusEl = document.getElementById('aiScheduleStatus');
    const lengthEl = document.getElementById('aiScheduleLength');
    const customWordsWrap = document.getElementById('aiScheduleCustomWordsWrap');
    const customWordsInput = document.getElementById('aiScheduleCustomWords');
    const toneEl = document.getElementById('aiScheduleTone');
    const liveResEl = document.getElementById('aiScheduleLiveResearch');
    const winEnabledEl = document.getElementById('aiScheduleWindowEnabled');
    const winStartEl = document.getElementById('aiScheduleStartHour');
    const winEndEl = document.getElementById('aiScheduleEndHour');
    const nicheEl = document.getElementById('aiScheduleNiche');
    const notesEl = document.getElementById('aiScheduleNotes');
    const queueEl = document.getElementById('aiScheduleQueue');
    const metaEl = document.getElementById('aiScheduleMetaInfo');
    const historyList = document.getElementById('aiBlogHistoryList');

    if (pill) {
        pill.textContent = isEnabled ? 'Scheduler: ON' : 'Scheduler: Off';
        pill.className = `modern-status-badge ${isEnabled ? 'completed' : 'draft'}`;
    }
    if (enabledEl) enabledEl.checked = isEnabled;

    const presetValues = ['30', '60', '180', '360', '720', '1440', '2880', '10080'];
    if (intervalEl) {
        if (presetValues.includes(String(mins))) {
            intervalEl.value = String(mins);
            if (customWrap) customWrap.style.display = 'none';
        } else {
            intervalEl.value = 'custom';
            if (customWrap) customWrap.style.display = 'block';
            if (customInput) customInput.value = String(mins);
        }
    }
    if (nextRunInput) {
        if (config.nextRunAt) {
            const d = new Date(config.nextRunAt);
            if (!isNaN(d.getTime())) {
                const pad = (n) => String(n).padStart(2, '0');
                nextRunInput.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
            }
        } else {
            nextRunInput.value = '';
        }
        nextRunInput.dataset.loadedValue = nextRunInput.value;
    }

    const selectedCats = Array.isArray(config.scheduleCategories) && config.scheduleCategories.length
        ? config.scheduleCategories
        : [config.defaultCategory || 'Digital Marketing'];
    renderAiScheduleCategoryChips(selectedCats);
    syncDynamicBlogCategorySelects(selectedCats);
    if (rotModeEl) rotModeEl.value = config.categoryRotationMode || 'round_robin';
    if (statusEl && config.defaultStatus) statusEl.value = config.defaultStatus;
    if (lengthEl) {
        const lenVal = config.defaultLength || 'medium';
        lengthEl.value = ['short', 'medium', 'long', 'comprehensive', 'custom'].includes(lenVal) ? lenVal : 'medium';
        if (customWordsWrap) customWordsWrap.style.display = lengthEl.value === 'custom' ? 'block' : 'none';
    }
    if (customWordsInput && config.defaultCustomWords) {
        customWordsInput.value = String(config.defaultCustomWords);
    }
    const schedMirrorEl = document.getElementById('aiScheduleMirrorImages');
    const schedWaEnabledEl = document.getElementById('aiScheduleWaAlerts');
    const schedWaNumEl = document.getElementById('aiScheduleWaNumber');

    if (toneEl && config.defaultTone) toneEl.value = config.defaultTone;
    if (liveResEl) liveResEl.checked = config.defaultUseLiveResearch !== false;
    if (schedMirrorEl) schedMirrorEl.checked = config.defaultMirrorImages !== false;
    if (schedWaEnabledEl) schedWaEnabledEl.checked = Boolean(config.whatsappAlertsEnabled);
    if (schedWaNumEl) schedWaNumEl.value = config.whatsappAlertNumber || '';
    if (winEnabledEl) winEnabledEl.checked = Boolean(config.activeWindowEnabled);
    if (winStartEl && config.activeStartHour !== undefined) winStartEl.value = String(config.activeStartHour);
    if (winEndEl && config.activeEndHour !== undefined) winEndEl.value = String(config.activeEndHour);
    const schedImgCountEl = document.getElementById('aiScheduleInlineImageCount');
    if (schedImgCountEl) {
        const cnt = Number(config.defaultInlineImageCount !== undefined ? config.defaultInlineImageCount : (config.defaultInlineImages === false ? 0 : 2));
        schedImgCountEl.value = String(Math.max(0, Math.min(5, Math.round(Number.isFinite(cnt) ? cnt : 2))));
    }
    if (nicheEl) nicheEl.value = config.nichePrompt || '';
    if (notesEl) notesEl.value = config.defaultNotes || '';
    if (queueEl) {
        queueEl.value = queue.join('\n');
        updateAiQueueCountBadge();
    }

    if (metaEl) {
        const nextText = isEnabled && config.nextRunAt ? formatAdminDateTime(config.nextRunAt) : 'Paused';
        const lastText = config.lastRunAt ? formatAdminDateTime(config.lastRunAt) : 'Never';
        metaEl.innerHTML = `<strong>Next Run:</strong> ${escapeHtml(nextText)} &nbsp;|&nbsp; <strong>Last Run:</strong> ${escapeHtml(lastText)}${config.lastStatus ? ` &nbsp;(${escapeHtml(config.lastStatus)})` : ''}`;
    }

    if (historyList) {
        if (!history.length) {
            historyList.innerHTML = '<div style="font-size:0.84rem;color:#64748b;padding:10px 0;">No AI blog generations yet.</div>';
        } else {
            historyList.innerHTML = history.slice(0, 10).map((item, idx) => {
                const isFailed = item?.outcome === 'failed' || item?.status === 'Failed';
                const steps = Array.isArray(item?.executionSteps) ? item.executionSteps : [];
                const schedTraceId = `aiSchedTraceDrawer_${idx}`;
                return `
                    <div class="ai-blog-history-item">
                        <div style="flex:1;min-width:200px;">
                            <div style="font-weight:700;color:#0f172a;font-size:0.9rem;">${escapeHtml(item.title || item.topic || 'AI Blog')}</div>
                            ${isFailed
                                ? `<div style="font-size:0.78rem;color:#b91c1c;margin-top:4px;">Error: ${escapeHtml(item.errorMessage || 'Failed')}</div>`
                                : `<div style="font-size:0.78rem;color:#475569;margin-top:4px;">
                                    <strong>Writer:</strong> ${escapeHtml(item.writerModel || 'AI')} &nbsp;→&nbsp; <strong>Verifier:</strong> ${escapeHtml(item.verifierModel || 'AI')}
                                    ${item.researchProvider ? ` &nbsp;|&nbsp; <strong>Research:</strong> ${escapeHtml(item.researchProvider)}` : ''}
                                    ${item.wordCount ? ` &nbsp;|&nbsp; <strong>Words:</strong> ${escapeHtml(String(item.wordCount))}` : ''}
                                </div>`
                            }
                            ${item.verificationNotes && !isFailed ? `<div style="font-size:0.76rem;color:#64748b;margin-top:3px;">${escapeHtml(item.verificationNotes)}</div>` : ''}
                        </div>
                        <div style="text-align:right;font-size:0.76rem;color:#64748b;">
                            <div>${renderModernStatusBadge(isFailed ? 'rejected' : (item.status || 'Published'), `${item.source === 'scheduled' ? 'Auto' : 'Manual'} • ${isFailed ? 'Failed' : (item.status || 'Published')}`)}</div>
                            <div style="margin-top:6px;">${formatAdminDateTime(item.createdAt)}</div>
                            <div style="display:flex;gap:8px;justify-content:flex-end;align-items:center;margin-top:6px;flex-wrap:wrap;">
                                ${!isFailed ? `<button type="button" class="ai-tracker-btn-ghost" data-copy-ai-caption="${escapeHtml(item.socialCaption || buildAdminBlogFallbackCaption(item))}" style="padding:3px 8px;font-size:0.71rem;min-height:26px;" title="Copy Ready Social Caption">📱 Caption</button>` : ''}
                                <button type="button" class="ai-tracker-btn-ghost" data-toggle-ai-trace="${schedTraceId}" data-closed-label="🔍 AI Trace ${steps.length ? `(${steps.length})` : ''}" style="padding:3px 8px;font-size:0.71rem;min-height:26px;">
                                    🔍 AI Trace ${steps.length ? `(${steps.length})` : ''}
                                </button>
                                ${item.slug ? `<a href="/blog/${encodeURIComponent(item.slug)}" target="_blank" rel="noopener" style="color:#4f46e5;font-weight:700;text-decoration:none;">Open Blog ↗</a>` : ''}
                            </div>
                        </div>
                        <div id="${schedTraceId}" class="ai-trace-drawer" style="display:none;">
                            ${renderAiExecutionStepsHtml(steps, item?.durationMs)}
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    // Populate Dedicated Schedule & Tracker Tab
    const computedStats = stats || {
        totalRuns: history.length,
        successRuns: history.filter((h) => h?.outcome !== 'failed' && h?.status !== 'Failed').length,
        failedRuns: history.filter((h) => h?.outcome === 'failed' || h?.status === 'Failed').length,
        scheduledRuns: history.filter((h) => h?.source === 'scheduled').length,
        manualRuns: history.filter((h) => h?.source !== 'scheduled').length,
        queuedTopicsCount: queue.length
    };

    const stateVal = document.getElementById('aiTrackStateVal');
    const stateSub = document.getElementById('aiTrackStateSub');
    const queueVal = document.getElementById('aiTrackQueueVal');
    const queueSub = document.getElementById('aiTrackQueueSub');
    const healthVal = document.getElementById('aiTrackHealthVal');
    const healthSub = document.getElementById('aiTrackHealthSub');
    const blueprintEl = document.getElementById('aiTrackerBlueprintText');
    const errBanner = document.getElementById('aiTrackerErrorBanner');
    const trackToggleBtn = document.getElementById('aiTrackerToggleBtn');
    const upcomingEl = document.getElementById('aiTrackerUpcomingList');

    if (stateVal) stateVal.textContent = isWorkerRunning ? '⏳ Running Now' : (isEnabled ? '🟢 Active' : '⏸️ Paused');
    if (stateSub) stateSub.textContent = formatAiIntervalLabel(mins);
    if (queueVal) queueVal.textContent = `${queue.length} Topic${queue.length === 1 ? '' : 's'}`;
    if (queueSub) queueSub.textContent = queue.length ? `Next: ${queue[0].slice(0, 38)}${queue[0].length > 38 ? '…' : ''}` : 'Auto-trending topic mode';
    if (healthVal) healthVal.textContent = `${computedStats.successRuns} Passed / ${computedStats.failedRuns} Failed`;
    if (healthSub) healthSub.textContent = `${computedStats.scheduledRuns} Auto-Scheduled • ${computedStats.manualRuns} Manual`;

    if (blueprintEl) {
        const imgCount = Number(config.defaultInlineImageCount !== undefined ? config.defaultInlineImageCount : (config.defaultInlineImages === false ? 0 : 2));
        const rotMap = { round_robin: 'Rotate Evenly', auto_match: 'Smart Match', random: 'Random Mix' };
        const rotLabel = rotMap[config.categoryRotationMode || 'round_robin'] || 'Rotate Evenly';
        const windowLabel = config.activeWindowEnabled
            ? ` • IST Window: ${String(config.activeStartHour ?? 9).padStart(2, '0')}:00–${String(config.activeEndHour ?? 22).padStart(2, '0')}:00`
            : '';
        blueprintEl.innerHTML = `<strong>Categories (${selectedCats.length}):</strong> ${escapeHtml(selectedCats.join(', '))} (${escapeHtml(rotLabel)}) &nbsp;|&nbsp; <strong>Status:</strong> ${escapeHtml(config.defaultStatus || 'Published')} &nbsp;|&nbsp; <strong>Length:</strong> ${escapeHtml(config.defaultLength || 'medium')} &nbsp;|&nbsp; <strong>Photos:</strong> ${imgCount}${escapeHtml(windowLabel)}<br><strong>Niche:</strong> ${escapeHtml(String(config.nichePrompt || '').slice(0, 100))}`;
    }
    if (errBanner) {
        if (config.lastError) {
            errBanner.style.display = 'block';
            errBanner.textContent = `Last Error: ${config.lastError}`;
        } else {
            errBanner.style.display = 'none';
            errBanner.textContent = '';
        }
    }
    if (trackToggleBtn) {
        trackToggleBtn.innerHTML = isEnabled
            ? '<i class="ri-pause-circle-line"></i> Pause Scheduler'
            : '<i class="ri-play-circle-line"></i> Enable Scheduler';
    }

    if (upcomingEl) {
        if (!isEnabled) {
            upcomingEl.innerHTML = '<div style="font-size:0.84rem;color:#64748b;padding:8px 0;">Scheduler abhi <strong>Paused</strong> hai. Upcoming timeline dekhne ke liye "Enable Scheduler" par click karein.</div>';
        } else if (!upcomingSchedule.length) {
            upcomingEl.innerHTML = '<div style="font-size:0.84rem;color:#64748b;padding:8px 0;">Calculating upcoming schedule slots...</div>';
        } else {
            upcomingEl.innerHTML = upcomingSchedule.map((slot, idx) => `
                <div class="ai-tracker-upcoming-row">
                    <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:200px;">
                        <span class="ai-tracker-slot-badge">#${slot.slotIndex}</span>
                        <div>
                            <div style="font-weight:700;font-size:0.86rem;color:#0f172a;">
                                ${slot.topic ? escapeHtml(slot.topic) : '<span style="color:#4f46e5;">✨ AI Auto-Picked Trending Topic</span>'}
                            </div>
                            <div style="font-size:0.75rem;color:#64748b;margin-top:2px;">
                                ${escapeHtml(slot.category)} • ${escapeHtml(slot.length)} • Auto-${escapeHtml(slot.status)}
                            </div>
                        </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;">
                        <div style="text-align:right;">
                            <div style="font-size:0.8rem;font-weight:700;color:#1e293b;">${escapeHtml(formatAdminDateTime(slot.scheduledAt))}</div>
                            <div style="font-size:0.73rem;color:#4f46e5;font-weight:600;">in ${escapeHtml(formatAiCountdown(slot.scheduledAt))}</div>
                        </div>
                        ${slot.topic ? `<button type="button" class="ai-tracker-btn-ghost" data-remove-queue-idx="${idx}" title="Remove from queue" style="padding:5px 9px;color:#dc2626;border-color:#fecaca;">✕</button>` : ''}
                    </div>
                </div>
            `).join('');
        }
    }

    renderAiTrackerHistoryList();

    const analyticsSummaryEl = document.getElementById('aiAnalyticsSummaryLine');
    const topBlogsEl = document.getElementById('aiTopBlogsList');
    if (analyticsSummaryEl && blogAnalytics) {
        analyticsSummaryEl.innerHTML = `Total Reads: <strong>${Number(blogAnalytics.totalViews || 0).toLocaleString('en-IN')}</strong> &nbsp;|&nbsp; 🤖 AI: <strong>${blogAnalytics.aiBlogsCount || 0}</strong> blogs (${Number(blogAnalytics.aiTotalViews || 0).toLocaleString('en-IN')} views) &nbsp;|&nbsp; ✍️ Manual: <strong>${blogAnalytics.manualBlogsCount || 0}</strong> blogs (${Number(blogAnalytics.manualTotalViews || 0).toLocaleString('en-IN')} views)`;
    }
    if (topBlogsEl) {
        const topList = Array.isArray(blogAnalytics?.topBlogs) ? blogAnalytics.topBlogs : [];
        if (!topList.length) {
            topBlogsEl.innerHTML = '<div style="font-size:0.84rem;color:#64748b;padding:8px 0;">Abhi views track hona start hue hain. Jaise readers blogs padhenge, Top 5 Performing posts yahan dikhenge.</div>';
        } else {
            topBlogsEl.innerHTML = topList.map((b, i) => `
                <div class="ai-top-blog-row">
                    <div style="display:flex;align-items:center;gap:10px;min-width:180px;flex:1;">
                        <span class="ai-tracker-slot-badge">#${i + 1}</span>
                        <div style="min-width:0;">
                            <div style="font-weight:700;font-size:0.86rem;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:380px;">${escapeHtml(b.title || 'Untitled')}</div>
                            <div style="font-size:0.74rem;color:#64748b;margin-top:2px;">${b.aiGenerated ? '🤖 AI' : '✍️ Manual'} • ${escapeHtml(b.category || 'General')} • ${escapeHtml(b.status || 'Published')}</div>
                        </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;">
                        <span style="font-size:0.82rem;font-weight:800;color:#4f46e5;">👁️ ${Number(b.views || 0).toLocaleString('en-IN')}</span>
                        ${b.slug ? `<a href="/blog/${encodeURIComponent(b.slug)}" target="_blank" rel="noopener" style="font-size:0.76rem;color:#4f46e5;font-weight:700;text-decoration:none;">Open ↗</a>` : ''}
                    </div>
                </div>
            `).join('');
        }
    }

    startAiSchedulerCountdownTicker();
}

async function fetchAutoBlogConfig() {
    try {
        const res = await fetch('/api/admin/blogs/auto-config', { credentials: 'include' });
        const data = await res.json();
        if (res.ok && data.success) {
            renderAiBlogConfigUI(data, data.capabilities);
        }
    } catch (e) {
        console.error('Failed to fetch auto-blog config:', e);
    }
}

async function toggleAiSchedulerEnabled() {
    const currentlyEnabled = Boolean(latestAutoBlogState?.config?.enabled);
    const nextEnabled = !currentlyEnabled;
    try {
        const res = await fetch('/api/admin/blogs/auto-config', {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: nextEnabled })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
            renderAiBlogConfigUI(data);
        } else {
            alert('Error: ' + (data.error || 'Could not update scheduler state'));
        }
    } catch (_e) {
        alert('Server error while toggling scheduler');
    }
}

async function runNextScheduledBlogNow(triggerBtn) {
    if (!confirm('Next scheduled AI blog slot ko abhi run karna hai? (Queue ka agla topic ya auto-topic post hoga)')) return;
    const oldHtml = triggerBtn ? triggerBtn.innerHTML : '';
    if (triggerBtn) {
        triggerBtn.disabled = true;
        triggerBtn.innerHTML = '<i class="ri-loader-4-line ri-spin"></i> Running Slot...';
    }
    try {
        const res = await fetch('/api/admin/blogs/auto-run-now', {
            method: 'POST',
            credentials: 'include'
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Scheduled run failed');
        }
        renderAiBlogConfigUI(data);
        await fetchBlogs();
        alert('✅ ' + (data.message || 'Scheduled AI blog posted!'));
    } catch (err) {
        await fetchAutoBlogConfig();
        alert('❌ ' + (err.message || 'Scheduled run failed'));
    } finally {
        if (triggerBtn) {
            triggerBtn.disabled = false;
            triggerBtn.innerHTML = oldHtml;
        }
    }
}

function switchAiBlogTab(tabName) {
    document.querySelectorAll('.ai-blog-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.aiTab === tabName));
    const instantPane = document.getElementById('aiTabInstant');
    const schedulePane = document.getElementById('aiTabSchedule');
    const trackerPane = document.getElementById('aiTabTracker');
    if (instantPane) instantPane.style.display = tabName === 'instant' ? 'block' : 'none';
    if (schedulePane) schedulePane.style.display = tabName === 'schedule' ? 'block' : 'none';
    if (trackerPane) trackerPane.style.display = tabName === 'tracker' ? 'block' : 'none';
    if (tabName === 'schedule' || tabName === 'tracker') fetchAutoBlogConfig();
}

function getSelectedScheduleCategories() {
    const picked = Array.from(document.querySelectorAll('input[name="aiSchedCat"]:checked')).map((cb) => cb.value);
    return picked.length ? picked : ['Digital Marketing'];
}

function updateAiQueueCountBadge() {
    const queueEl = document.getElementById('aiScheduleQueue');
    const badge = document.getElementById('aiQueueCountBadge');
    if (!queueEl || !badge) return;
    const lines = queueEl.value.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
    badge.textContent = `${lines.length} Topic${lines.length === 1 ? '' : 's'} Queued`;
    badge.className = `modern-status-badge ${lines.length ? 'completed' : 'draft'}`;
}

function appendTopicsToQueue(entries = []) {
    const queueEl = document.getElementById('aiScheduleQueue');
    if (!queueEl) return;
    const existing = queueEl.value.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
    const existingLower = new Set(existing.map((e) => e.toLowerCase()));
    entries.forEach((raw) => {
        const clean = String(raw || '').trim();
        if (clean && !existingLower.has(clean.toLowerCase())) {
            existing.push(clean);
            existingLower.add(clean.toLowerCase());
        }
    });
    queueEl.value = existing.join('\n');
    updateAiQueueCountBadge();
}
function bindAiBlogEvents() {
    const aiSectionEl = document.getElementById('ai-blogs-section');
    if (aiSectionEl && aiSectionEl.dataset.captionBound !== 'true') {
        aiSectionEl.dataset.captionBound = 'true';
        aiSectionEl.addEventListener('click', async (event) => {
            const capBtn = event.target.closest('[data-copy-ai-caption]');
            if (!capBtn) return;
            await copyTextWithButtonFeedback(capBtn.dataset.copyAiCaption || '', capBtn, 'Copy Social Caption:');
        });
    }

    const topicInputEl = document.getElementById('aiBlogTopic');
    const dupWarnEl = document.getElementById('aiTopicDupWarning');
    if (topicInputEl && topicInputEl.dataset.dupBound !== 'true') {
        topicInputEl.dataset.dupBound = 'true';
        let dupTimer = null;
        topicInputEl.addEventListener('input', () => {
            clearTimeout(dupTimer);
            const val = String(topicInputEl.value || '').trim();
            if (val.length < 6) {
                if (dupWarnEl) { dupWarnEl.style.display = 'none'; dupWarnEl.innerHTML = ''; }
                return;
            }
            dupTimer = setTimeout(async () => {
                try {
                    const res = await fetch('/api/admin/blogs/check-topic-similarity', {
                        method: 'POST',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ topic: val })
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!dupWarnEl) return;
                    if (res.ok && data.success && data.isDuplicate) {
                        dupWarnEl.style.display = 'block';
                        dupWarnEl.innerHTML = `⚠️ <strong>Similar Topic Already Exists (${Math.round(Number(data.score || 0) * 100)}% overlap):</strong> "${escapeHtml(data.matchedTitle || '')}" — duplicate content / SEO cannibalization se bachne ke liye angle change karein.`;
                    } else {
                        dupWarnEl.style.display = 'none';
                        dupWarnEl.innerHTML = '';
                    }
                } catch (_e) { }
            }, 420);
        });
    }

    const catChipsWrap = document.getElementById('aiScheduleCategoryChips');
    if (catChipsWrap && catChipsWrap.dataset.bound !== 'true') {
        catChipsWrap.dataset.bound = 'true';
        catChipsWrap.addEventListener('change', (event) => {
            const cb = event.target.closest('input[name="aiSchedCat"]');
            if (!cb) return;
            const checkedCount = document.querySelectorAll('input[name="aiSchedCat"]:checked').length;
            if (checkedCount === 0) {
                cb.checked = true;
            }
            cb.closest('.ai-cat-chip')?.classList.toggle('selected', cb.checked);
        });
    }

    const selectAllCatsBtn = document.getElementById('aiScheduleSelectAllCatsBtn');
    if (selectAllCatsBtn && selectAllCatsBtn.dataset.bound !== 'true') {
        selectAllCatsBtn.dataset.bound = 'true';
        selectAllCatsBtn.addEventListener('click', () => {
            const allBoxes = Array.from(document.querySelectorAll('input[name="aiSchedCat"]'));
            const allChecked = allBoxes.every((cb) => cb.checked);
            allBoxes.forEach((cb, idx) => {
                cb.checked = allChecked ? idx === 0 : true;
                cb.closest('.ai-cat-chip')?.classList.toggle('selected', cb.checked);
            });
            selectAllCatsBtn.textContent = allChecked ? 'Select All' : 'Reset to 1';
        });
    }

    const addSchedCatBtn = document.getElementById('aiScheduleAddCatBtn');
    const newSchedCatInput = document.getElementById('aiScheduleNewCatInput');
    const handleAddScheduleCat = () => {
        const cleanCat = formatBlogCategoryLabel(newSchedCatInput?.value || '');
        if (!cleanCat) return;
        const currentPicked = getSelectedScheduleCategories();
        if (!currentPicked.some((c) => c.toLowerCase() === cleanCat.toLowerCase())) {
            currentPicked.push(cleanCat);
        }
        renderAiScheduleCategoryChips(currentPicked);
        syncDynamicBlogCategorySelects(currentPicked);
        if (newSchedCatInput) newSchedCatInput.value = '';
    };
    if (addSchedCatBtn && addSchedCatBtn.dataset.bound !== 'true') {
        addSchedCatBtn.dataset.bound = 'true';
        addSchedCatBtn.addEventListener('click', handleAddScheduleCat);
    }
    if (newSchedCatInput && newSchedCatInput.dataset.bound !== 'true') {
        newSchedCatInput.dataset.bound = 'true';
        newSchedCatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleAddScheduleCat();
            }
        });
    }

    const queueTextarea = document.getElementById('aiScheduleQueue');
    if (queueTextarea && queueTextarea.dataset.bound !== 'true') {
        queueTextarea.dataset.bound = 'true';
        queueTextarea.addEventListener('input', updateAiQueueCountBadge);
    }

    const quickAddBtn = document.getElementById('aiQueueQuickAddBtn');
    const quickTopicInput = document.getElementById('aiQueueQuickTopic');
    const quickCatSelect = document.getElementById('aiQueueQuickCategory');
    if (quickCatSelect && quickCatSelect.dataset.customBound !== 'true') {
        quickCatSelect.dataset.customBound = 'true';
        quickCatSelect.addEventListener('change', () => {
            if (quickCatSelect.value !== '__custom__') return;
            const typed = formatBlogCategoryLabel(window.prompt('Enter custom category for queue:', '') || '');
            if (!typed) {
                quickCatSelect.value = '';
                return;
            }
            syncDynamicBlogCategorySelects([typed]);
            quickCatSelect.value = typed;
        });
    }
    const handleQuickAdd = () => {
        const topicText = String(quickTopicInput?.value || '').trim();
        if (!topicText) return;
        const rawQuickCat = String(quickCatSelect?.value || '').trim();
        const cat = rawQuickCat === '__custom__' ? '' : rawQuickCat;
        appendTopicsToQueue([cat ? `${cat} | ${topicText}` : topicText]);
        if (quickTopicInput) quickTopicInput.value = '';
        quickTopicInput?.focus();
    };
    if (quickAddBtn && quickAddBtn.dataset.bound !== 'true') {
        quickAddBtn.dataset.bound = 'true';
        quickAddBtn.addEventListener('click', handleQuickAdd);
    }
    if (quickTopicInput && quickTopicInput.dataset.bound !== 'true') {
        quickTopicInput.dataset.bound = 'true';
        quickTopicInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleQuickAdd();
            }
        });
    }

    const shuffleBtn = document.getElementById('aiShuffleQueueBtn');
    if (shuffleBtn && shuffleBtn.dataset.bound !== 'true') {
        shuffleBtn.dataset.bound = 'true';
        shuffleBtn.addEventListener('click', () => {
            const el = document.getElementById('aiScheduleQueue');
            if (!el) return;
            const lines = el.value.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
            for (let i = lines.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [lines[i], lines[j]] = [lines[j], lines[i]];
            }
            el.value = lines.join('\n');
            updateAiQueueCountBadge();
        });
    }

    const clearQueueBtn = document.getElementById('aiClearQueueBtn');
    if (clearQueueBtn && clearQueueBtn.dataset.bound !== 'true') {
        clearQueueBtn.dataset.bound = 'true';
        clearQueueBtn.addEventListener('click', () => {
            const el = document.getElementById('aiScheduleQueue');
            if (!el || !el.value.trim()) return;
            if (!confirm('Topic Queue ko clear karna hai?')) return;
            el.value = '';
            updateAiQueueCountBadge();
        });
    }

    const suggestBtn = document.getElementById('aiSuggestTopicsBtn');
    const suggestBox = document.getElementById('aiSuggestTopicsBox');
    if (suggestBtn && suggestBtn.dataset.bound !== 'true') {
        suggestBtn.dataset.bound = 'true';
        suggestBtn.addEventListener('click', async () => {
            const categories = getSelectedScheduleCategories();
            const nichePrompt = document.getElementById('aiScheduleNiche')?.value || '';
            suggestBtn.disabled = true;
            const oldHtml = suggestBtn.innerHTML;
            suggestBtn.innerHTML = '<i class="ri-loader-4-line ri-spin"></i> Thinking...';
            try {
                const res = await fetch('/api/admin/blogs/suggest-topics', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ categories, nichePrompt, count: 6 })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success || !Array.isArray(data.suggestions)) {
                    throw new Error(data.error || 'Could not suggest topics');
                }
                if (suggestBox) {
                    suggestBox.style.display = 'flex';
                    suggestBox.innerHTML = `
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                            <strong style="font-size:0.82rem;color:#3730a3;">✨ AI Suggested Topics (${data.suggestions.length})</strong>
                            <div style="display:flex;gap:6px;">
                                <button type="button" id="aiAddAllSuggestedBtn" class="ai-tracker-btn-ghost" style="padding:4px 10px;font-size:0.74rem;min-height:28px;color:#4338ca;border-color:#a5b4fc;">+ Add All to Queue</button>
                                <button type="button" id="aiCloseSuggestedBtn" class="ai-tracker-btn-ghost" style="padding:4px 8px;font-size:0.74rem;min-height:28px;">✕</button>
                            </div>
                        </div>
                        ${data.suggestions.map((s) => `
                            <div class="ai-suggest-item">
                                <span><strong style="color:#4f46e5;">[${escapeHtml(s.category)}]</strong> ${escapeHtml(s.topic)}</span>
                                <button type="button" class="ai-tracker-btn-ghost" data-add-suggested="${escapeHtml(s.formatted)}" style="padding:4px 10px;font-size:0.74rem;min-height:28px;">+ Add</button>
                            </div>
                        `).join('')}
                    `;
                    suggestBox.querySelectorAll('[data-add-suggested]').forEach((b) => {
                        b.addEventListener('click', () => {
                            appendTopicsToQueue([b.dataset.addSuggested]);
                            b.textContent = '✓ Added';
                            b.disabled = true;
                        });
                    });
                    suggestBox.querySelector('#aiAddAllSuggestedBtn')?.addEventListener('click', () => {
                        appendTopicsToQueue(data.suggestions.map((s) => s.formatted));
                        suggestBox.style.display = 'none';
                    });
                    suggestBox.querySelector('#aiCloseSuggestedBtn')?.addEventListener('click', () => {
                        suggestBox.style.display = 'none';
                    });
                }
            } catch (err) {
                alert('Error: ' + (err.message || 'Topic suggestion failed'));
            } finally {
                suggestBtn.disabled = false;
                suggestBtn.innerHTML = oldHtml;
            }
        });
    }

    const openAiStudioBtn = document.getElementById('openAiBlogStudioBtn');
    if (openAiStudioBtn && openAiStudioBtn.dataset.bound !== 'true') {
        openAiStudioBtn.dataset.bound = 'true';
        openAiStudioBtn.addEventListener('click', () => {
            const navBtn = document.querySelector('.sidebar-link[data-label="AI Blog Studio"]');
            if (typeof navTo === 'function') navTo('ai-blogs-section', navBtn);
        });
    }

    const openManualWriteBtn = document.getElementById('openManualWriteBlogBtn');
    if (openManualWriteBtn && openManualWriteBtn.dataset.bound !== 'true') {
        openManualWriteBtn.dataset.bound = 'true';
        openManualWriteBtn.addEventListener('click', () => {
            const navBtn = document.querySelector('.sidebar-link[data-label="Write Blog"]');
            if (typeof navTo === 'function') navTo('blogs', navBtn);
        });
    }

    document.querySelectorAll('.ai-blog-tab-btn').forEach((btn) => {
        if (btn.dataset.bound === 'true') return;
        btn.dataset.bound = 'true';
        btn.addEventListener('click', () => {
            switchAiBlogTab(btn.dataset.aiTab || 'instant');
        });
    });

    const stripOpenTrackerBtn = document.getElementById('aiStripOpenTrackerBtn');
    if (stripOpenTrackerBtn && stripOpenTrackerBtn.dataset.bound !== 'true') {
        stripOpenTrackerBtn.dataset.bound = 'true';
        stripOpenTrackerBtn.addEventListener('click', () => {
            switchAiBlogTab('tracker');
            document.getElementById('aiTabTracker')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
    }

    const stripToggleBtn = document.getElementById('aiStripToggleBtn');
    if (stripToggleBtn && stripToggleBtn.dataset.bound !== 'true') {
        stripToggleBtn.dataset.bound = 'true';
        stripToggleBtn.addEventListener('click', toggleAiSchedulerEnabled);
    }

    const trackerToggleBtn = document.getElementById('aiTrackerToggleBtn');
    if (trackerToggleBtn && trackerToggleBtn.dataset.bound !== 'true') {
        trackerToggleBtn.dataset.bound = 'true';
        trackerToggleBtn.addEventListener('click', toggleAiSchedulerEnabled);
    }

    const stripRunNowBtn = document.getElementById('aiStripRunNowBtn');
    if (stripRunNowBtn && stripRunNowBtn.dataset.bound !== 'true') {
        stripRunNowBtn.dataset.bound = 'true';
        stripRunNowBtn.addEventListener('click', () => runNextScheduledBlogNow(stripRunNowBtn));
    }

    const trackerRunNowBtn = document.getElementById('aiTrackerRunNowBtn');
    if (trackerRunNowBtn && trackerRunNowBtn.dataset.bound !== 'true') {
        trackerRunNowBtn.dataset.bound = 'true';
        trackerRunNowBtn.addEventListener('click', () => runNextScheduledBlogNow(trackerRunNowBtn));
    }

    const trackerRefreshBtn = document.getElementById('aiTrackerRefreshBtn');
    if (trackerRefreshBtn && trackerRefreshBtn.dataset.bound !== 'true') {
        trackerRefreshBtn.dataset.bound = 'true';
        trackerRefreshBtn.addEventListener('click', fetchAutoBlogConfig);
    }

    document.querySelectorAll('.ai-tracker-filter-btn').forEach((btn) => {
        if (btn.dataset.bound === 'true') return;
        btn.dataset.bound = 'true';
        btn.addEventListener('click', () => {
            aiTrackerHistoryFilter = btn.dataset.aiLogFilter || 'all';
            document.querySelectorAll('.ai-tracker-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
            renderAiTrackerHistoryList();
        });
    });

    const bindTraceToggleContainer = (elId) => {
        const node = document.getElementById(elId);
        if (node && node.dataset.traceBound !== 'true') {
            node.dataset.traceBound = 'true';
            node.addEventListener('click', (event) => {
                const btn = event.target.closest('[data-toggle-ai-trace]');
                if (!btn) return;
                const drawer = document.getElementById(btn.dataset.toggleAiTrace);
                if (!drawer) return;
                const willOpen = drawer.style.display === 'none';
                drawer.style.display = willOpen ? 'flex' : 'none';
                btn.innerHTML = willOpen
                    ? '🔼 Hide AI Trace'
                    : (btn.dataset.closedLabel || '🔍 AI Trace & Responses');
            });
        }
    };
    bindTraceToggleContainer('aiTrackerHistoryList');
    bindTraceToggleContainer('aiBlogHistoryList');
    bindTraceToggleContainer('aiBlogLiveResult');

    const trackerSearch = document.getElementById('aiTrackerHistorySearch');
    if (trackerSearch && trackerSearch.dataset.bound !== 'true') {
        trackerSearch.dataset.bound = 'true';
        trackerSearch.addEventListener('input', renderAiTrackerHistoryList);
    }

    const upcomingList = document.getElementById('aiTrackerUpcomingList');
    if (upcomingList && upcomingList.dataset.bound !== 'true') {
        upcomingList.dataset.bound = 'true';
        upcomingList.addEventListener('click', async (event) => {
            const btn = event.target.closest('[data-remove-queue-idx]');
            if (!btn) return;
            const idx = Number(btn.dataset.removeQueueIdx);
            const currentQueue = Array.isArray(latestAutoBlogState?.config?.topicQueue)
                ? [...latestAutoBlogState.config.topicQueue]
                : [];
            if (!Number.isInteger(idx) || idx < 0 || idx >= currentQueue.length) return;
            currentQueue.splice(idx, 1);
            try {
                const res = await fetch('/api/admin/blogs/auto-config', {
                    method: 'PUT',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ topicQueue: currentQueue })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) renderAiBlogConfigUI(data);
            } catch (_e) { }
        });
    }

    const intervalSelect = document.getElementById('aiScheduleInterval');
    if (intervalSelect && intervalSelect.dataset.bound !== 'true') {
        intervalSelect.dataset.bound = 'true';
        intervalSelect.addEventListener('change', () => {
            const customWrap = document.getElementById('aiScheduleCustomWrap');
            if (customWrap) {
                customWrap.style.display = intervalSelect.value === 'custom' ? 'block' : 'none';
            }
        });
    }

    const bindCustomLengthToggle = (selectId, wrapId) => {
        const sel = document.getElementById(selectId);
        if (sel && sel.dataset.bound !== 'true') {
            sel.dataset.bound = 'true';
            sel.addEventListener('change', () => {
                const wrap = document.getElementById(wrapId);
                if (wrap) wrap.style.display = sel.value === 'custom' ? 'block' : 'none';
            });
        }
    };
    bindCustomLengthToggle('aiBlogLength', 'aiBlogCustomWordsWrap');
    bindCustomLengthToggle('aiScheduleLength', 'aiScheduleCustomWordsWrap');

    const scheduleSaveBtn = document.getElementById('aiScheduleSaveBtn');
    if (scheduleSaveBtn && scheduleSaveBtn.dataset.bound !== 'true') {
        scheduleSaveBtn.dataset.bound = 'true';
        scheduleSaveBtn.addEventListener('click', async () => {
            const enabled = Boolean(document.getElementById('aiScheduleEnabled')?.checked);
            const intervalVal = document.getElementById('aiScheduleInterval')?.value;
            const customMins = Number(document.getElementById('aiScheduleCustomMinutes')?.value || 60);
            const intervalMinutes = intervalVal === 'custom' ? customMins : Number(intervalVal || 1440);
            const scheduleCategories = getSelectedScheduleCategories();
            const defaultCategory = scheduleCategories[0] || 'Digital Marketing';
            const categoryRotationMode = document.getElementById('aiScheduleRotationMode')?.value || 'round_robin';
            const defaultStatus = document.getElementById('aiScheduleStatus')?.value || 'Published';
            const defaultLength = document.getElementById('aiScheduleLength')?.value || 'medium';
            const defaultCustomWords = Number(document.getElementById('aiScheduleCustomWords')?.value || 1000);
            const defaultInlineImageCount = Number(document.getElementById('aiScheduleInlineImageCount')?.value ?? 2);
            const defaultUseLiveResearch = document.getElementById('aiScheduleLiveResearch') ? Boolean(document.getElementById('aiScheduleLiveResearch').checked) : true;
            const defaultMirrorImages = document.getElementById('aiScheduleMirrorImages') ? Boolean(document.getElementById('aiScheduleMirrorImages').checked) : true;
            const whatsappAlertsEnabled = Boolean(document.getElementById('aiScheduleWaAlerts')?.checked);
            const whatsappAlertNumber = document.getElementById('aiScheduleWaNumber')?.value.trim() || '';
            const defaultTone = document.getElementById('aiScheduleTone')?.value || 'editorial';
            const defaultNotes = document.getElementById('aiScheduleNotes')?.value.trim() || '';
            const activeWindowEnabled = Boolean(document.getElementById('aiScheduleWindowEnabled')?.checked);
            const activeStartHour = Number(document.getElementById('aiScheduleStartHour')?.value ?? 9);
            const activeEndHour = Number(document.getElementById('aiScheduleEndHour')?.value ?? 22);
            const nextRunEl = document.getElementById('aiScheduleNextRunInput');
            const nextRunRaw = nextRunEl?.value || '';
            const nextRunChanged = Boolean(nextRunRaw && nextRunRaw !== (nextRunEl?.dataset.loadedValue || ''));
            const nextRunAt = nextRunChanged ? new Date(nextRunRaw).toISOString() : undefined;
            const nichePrompt = document.getElementById('aiScheduleNiche')?.value || '';
            const topicQueue = document.getElementById('aiScheduleQueue')?.value || '';

            scheduleSaveBtn.disabled = true;
            scheduleSaveBtn.innerText = 'Saving...';
            try {
                const res = await fetch('/api/admin/blogs/auto-config', {
                    method: 'PUT',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        enabled,
                        intervalMinutes,
                        defaultCategory,
                        scheduleCategories,
                        categoryRotationMode,
                        defaultStatus,
                        defaultLength,
                        defaultCustomWords,
                        defaultInlineImageCount,
                        defaultUseLiveResearch,
                        defaultMirrorImages,
                        whatsappAlertsEnabled,
                        whatsappAlertNumber,
                        defaultTone,
                        defaultNotes,
                        activeWindowEnabled,
                        activeStartHour,
                        activeEndHour,
                        ...(nextRunAt ? { nextRunAt } : {}),
                        nichePrompt,
                        topicQueue
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) {
                    renderAiBlogConfigUI(data);
                    alert('✅ ' + (data.message || 'Auto-blog schedule saved!'));
                } else {
                    alert('Error: ' + (data.error || data.message || 'Failed to save schedule'));
                }
            } catch (err) {
                alert('Server Error saving schedule');
            } finally {
                scheduleSaveBtn.disabled = false;
                scheduleSaveBtn.innerHTML = '<i class="ri-save-line"></i> Save Schedule Timing';
            }
        });
    }

    const aiCatSelect = document.getElementById('aiBlogCategory');
    if (aiCatSelect && aiCatSelect.dataset.customBound !== 'true') {
        aiCatSelect.dataset.customBound = 'true';
        syncDynamicBlogCategorySelects();
        aiCatSelect.addEventListener('change', () => {
            const wrap = document.getElementById('aiBlogCustomCategoryWrap');
            const inp = document.getElementById('aiBlogCustomCategory');
            if (!wrap) return;
            const show = aiCatSelect.value === '__custom__';
            wrap.style.display = show ? 'block' : 'none';
            if (show) inp?.focus();
        });
    }

    const generateBtn = document.getElementById('aiBlogGenerateBtn');
    if (generateBtn && generateBtn.dataset.bound !== 'true') {
        generateBtn.dataset.bound = 'true';
        let activeAiBlogAbortCtrl = null;
        let aiBlogElapsedTimer = null;

        generateBtn.addEventListener('click', async () => {
            if (activeAiBlogAbortCtrl) return;
            const topic = document.getElementById('aiBlogTopic')?.value.trim() || '';
            const rawAiCategory = document.getElementById('aiBlogCategory')?.value || 'Auto';
            const category = rawAiCategory === '__custom__'
                ? (formatBlogCategoryLabel(document.getElementById('aiBlogCustomCategory')?.value || '') || 'Auto')
                : rawAiCategory;
            const status = document.getElementById('aiBlogStatus')?.value || 'Published';
            const blogLength = document.getElementById('aiBlogLength')?.value || 'medium';
            const customWords = Number(document.getElementById('aiBlogCustomWords')?.value || 1200);
            const notes = document.getElementById('aiBlogNotes')?.value.trim() || '';
            const image = normalizeBlogImageInput(document.getElementById('aiBlogCustomImage')?.value.trim() || '');
            const autoPublish = Boolean(document.getElementById('aiBlogAutoPublish')?.checked);
            const useLiveResearch = document.getElementById('aiBlogUseLiveResearch') ? Boolean(document.getElementById('aiBlogUseLiveResearch').checked) : true;
            const mirrorImages = document.getElementById('aiBlogMirrorImages') ? Boolean(document.getElementById('aiBlogMirrorImages').checked) : true;
            const inlineImageCount = Number(document.getElementById('aiBlogInlineImageCount')?.value ?? 2);
            const includeInlineImages = inlineImageCount > 0;
            const resultBox = document.getElementById('aiBlogLiveResult');
            const progressBox = document.getElementById('aiBlogLiveProgressBox');

            const stepsState = {
                research: {
                    label: useLiveResearch ? '1. Live Web, Reddit & Clean Photos' : '1. Topic & Duplicate Image Check',
                    status: 'active',
                    detail: useLiveResearch ? 'Searching live sources & verifying clean images...' : 'Checking existing blog images...'
                },
                writer: {
                    label: '2. Writer AI Drafting',
                    status: 'pending',
                    detail: 'Upcoming: Draft full SEO article'
                },
                verifier: {
                    label: '3. Cross-AI Fact & SEO Check',
                    status: 'pending',
                    detail: 'Upcoming: Alternate AI reviews & polishes'
                },
                publish: {
                    label: autoPublish ? '4. Cover Guard & Auto-Publish' : '4. Cover Guard & Load Editor',
                    status: 'pending',
                    detail: autoPublish ? 'Upcoming: Save & publish blog' : 'Upcoming: Load into Write Blog editor'
                }
            };

            let currentPercent = 4;
            let currentHeadline = 'Starting Multi-AI Blog Pipeline...';
            let currentMode = 'running';
            const startedAtMs = Date.now();
            activeAiBlogAbortCtrl = new AbortController();

            const renderProgressCard = () => {
                if (!progressBox) return;
                progressBox.style.display = 'block';
                const elapsedSec = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
                const minsStr = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
                const secsStr = String(elapsedSec % 60).padStart(2, '0');
                const stepIcon = (st) => {
                    if (st === 'done') return '✅';
                    if (st === 'active') return '⏳';
                    if (st === 'skipped') return '⏭️';
                    if (st === 'cancelled') return '🛑';
                    if (st === 'error') return '❌';
                    return '○';
                };
                const fillCls = currentMode === 'running' ? '' : currentMode;
                const dotCls = currentMode === 'running' ? '' : currentMode;
                progressBox.innerHTML = `
                    <div class="ai-live-progress-head">
                        <div style="display:flex;align-items:center;gap:10px;min-width:220px;">
                            <span class="ai-pulse-dot ${escapeHtml(dotCls)}"></span>
                            <div>
                                <strong style="font-size:0.94rem;color:#0f172a;">${escapeHtml(currentHeadline)}</strong>
                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.76rem;color:#64748b;margin-top:3px;">
                                    <span style="background:#eef2ff;color:#4338ca;padding:2px 8px;border-radius:999px;font-weight:800;">${Math.round(currentPercent)}%</span>
                                    <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:700;">⏱ ${minsStr}:${secsStr}</span>
                                </div>
                            </div>
                        </div>
                        ${currentMode === 'running'
                            ? `<button type="button" id="aiBlogCancelBtn" class="ai-tracker-btn-ghost" style="border-color:#fca5a5;color:#dc2626;background:#fff5f5;"><i class="ri-stop-circle-line"></i> Cancel Generation</button>`
                            : ''
                        }
                    </div>
                    <div class="ai-progress-track">
                        <div class="ai-progress-fill ${escapeHtml(fillCls)}" style="width:${Math.max(0, Math.min(100, Math.round(currentPercent)))}%;"></div>
                    </div>
                    <div class="ai-progress-steps">
                        ${Object.values(stepsState).map((st) => `
                            <div class="ai-progress-step-item ${escapeHtml(st.status)}">
                                <span style="font-size:0.95rem;line-height:1.2;">${stepIcon(st.status)}</span>
                                <div style="min-width:0;">
                                    <div style="font-weight:700;">${escapeHtml(st.label)}</div>
                                    <div style="font-size:0.73rem;opacity:0.9;margin-top:2px;">${escapeHtml(st.detail || '')}</div>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                `;
                const cancelBtn = document.getElementById('aiBlogCancelBtn');
                if (cancelBtn) {
                    cancelBtn.addEventListener('click', () => {
                        if (activeAiBlogAbortCtrl) {
                            currentHeadline = 'Cancelling generation...';
                            currentMode = 'cancelled';
                            cancelBtn.disabled = true;
                            cancelBtn.innerHTML = '<i class="ri-loader-4-line ri-spin"></i> Cancelling...';
                            activeAiBlogAbortCtrl.abort();
                        }
                    });
                }
            };

            const applyServerProgress = (ev) => {
                if (typeof ev.percent === 'number') currentPercent = ev.percent;
                if (ev.title) currentHeadline = ev.title;
                const keys = ['research', 'writer', 'verifier', 'publish'];
                const idx = keys.indexOf(ev.stageKey);
                if (idx !== -1) {
                    for (let i = 0; i < idx; i++) {
                        if (stepsState[keys[i]].status === 'active' || stepsState[keys[i]].status === 'pending') {
                            stepsState[keys[i]].status = 'done';
                        }
                    }
                    stepsState[keys[idx]].status = ev.stageStatus || 'active';
                    if (ev.detail) stepsState[keys[idx]].detail = ev.detail;
                }
                renderProgressCard();
            };

            generateBtn.disabled = true;
            generateBtn.innerHTML = '<i class="ri-loader-4-line ri-spin"></i> Generating Blog...';
            if (resultBox) {
                resultBox.style.display = 'none';
                resultBox.innerHTML = '';
            }
            renderProgressCard();
            aiBlogElapsedTimer = setInterval(() => {
                if (currentMode === 'running') renderProgressCard();
            }, 1000);

            try {
                const res = await fetch('/api/admin/blogs/auto-generate-stream', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    signal: activeAiBlogAbortCtrl.signal,
                    body: JSON.stringify({ topic, category, status, notes, image, autoPublish, useLiveResearch, mirrorImages, includeInlineImages, inlineImageCount, blogLength, customWords })
                });

                if (!res.ok) {
                    const errJson = await res.json().catch(() => ({}));
                    throw new Error(errJson.error || errJson.message || `AI generation failed (${res.status})`);
                }

                let finalData = null;
                const ctype = String(res.headers.get('content-type') || '').toLowerCase();
                if (res.body && typeof res.body.getReader === 'function' && !ctype.includes('application/json')) {
                    const reader = res.body.getReader();
                    const decoder = new TextDecoder();
                    let buffer = '';
                    while (true) {
                        const { value, done } = await reader.read();
                        if (done) break;
                        buffer += decoder.decode(value, { stream: true });
                        const lines = buffer.split('\n');
                        buffer = lines.pop() || '';
                        for (const rawLine of lines) {
                            const line = rawLine.trim();
                            if (!line) continue;
                            let ev = null;
                            try { ev = JSON.parse(line); } catch (_e) { continue; }
                            if (ev.type === 'progress') {
                                applyServerProgress(ev);
                            } else if (ev.type === 'cancelled') {
                                const cancelErr = new Error(ev.message || 'Cancelled by user');
                                cancelErr.name = 'AbortError';
                                throw cancelErr;
                            } else if (ev.type === 'error') {
                                throw new Error(ev.error || 'AI blog generation failed');
                            } else if (ev.type === 'done') {
                                finalData = ev;
                            }
                        }
                    }
                    if (buffer.trim()) {
                        try {
                            const tailEv = JSON.parse(buffer.trim());
                            if (tailEv.type === 'done') finalData = tailEv;
                            else if (tailEv.type === 'error') throw new Error(tailEv.error || 'AI blog generation failed');
                        } catch (tailErr) {
                            if (tailErr.message && !tailErr.message.includes('JSON')) throw tailErr;
                        }
                    }
                } else {
                    finalData = await res.json().catch(() => ({}));
                }

                const data = finalData || {};
                if (!data.success) {
                    throw new Error(data.error || data.message || 'AI generation failed');
                }

                currentPercent = 100;
                currentMode = 'done';
                currentHeadline = data.published ? 'Completed & Published!' : 'Draft Verified & Ready!';
                Object.keys(stepsState).forEach((k) => {
                    if (stepsState[k].status === 'active' || stepsState[k].status === 'pending') {
                        stepsState[k].status = 'done';
                    }
                });
                stepsState.publish.detail = data.published ? `Saved "${data.blog?.title || 'Blog'}"` : 'Loaded into Write Blog Editor';
                renderProgressCard();

                const meta = data.aiMeta || {};
                if (data.published && data.blog) {
                    if (resultBox) {
                        resultBox.style.display = 'block';
                        resultBox.innerHTML = `
                            ✅ <strong>Blog ${escapeHtml(data.blog.status)} Successfully!</strong><br>
                            <strong>Title:</strong> ${escapeHtml(data.blog.title)}<br>
                            <strong>Length:</strong> ${escapeHtml(meta.lengthLabel || 'Medium')} (${escapeHtml(String(meta.wordCount || '-'))} words)${meta.referenceCount ? ` &nbsp;|&nbsp; <strong>Verified Refs:</strong> ${escapeHtml(String(meta.referenceCount))} sources` : ''}${meta.inlineImageCount ? ` &nbsp;|&nbsp; <strong>Inline Photos:</strong> ${escapeHtml(String(meta.inlineImageCount))}` : ''}<br>
                            <strong>Live Research:</strong> ${escapeHtml(meta.researchProvider || 'Off')}<br>
                            <strong>Writer AI:</strong> ${escapeHtml(meta.writerModel || 'AI')} &nbsp;|&nbsp;
                            <strong>Verifier AI:</strong> ${escapeHtml(meta.verifierModel || 'AI')}<br>
                            <strong>Verification Note:</strong> ${escapeHtml(meta.verificationNotes || 'Verified')}${meta.durationMs ? ` &nbsp;|&nbsp; <strong>Time:</strong> ${escapeHtml(formatAiDurationMs(meta.durationMs))}` : ''}<br>
                            <div style="display:flex;gap:10px;align-items:center;margin-top:8px;flex-wrap:wrap;">
                                <a href="/blog/${encodeURIComponent(data.blog.slug)}" target="_blank" rel="noopener" style="color:#4f46e5;font-weight:700;text-decoration:none;">View Live Blog ↗</a>
                                <button type="button" class="ai-tracker-btn-ghost" data-copy-ai-caption="${escapeHtml(data.blog.socialCaption || meta.socialCaption || buildAdminBlogFallbackCaption(data.blog))}" style="padding:4px 10px;font-size:0.75rem;min-height:28px;">📱 Copy Social Caption</button>
                                ${Array.isArray(meta.executionSteps) && meta.executionSteps.length ? `<button type="button" class="ai-tracker-btn-ghost" data-toggle-ai-trace="aiLiveInstantTraceDrawer" data-closed-label="🔍 AI Trace &amp; Responses (${meta.executionSteps.length})" style="padding:4px 10px;font-size:0.75rem;min-height:28px;">🔍 AI Trace &amp; Responses (${meta.executionSteps.length})</button>` : ''}
                            </div>
                            ${Array.isArray(meta.executionSteps) && meta.executionSteps.length ? `<div id="aiLiveInstantTraceDrawer" class="ai-trace-drawer" style="display:none;">${renderAiExecutionStepsHtml(meta.executionSteps, meta.durationMs)}</div>` : ''}
                        `;
                    }
                    document.getElementById('aiBlogTopic').value = '';
                    document.getElementById('aiBlogNotes').value = '';
                    await fetchBlogs();
                    await fetchAutoBlogConfig();
                } else if (data.draft) {
                    document.getElementById('editBlogId').value = '';
                    document.getElementById('bTitle').value = data.draft.title || '';
                    document.getElementById('bSlug').value = data.draft.slug || '';
                    updateBlogCoverPreview(data.draft.image || '');
                    const draftCat = data.draft.category || (category === 'Auto' ? 'General' : category);
                    syncDynamicBlogCategorySelects([draftCat]);
                    document.getElementById('bCategory').value = draftCat;
                    const customWrap = document.getElementById('bCategoryCustomWrap');
                    if (customWrap) customWrap.style.display = 'none';
                    document.getElementById('bStatus').value = data.draft.status || status;
                    document.getElementById('bTags').value = data.draft.tags || '';
                    document.getElementById('bMetaTitle').value = data.draft.metaTitle || '';
                    document.getElementById('bMetaDesc').value = data.draft.metaDesc || '';
                    applyBlogCtaFieldsToForm(data.draft);
                    setBlogEditorContent(data.draft.content || '');
                    if (resultBox) {
                        resultBox.style.display = 'block';
                        resultBox.innerHTML = `📝 <strong>Draft loaded into Write Blog Editor!</strong><br><strong>Length:</strong> ${escapeHtml(meta.lengthLabel || 'Medium')} (${escapeHtml(String(meta.wordCount || '-'))} words)<br><strong>Live Research:</strong> ${escapeHtml(meta.researchProvider || 'Off')}<br><strong>Writer:</strong> ${escapeHtml(meta.writerModel)} | <strong>Verifier:</strong> ${escapeHtml(meta.verifierModel)}<br>${escapeHtml(meta.verificationNotes || '')}`;
                    }
                    const writeBlogNavBtn = document.querySelector('.sidebar-link[data-label="Write Blog"]');
                    if (typeof navTo === 'function') navTo('blogs', writeBlogNavBtn);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }
            } catch (err) {
                if (err?.name === 'AbortError' || activeAiBlogAbortCtrl?.signal?.aborted) {
                    currentMode = 'cancelled';
                    currentHeadline = 'Generation Cancelled by You';
                    Object.keys(stepsState).forEach((k) => {
                        if (stepsState[k].status === 'active') {
                            stepsState[k].status = 'cancelled';
                            stepsState[k].detail = 'Stopped before completion — no blog saved.';
                        }
                    });
                    renderProgressCard();
                    if (resultBox) {
                        resultBox.style.display = 'block';
                        resultBox.innerHTML = '🛑 <strong>Cancelled:</strong> AI blog generation rok diya gaya hai. Koi blog save ya publish nahi hua.';
                    }
                } else {
                    console.error('AI Blog generate error:', err);
                    currentMode = 'error';
                    currentHeadline = 'Generation Failed';
                    Object.keys(stepsState).forEach((k) => {
                        if (stepsState[k].status === 'active') {
                            stepsState[k].status = 'error';
                            stepsState[k].detail = err.message || 'Step failed';
                        }
                    });
                    renderProgressCard();
                    if (resultBox) {
                        resultBox.style.display = 'block';
                        resultBox.innerHTML = `❌ <strong>Error:</strong> ${escapeHtml(err.message || 'Failed to generate AI blog')}`;
                    }
                    await fetchAutoBlogConfig();
                }
            } finally {
                if (aiBlogElapsedTimer) {
                    clearInterval(aiBlogElapsedTimer);
                    aiBlogElapsedTimer = null;
                }
                activeAiBlogAbortCtrl = null;
                generateBtn.disabled = false;
                generateBtn.innerHTML = '<i class="ri-magic-line"></i> Create Blog via AI';
            }
        });
    }
}

window.deleteBlog = async function (id) {
    if (confirm("Delete Permanently?")) {
        await fetch(`/api/delete-blog/${id}`, { method: 'DELETE', credentials: 'include' });
        fetchBlogs();
    }
}
// ==========================================
// 🎧 HELPDESK FUNCTIONS
// ==========================================
let activeAdminTicketId = null;
let helpdeskSocket = null;
let adminChatCurrentTicket = null; // full ticket object currently open in admin chat modal

// ---- Admin Socket ----
window.adminSocket = io();
window.adminSocket.on('connect', () => {
    console.log('Admin Socket Connected:', window.adminSocket.id);
    window.adminSocket.emit('join_admin_room');
});

window.adminSocket.on('new_support_ticket', (ticketData) => {
    // 1. Prepend to _adminAllTickets if not already present
    if (!_adminAllTickets.some(t => t._id === ticketData._id)) {
        _adminAllTickets.unshift(ticketData);
    }
    
    // 2. Play notification sound
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5 note
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.4);
    } catch (e) {}

    // 3. Show notification toast
    if (window.notificationManager) {
        window.notificationManager.notify('🎫 New Ticket Received', `${ticketData.clientName || 'Client'}: ${ticketData.subject}`);
    }

    // 4. If current subtab matches the ticket status or is 'All', dynamically prepend to the table
    if (typeof _adminTicketSubTab !== 'undefined' && (_adminTicketSubTab === 'All' || _adminTicketSubTab === ticketData.status)) {
        const tbody = document.getElementById('ticketsTable');
        if (tbody) {
            // If empty table placeholder is currently displayed, clear it
            const activeSubTabCount = _adminTicketSubTab === 'All' ? _adminAllTickets.length : _adminAllTickets.filter(t => t.status === _adminTicketSubTab).length;
            if (activeSubTabCount === 1) {
                tbody.innerHTML = '';
            }

            const statusColors = {
                'Open':        { bg: '#fef3c7', text: '#92400e' },
                'Pending':     { bg: '#fef3c7', text: '#92400e' },
                'In Progress': { bg: '#eff6ff', text: '#1d4ed8' },
                'Resolved':    { bg: '#f0fdf4', text: '#15803d' },
                'Closed':      { bg: '#f1f5f9', text: '#64748b' }
            };
            const style = statusColors[ticketData.status] || { bg: '#f1f5f9', text: '#64748b' };
            let contextMeta = '';
            if (ticketData.orderId && ticketData.orderId !== 'N/A') contextMeta = `<br><span style="background:#f1f5f9;color:#475569;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;">Order: ${ticketData.orderId}</span>`;
            if (ticketData.category) contextMeta += ` <span style="background:#e0e7ff;color:#4f46e5;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;">${ticketData.category}</span>`;
            if (ticketData.subcategory) contextMeta += ` <span style="background:#fef3c7;color:#d97706;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;">${ticketData.subcategory}</span>`;
            const ticketNum = ticketData.ticketNumber || ('#' + String(ticketData._id).slice(-6).toUpperCase());

            let liveBadge = '';
            if (ticketData.chatActive && (ticketData.isLiveChat || ticketData.category === 'Live Chat')) {
                liveBadge = ` <span class="live-chat-glow-badge"><span style="width:6px;height:6px;background:#ef4444;border-radius:50%;display:inline-block;"></span>🔴 Live Chat</span>`;
            }

            let refillBadge = '';
            if (ticketData.actionRequired === 'Refill') {
                refillBadge = ` <span class="refill-glow-badge"><span style="width:6px;height:6px;background:#0369a1;border-radius:50%;display:inline-block;"></span>🔄 Refill Request</span>`;
            }

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${ticketData.clientName || 'Client'}</strong><br><small style="color:#94a3b8;">${ticketData.clientEmail}</small></td>
                <td style="font-weight:600;">${ticketNum}${liveBadge}${refillBadge}<br>${ticketData.subject}${contextMeta}</td>
                <td style="max-width:160px;font-size:13px;color:#475569;">${(ticketData.issue||'').substring(0,80)}...</td>
                <td>
                    <select onchange="updateTicketStatus('${ticketData._id}', this.value)" style="padding:6px 12px;border:none;border-radius:20px;font-weight:bold;font-size:12px;background:${style.bg};color:${style.text};outline:none;cursor:pointer;">
                        <option value="Open" ${ticketData.status==='Open'?'selected':''} style="background:#ffffff;color:#92400e;">🟡 Open</option>
                        <option value="Pending" ${ticketData.status==='Pending'?'selected':''} style="background:#ffffff;color:#92400e;">🟣 Processing/Pending</option>
                        <option value="Resolved" ${ticketData.status==='Resolved'?'selected':''} style="background:#ffffff;color:#15803d;">✅ Resolved</option>
                        <option value="Closed" ${ticketData.status==='Closed'?'selected':''} style="background:#ffffff;color:#64748b;">⛔ Closed</option>
                    </select>
                </td>
                <td>
                    <button onclick="openAdminTicketChat('${ticketData._id}')" style="background:linear-gradient(135deg,#6c63ff,#4f46e5);color:white;border:none;padding:7px 14px;border-radius:8px;cursor:pointer;font-size:12px;font-weight:700;display:flex;align-items:center;gap:5px;"><i class="ri-chat-3-line"></i> Open Chat</button>
                </td>
            `;
            tbody.insertBefore(tr, tbody.firstChild);

            const filteredCount = _adminTicketSubTab === 'All' ? _adminAllTickets.length : _adminAllTickets.filter(t => t.status === _adminTicketSubTab).length;
            const countEl = document.getElementById('ticketCount');
            if (countEl) countEl.innerText = filteredCount + ' Tickets';
        }
    }
});

// ---- Shared chat bubble renderer (used in admin chat modal) ----
function adminAppendBubble(text, sender, ts) {
    const el = document.getElementById('adminChatHistory');
    if (!el) return;
    const isAdmin = sender === 'Admin' || sender === 'Admin Support';
    const isSystem = sender === 'System' || sender === 'System/Admin' || sender === 'System/Bot';
    const time = ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

    let bubbleStyle, wrapStyle;
    if (isSystem) {
        wrapStyle = 'justify-content:center;';
        bubbleStyle = 'background:#fef9c3;border:1px solid #fde047;color:#713f12;border-radius:10px;font-size:0.8rem;font-style:italic;padding:8px 14px;max-width:90%;text-align:center;';
    } else if (isAdmin) {
        wrapStyle = 'justify-content:flex-end;';
        bubbleStyle = 'background:linear-gradient(135deg,#6c63ff,#4f46e5);color:#fff;border-radius:16px 16px 4px 16px;padding:9px 14px;max-width:78%;font-size:0.85rem;';
    } else {
        wrapStyle = 'justify-content:flex-start;';
        bubbleStyle = 'background:#fff;border:1.5px solid #e2e8f0;color:#334155;border-radius:16px 16px 16px 4px;padding:9px 14px;max-width:78%;font-size:0.85rem;';
    }

    const div = document.createElement('div');
    div.style.cssText = `display:flex;${wrapStyle}margin-bottom:8px;`;
    div.innerHTML = `<div style="${bubbleStyle}">
        ${!isSystem ? `<div style="font-size:10px;font-weight:700;opacity:0.7;margin-bottom:3px;">${sender}</div>` : ''}
        <div>${escAdminText(text)}</div>
        <div style="font-size:10px;opacity:0.5;margin-top:3px;text-align:right;">${time}</div>
    </div>`;
    el.appendChild(div);
    el.scrollTop = el.scrollHeight;
}

function escAdminText(t) {
    const d = document.createElement('div');
    d.appendChild(document.createTextNode(t || ''));
    return d.innerHTML;
}

// ---- Global incoming message listener ----
window.adminSocket.on('support_receive_msg', (message) => {
    // Append to admin chat modal if it is open for this ticket
    if (adminChatCurrentTicket && message.ticketId === String(adminChatCurrentTicket._id)) {
        adminAppendBubble(message.text || message.message, message.sender, message.createdAt);
    } else {
        // Notification for background messages
        if (window.notificationManager) {
            window.notificationManager.notify('💬 New Support Message', `${message.sender}: ${(message.text||'').substring(0,60)}`);
        }
    }
});

window.adminSocket.on('support_client_waiting', (data) => {
    if (window.notificationManager) {
        window.notificationManager.notify('💬 Live Support Request', `${data.name} is requesting assistance.`);
    }
    if (document.getElementById('live-chats-view') && document.getElementById('live-chats-view').style.display !== 'none') {
        fetchLiveChats();
    }
});

window.adminSocket.on('support_chat_closed', () => {
    if (adminChatCurrentTicket) {
        adminAppendBubble('This support session has been ended.', 'System', new Date());
        const inp = document.getElementById('adminChatInput');
        const btn = document.getElementById('adminChatSendBtn');
        if (inp) inp.disabled = true;
        if (btn) btn.disabled = true;
    }
});

window.adminSocket.on('support_chat_terminated', (data) => {
    if (adminChatCurrentTicket && String(adminChatCurrentTicket._id) === data.ticketId) {
        const isResolved = data.status === 'Resolved';
        const msg = isResolved 
            ? '*Support Executive marked this ticket as Resolved.*'
            : '*Live chat session ended. Ticket remains open for processing.*';

        adminAppendBubble(msg, 'System', new Date());
        const inp = document.getElementById('adminChatInput');
        const btn = document.getElementById('adminChatSendBtn');
        if (inp) inp.disabled = true;
        if (btn) btn.disabled = true;

        const endChatBtn = document.getElementById('adminEndChatBtn');
        if (endChatBtn) endChatBtn.style.display = 'none';

        if (isResolved) {
            const resolveBtn = document.getElementById('adminResolveBtn');
            if (resolveBtn) resolveBtn.style.display = 'none';

            const pillEl = document.getElementById('adminChatModalStatusPill');
            if (pillEl) {
                pillEl.textContent = 'Resolved';
                pillEl.style.cssText = 'background:#f0fdf4;color:#15803d;font-size:10px;font-weight:700;padding:4px 10px;border-radius:20px;';
            }
            adminChatCurrentTicket.status = 'Resolved';
        }
        adminChatCurrentTicket.chatActive = false;
    }
    
    if (typeof fetchAdminTickets === 'function') {
        fetchAdminTickets();
    }
});

// ---- Tab switching ----
window.switchHelpdeskTab = function (tabId) {
    document.querySelectorAll('.helpdesk-tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.helpdesk-tab-content').forEach(view => view.style.display = 'none');
    document.getElementById('tab-' + tabId).classList.add('active');
    document.getElementById(tabId + '-view').style.display = 'block';
    if (tabId === 'active-tickets') fetchAdminTickets();
    else if (tabId === 'live-chats') fetchLiveChats();
};

// ==========================================
// 🗂️  ACTIVE TICKETS TAB
// ==========================================
let _adminAllTickets = [];
let _adminTicketSubTab = 'All';
let _adminTicketSearchQuery = '';
let _adminSearchTimeout = null;

window.handleAdminTicketSearchInput = function (event) {
    const val = event.target.value;
    const clearBtn = document.getElementById('adminTicketSearchClear');
    if (clearBtn) {
        clearBtn.style.display = val ? 'block' : 'none';
    }

    if (_adminSearchTimeout) {
        clearTimeout(_adminSearchTimeout);
    }

    _adminSearchTimeout = setTimeout(() => {
        _adminTicketSearchQuery = val;
        fetchAdminTickets();
    }, 400);
};

window.handleAdminTicketSearchKey = function (event) {
    if (event.key === 'Enter') {
        if (_adminSearchTimeout) {
            clearTimeout(_adminSearchTimeout);
        }
        _adminTicketSearchQuery = event.target.value;
        fetchAdminTickets();
    }
};

window.clearAdminTicketSearch = function () {
    const input = document.getElementById('adminTicketSearch');
    if (input) {
        input.value = '';
    }
    const clearBtn = document.getElementById('adminTicketSearchClear');
    if (clearBtn) {
        clearBtn.style.display = 'none';
    }
    if (_adminSearchTimeout) {
        clearTimeout(_adminSearchTimeout);
    }
    _adminTicketSearchQuery = '';
    fetchAdminTickets();
};

window.setAdminTicketSubTab = function (subtab) {
    _adminTicketSubTab = subtab;
    const tabs = ['All', 'Open', 'Pending', 'Resolved', 'Closed'];
    tabs.forEach(t => {
        const btn = document.getElementById('adminTicketSubTab-' + t);
        if (btn) {
            if (t === subtab) {
                btn.style.background = '#ffffff';
                btn.style.color = '#4f46e5';
                btn.style.boxShadow = '0 1px 3px rgba(0,0,0,0.05)';
            } else {
                btn.style.background = 'none';
                btn.style.color = '#64748b';
                btn.style.boxShadow = 'none';
            }
        }
    });
    renderAdminTicketsTable();
};

async function fetchAdminTickets() {
    try {
        let url = '/api/admin/tickets';
        if (_adminTicketSearchQuery && _adminTicketSearchQuery.trim() !== '') {
            url += '?search=' + encodeURIComponent(_adminTicketSearchQuery.trim());
        }
        const res = await fetch(url, { credentials: 'include' });
        const data = await res.json();
        if (!data.success) return;

        // Unified list: Keep all tickets including SMM Refills in the main flow
        _adminAllTickets = data.tickets;

        renderAdminTicketsTable();
    } catch (e) { console.error('Ticket fetch error:', e); }
}

function renderAdminTicketsTable() {
    let filtered = _adminAllTickets;
    if (_adminTicketSubTab === 'Open') {
        filtered = _adminAllTickets.filter(t => t.status === 'Open');
    } else if (_adminTicketSubTab === 'Pending') {
        filtered = _adminAllTickets.filter(t => t.status === 'Pending' || t.status === 'In Progress');
    } else if (_adminTicketSubTab === 'Resolved') {
        filtered = _adminAllTickets.filter(t => t.status === 'Resolved');
    } else if (_adminTicketSubTab === 'Closed') {
        filtered = _adminAllTickets.filter(t => t.status === 'Closed');
    }

    document.getElementById('ticketCount').innerText = filtered.length + ' Tickets';
    const tbody = document.getElementById('ticketsTable');
    tbody.innerHTML = '';
    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:30px;">No tickets found here 🎉</td></tr>';
        return;
    }
    
    const statusColors = {
        'Open':        { bg: '#fef3c7', text: '#92400e' },
        'Pending':     { bg: '#fef3c7', text: '#92400e' },
        'In Progress': { bg: '#eff6ff', text: '#1d4ed8' },
        'Resolved':    { bg: '#f0fdf4', text: '#15803d' },
        'Closed':      { bg: '#f1f5f9', text: '#64748b' }
    };

    filtered.forEach(t => {
        const style = statusColors[t.status] || { bg: '#f1f5f9', text: '#64748b' };
        let contextMeta = '';
        if (t.orderId && t.orderId !== 'N/A') contextMeta = `<br><span style="background:#f1f5f9;color:#475569;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;">Order: ${t.orderId}</span>`;
        if (t.category) contextMeta += ` <span style="background:#e0e7ff;color:#4f46e5;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;">${t.category}</span>`;
        if (t.subcategory) contextMeta += ` <span style="background:#fef3c7;color:#d97706;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;">${t.subcategory}</span>`;
        const ticketNum = t.ticketNumber || ('#' + String(t._id).slice(-6).toUpperCase());

        let liveBadge = '';
        if (t.chatActive && t.category === 'Live Chat') {
            liveBadge = ` <span class="live-chat-glow-badge"><span style="width:6px;height:6px;background:#ef4444;border-radius:50%;display:inline-block;"></span>🔴 Live Chat</span>`;
        }

        let refillBadge = '';
        if (t.actionRequired === 'Refill') {
            refillBadge = ` <span class="refill-glow-badge"><span style="width:6px;height:6px;background:#0369a1;border-radius:50%;display:inline-block;"></span>🔄 Refill Request</span>`;
        }

        tbody.innerHTML += `
        <tr>
            <td><strong>${t.clientName || 'Client'}</strong><br><small style="color:#94a3b8;">${t.clientEmail}</small></td>
            <td style="font-weight:600;">${ticketNum}${liveBadge}${refillBadge}<br>${t.subject}${contextMeta}</td>
            <td style="max-width:160px;font-size:13px;color:#475569;">${(t.issue||'').substring(0,80)}...</td>
            <td>
                <select onchange="updateTicketStatus('${t._id}', this.value)" style="padding:6px 12px;border:none;border-radius:20px;font-weight:bold;font-size:12px;background:${style.bg};color:${style.text};outline:none;cursor:pointer;">
                    <option value="Open" ${t.status==='Open'?'selected':''} style="background:#ffffff;color:#92400e;">🟡 Open</option>
                    <option value="Pending" ${t.status==='Pending'?'selected':''} style="background:#ffffff;color:#92400e;">🟣 Processing/Pending</option>
                    <option value="Resolved" ${t.status==='Resolved'?'selected':''} style="background:#ffffff;color:#15803d;">✅ Resolved</option>
                    <option value="Closed" ${t.status==='Closed'?'selected':''} style="background:#ffffff;color:#64748b;">⛔ Closed</option>
                </select>
            </td>
            <td>
                <button onclick="openAdminTicketChat('${t._id}')" style="background:linear-gradient(135deg,#6c63ff,#4f46e5);color:white;border:none;padding:7px 14px;border-radius:8px;cursor:pointer;font-size:12px;font-weight:700;display:flex;align-items:center;gap:5px;"><i class="ri-chat-3-line"></i> Open Chat</button>
            </td>
        </tr>`;
    });
}

// ==========================================
// 💬  LIVE CHATS TAB
// ==========================================
async function fetchLiveChats() {
    try {
        const res = await fetch('/api/admin/tickets', { credentials: 'include' });
        const data = await res.json();
        if (!data.success) return;

        const liveChats = data.tickets.filter(t => t.category === 'Live Chat' && t.chatActive);
        const tbody = document.getElementById('liveChatsTableBody');
        tbody.innerHTML = '';
        if (liveChats.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:30px;">No active live chat requests 💬</td></tr>';
            return;
        }
        liveChats.forEach(t => {
            const isActive = activeAdminTicketId === t._id;
            const btnHtml = isActive
                ? `<span style="color:#10b981;font-weight:bold;animation:pulse 1.5s infinite;">Active Chatting...</span>`
                : `<button onclick="openAdminTicketChat('${t._id}')" style="background:#10b981;color:white;border:none;padding:8px 16px;border-radius:6px;cursor:pointer;font-weight:bold;font-size:12px;">Join Chat 💬</button>`;

            tbody.innerHTML += `
        <tr>
            <td><strong>${t.clientName||'Client'}</strong><br><small style="color:#94a3b8;">${t.clientEmail}</small></td>
            <td style="font-weight:700;">${t.orderId}</td>
            <td>${t.subject}</td>
            <td><span style="background:#d1fae5;color:#065f46;padding:4px 10px;border-radius:12px;font-size:12px;font-weight:bold;">Waiting</span></td>
            <td>${btnHtml}</td>
        </tr>`;
        });
    } catch (e) { console.error('Live chats fetch error:', e); }
}

// ==========================================
// 💬  ADMIN CHAT MODAL  (unified for all ticket types)
// ==========================================
window.openAdminTicketChat = async function (ticketId) {
    // Fetch the full ticket
    try {
        const res  = await fetch('/api/admin/tickets', { credentials: 'include' });
        const data = await res.json();
        if (!data.success) return;
        const ticket = data.tickets.find(t => t._id === ticketId);
        if (!ticket) return alert('Ticket not found');
        adminOpenChatModal(ticket);
    } catch (e) { alert('Error loading ticket'); }
};

function adminOpenChatModal(ticket) {
    adminChatCurrentTicket = ticket;
    window.currentActiveChatId = ticket._id;
    activeAdminTicketId = ticket._id;

    // Build or reuse modal
    let modal = document.getElementById('adminTicketChatModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'adminTicketChatModal';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.55);backdrop-filter:blur(4px);z-index:99999;display:flex;align-items:center;justify-content:center;';
        modal.innerHTML = `
        <div style="background:#fff;width:95%;max-width:620px;border-radius:20px;box-shadow:0 24px 60px rgba(15,23,42,0.2);display:flex;flex-direction:column;overflow:hidden;max-height:90vh;">
            <!-- Header -->
            <div style="background:linear-gradient(135deg,#6c63ff,#4f46e5);padding:16px 20px;display:flex;align-items:center;gap:12px;">
                <div style="width:40px;height:40px;background:rgba(255,255,255,0.2);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.2rem;color:#fff;flex-shrink:0;">🎧</div>
                <div style="flex:1;">
                    <h4 id="adminChatModalTitle" style="margin:0;color:#fff;font-size:1rem;font-weight:700;"></h4>
                    <span id="adminChatModalMeta" style="color:rgba(255,255,255,0.75);font-size:0.78rem;"></span>
                </div>
                <div id="adminChatModalStatusPill" style="font-size:10px;font-weight:700;padding:4px 10px;border-radius:20px;white-space:nowrap;"></div>
                <button id="adminEndChatBtn" onclick="adminEndActiveChat()" style="background:#fee2e2;color:#ef4444;border:none;padding:6px 12px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;display:none;align-items:center;gap:3px;"><i class="ri-close-circle-line"></i> End Live Chat Session</button>
                <button id="adminResolveBtn" onclick="adminResolveActiveTicket()" style="background:#d1fae5;color:#065f46;border:none;padding:6px 12px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;display:none;align-items:center;gap:3px;"><i class="ri-checkbox-circle-line"></i> Mark Resolved</button>
                <button onclick="adminCloseTicketModal()" style="background:rgba(255,255,255,0.15);border:none;width:30px;height:30px;border-radius:50%;color:#fff;font-size:1.1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;">✕</button>
            </div>
            <!-- Ticket context strip -->
            <div id="adminChatContextStrip" style="background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:10px 20px;font-size:12px;color:#475569;display:flex;gap:8px;flex-wrap:wrap;"></div>
            <!-- Messages -->
            <div id="adminChatHistory" style="height:calc(100vh - 300px);min-height:380px;overflow-y:auto;padding:16px;background:#f8fafc;display:flex;flex-direction:column;gap:4px;"></div>
            <!-- Input -->
            <div id="adminChatInputRow" style="border-top:1px solid #f1f5f9;padding:12px 14px;display:flex;gap:8px;align-items:center;background:#fff;">
                <input type="text" id="adminChatInput" placeholder="Type a reply to the client..."
                    style="flex:1;padding:10px 14px;border:1.5px solid #e2e8f0;border-radius:12px;font-size:0.88rem;outline:none;font-family:inherit;background:#f8fafc;"
                    onfocus="this.style.borderColor='#6c63ff'" onblur="this.style.borderColor='#e2e8f0'"
                    onkeypress="if(event.key==='Enter')adminSendChatMessage()">
                <button id="adminChatSendBtn" onclick="adminSendChatMessage()"
                    style="width:42px;height:42px;border-radius:12px;border:none;background:linear-gradient(135deg,#6c63ff,#4f46e5);color:#fff;font-size:1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                    <i class="ri-send-plane-fill"></i></button>
            </div>
            <!-- Refill Action Bar (visible only for Refill tickets) -->
            <div id="adminRefillActionBar" style="display:none;border-top:1px solid #fde68a;background:#fffbeb;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <span style="font-size:0.85rem;color:#92400e;font-weight:600;">💧 This is a Refill ticket.</span>
                <div style="display:flex;gap:8px;">
                    <button id="adminStartRefillBtn" onclick="adminStartRefillFromChat()" style="background:linear-gradient(135deg,#6c63ff,#4f46e5);color:#fff;border:none;padding:9px 18px;border-radius:10px;font-size:0.85rem;font-weight:700;cursor:pointer;">🚀 Refill Started</button>
                    <button id="adminProcessRefillBtn" onclick="adminProcessRefillFromChat()" style="background:linear-gradient(135deg,#10b981,#059669);color:#fff;border:none;padding:9px 18px;border-radius:10px;font-size:0.85rem;font-weight:700;cursor:pointer;">✅ Refill Completed</button>
                </div>
            </div>
        </div>`;
        document.body.appendChild(modal);
        // Close on backdrop click
        modal.addEventListener('click', (e) => { if (e.target === modal) adminCloseTicketModal(); });
    }

    // Toggle End Chat button visibility based on ticket.chatActive status
    const endChatBtn = document.getElementById('adminEndChatBtn');
    if (endChatBtn) {
        endChatBtn.style.display = ticket.chatActive ? 'flex' : 'none';
    }

    // Always show Mark Resolved button if the ticket is not already Resolved or Closed
    const resolveBtn = document.getElementById('adminResolveBtn');
    if (resolveBtn) {
        const isOpenOrWaiting = ticket.status !== 'Resolved' && ticket.status !== 'Closed';
        resolveBtn.style.display = isOpenOrWaiting ? 'flex' : 'none';
    }

    // Populate header
    const ticketNum = ticket.ticketNumber || ('#' + String(ticket._id).slice(-6).toUpperCase());
    document.getElementById('adminChatModalTitle').textContent = ticket.subject;
    document.getElementById('adminChatModalMeta').textContent = `${ticketNum} · ${ticket.clientName || ticket.clientEmail}`;

    // Status pill
    const pillEl = document.getElementById('adminChatModalStatusPill');
    const pillColors = { Open:'background:#fff7ed;color:#c2410c;', Pending:'background:#ede9fe;color:#6d28d9;', 'In Progress':'background:#eff6ff;color:#1d4ed8;', Resolved:'background:#f0fdf4;color:#15803d;', Closed:'background:#f1f5f9;color:#64748b;' };
    pillEl.style.cssText = (pillColors[ticket.status]||'background:#f1f5f9;color:#64748b;') + 'font-size:10px;font-weight:700;padding:4px 10px;border-radius:20px;';
    pillEl.textContent = ticket.status;

    // Context strip
    const strip = document.getElementById('adminChatContextStrip');
    strip.innerHTML = '';
    if (ticket.orderId && ticket.orderId !== 'N/A') strip.innerHTML += `<span style="background:#e0e7ff;color:#4f46e5;padding:2px 8px;border-radius:20px;font-weight:700;">Order: ${ticket.orderId}</span>`;
    if (ticket.category) strip.innerHTML += `<span style="background:#f1f5f9;color:#475569;padding:2px 8px;border-radius:20px;font-weight:700;">${ticket.category}</span>`;
    if (ticket.subcategory) strip.innerHTML += `<span style="background:#fef3c7;color:#d97706;padding:2px 8px;border-radius:20px;font-weight:700;">${ticket.subcategory}</span>`;
    if (ticket.clientEmail) strip.innerHTML += `<span style="background:#f1f5f9;color:#64748b;padding:2px 8px;border-radius:20px;">✉️ ${ticket.clientEmail}</span>`;

    // Refill action bar
    const refillBar = document.getElementById('adminRefillActionBar');
    const isRefill  = ticket.actionRequired === 'Refill';
    const isRefillDone = ticket.actionRequired === 'Completed' || ticket.status === 'Resolved' || ticket.status === 'Closed';
    if (refillBar) {
        refillBar.style.display = isRefill ? 'flex' : 'none';
        const startBtn = document.getElementById('adminStartRefillBtn');
        const processBtn = document.getElementById('adminProcessRefillBtn');
        if (startBtn && processBtn) {
            if (isRefillDone) {
                startBtn.style.display = 'none';
                processBtn.disabled = true;
                processBtn.textContent = '✅ Refill Completed';
                processBtn.style.background = '#e2e8f0';
                processBtn.style.color = '#94a3b8';
            } else {
                startBtn.style.display = 'inline-block';
                processBtn.disabled = false;
                processBtn.textContent = '✅ Refill Completed';
                processBtn.style.background = 'linear-gradient(135deg,#10b981,#059669)';
                processBtn.style.color = '#fff';
                
                if (ticket.status === 'Pending') {
                    startBtn.disabled = true;
                    startBtn.textContent = '🚀 Refill In Progress';
                    startBtn.style.background = '#e2e8f0';
                    startBtn.style.color = '#94a3b8';
                } else {
                    startBtn.disabled = false;
                    startBtn.textContent = '🚀 Refill Started';
                    startBtn.style.background = 'linear-gradient(135deg,#6c63ff,#4f46e5)';
                    startBtn.style.color = '#fff';
                }
            }
        }
    }

    // Render message history
    const history = document.getElementById('adminChatHistory');
    history.innerHTML = '';
    adminAppendBubble(`Ticket opened: ${ticket.subject}`, 'System/Bot', ticket.date);
    if (ticket.issue) adminAppendBubble(ticket.issue, ticket.clientName || 'Client', ticket.date);
    (ticket.replies || []).forEach(r => adminAppendBubble(r.text || r.message, r.sender, r.createdAt || r.date));

    // Input state
    const isClosed = ticket.status === 'Closed' || ticket.status === 'Resolved';
    document.getElementById('adminChatInput').disabled = isClosed;
    document.getElementById('adminChatSendBtn').disabled = isClosed;

    // Join the socket room
    if (window.adminSocket) {
        window.adminSocket.emit('support_agent_join', { ticketId: ticket._id, agentName: 'Admin Support', agentEmail: 'admin@vibesphere.in' });
    }

    modal.style.display = 'flex';
}

window.adminCloseTicketModal = function () {
    const modal = document.getElementById('adminTicketChatModal');
    if (modal) modal.style.display = 'none';
    adminChatCurrentTicket = null;
    window.currentActiveChatId = null;
    activeAdminTicketId = null;
};

window.adminSendChatMessage = function () {
    const inp  = document.getElementById('adminChatInput');
    const text = (inp?.value || '').trim();
    if (!text || !adminChatCurrentTicket) return;
    if (window.adminSocket) {
        window.adminSocket.emit('support_send_msg', { ticketId: adminChatCurrentTicket._id, text, sender: 'Admin' });
    }
    adminAppendBubble(text, 'Admin', new Date());
    inp.value = '';
};

window.adminStartRefillFromChat = async function () {
    if (!adminChatCurrentTicket) return;
    const btn = document.getElementById('adminStartRefillBtn');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = 'Initiating...';
    try {
        const res = await fetch('/api/admin/start-refill', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticketId: adminChatCurrentTicket._id }),
            credentials: 'include'
        });
        const data = await res.json();
        if (data.success) {
            btn.textContent = '🚀 Refill In Progress';
            btn.style.background = '#e2e8f0';
            btn.style.color = '#94a3b8';
            const pillEl = document.getElementById('adminChatModalStatusPill');
            if (pillEl) {
                pillEl.textContent = 'Pending';
                pillEl.style.cssText = 'background:#ede9fe;color:#6d28d9;font-size:10px;font-weight:700;padding:4px 10px;border-radius:20px;';
            }
            adminChatCurrentTicket.status = 'Pending';
            if (typeof fetchAdminTickets === 'function') fetchAdminTickets();
        } else {
            btn.disabled = false;
            btn.textContent = '🚀 Refill Started';
            alert(data.message || 'Failed to start refill');
        }
    } catch (e) {
        btn.disabled = false;
        btn.textContent = '🚀 Refill Started';
        alert('Error starting refill');
    }
};

window.adminProcessRefillFromChat = async function () {
    if (!adminChatCurrentTicket) return;
    const btn = document.getElementById('adminProcessRefillBtn');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = 'Processing...';
    try {
        const res  = await fetch('/api/admin/process-refill', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticketId: adminChatCurrentTicket._id }),
            credentials: 'include'
        });
        const data = await res.json();
        if (data.success) {
            btn.textContent = '✅ Refill Completed';
            btn.style.background = '#e2e8f0';
            btn.style.color = '#94a3b8';
            const startBtn = document.getElementById('adminStartRefillBtn');
            if (startBtn) startBtn.style.display = 'none';
            const pillEl = document.getElementById('adminChatModalStatusPill');
            if (pillEl) { pillEl.textContent = 'Resolved'; pillEl.style.cssText = 'background:#f0fdf4;color:#15803d;font-size:10px;font-weight:700;padding:4px 10px;border-radius:20px;'; }
            document.getElementById('adminChatInput').disabled = true;
            document.getElementById('adminChatSendBtn').disabled = true;
            adminChatCurrentTicket.status = 'Resolved';
            adminChatCurrentTicket.actionRequired = 'Completed';
            if (typeof fetchAdminTickets === 'function') fetchAdminTickets();
        } else {
            btn.disabled = false;
            btn.textContent = '✅ Refill Completed';
            alert(data.message || 'Failed to process refill');
        }
    } catch (e) {
        btn.disabled = false;
        btn.textContent = '✅ Refill Completed';
        alert('Error processing refill');
    }
};

// ---- Legacy function stubs kept for backward compat ----

window.joinLiveChat = async function (ticketId, clientName) {
    await window.openAdminTicketChat(ticketId);
};

window.handleAdminChatKey = function (event) {
    if (event.key === 'Enter') { event.preventDefault(); window.adminSendChatMessage(); }
};

window.sendAdminChatMessage = function (event) {
    if (event) event.preventDefault();
    window.adminSendChatMessage();
};

window.closeAdminChat = function () {
    window.adminCloseTicketModal();
};

window.initHelpdeskRealtime = function (socket) {
    helpdeskSocket = socket;
    window.socket = socket;
};

async function updateTicketStatus(id, status) {
    try {
        await fetch('/api/admin/update-ticket', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticketId: id, status, sender: 'Admin' }), credentials: 'include'
        });
        fetchAdminTickets();
    } catch (e) { alert('Failed to update ticket'); }
}

async function replyToTicket(id) {
    const reply = (document.getElementById('reply-' + id)?.value || '').trim();
    if (!reply) return alert('Please type a reply');
    try {
        await fetch('/api/admin/update-ticket', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticketId: id, reply, sender: 'Admin' }), credentials: 'include'
        });
        fetchAdminTickets();
    } catch (e) { alert('Failed to send reply'); }
}

window.fetchAdminTickets = fetchAdminTickets;
// ==========================================
// 📚 RESOURCE HUB FUNCTIONS
// ==========================================
function toggleResourceInput() {
    const type = document.getElementById('resType').value;
    document.getElementById('resContentWrap').style.display = type === 'pdf' ? 'none' : 'block';
    document.getElementById('resFileWrap').style.display = type === 'pdf' ? 'block' : 'none';
}
async function fetchAdminResources() {
    try {
        const res = await fetch('/api/resources', { credentials: 'include' });
        const data = await res.json();
        const list = document.getElementById('resourcesList');
        list.innerHTML = '';
        if (!data.resources || data.resources.length === 0) {
            list.innerHTML = '<div class="chat-empty" style="grid-column:1/-1;">No resources added yet.</div>';
            return;
        }
        data.resources.forEach(r => {
            const inferredIcon = r.type === 'pdf'
                ? '📄'
                : r.type === 'text'
                    ? '📝'
                    : /\.(png|jpe?g|webp|gif)$/i.test(r.content || '')
                        ? '🖼️'
                        : /\.(doc|docx)$/i.test(r.content || '')
                            ? '📘'
                            : '🔗';
            const contentHtml = r.type === 'link' ? `<a href="${r.content}" target="_blank" style="color:#6c63ff;text-decoration:none;word-break:break-all;">${escapeHtml(r.content)}</a>`
                : r.type === 'pdf' ? `<a href="${r.content}" target="_blank" style="color:#6c63ff;text-decoration:none;">📥 Download PDF</a>`
                    : `<p style="font-size:13px;color:#475569;margin:0;white-space:pre-wrap;">${escapeHtml(r.content)}</p>`;
            list.innerHTML += `
        <div class="resource-drive-card">
            <div class="resource-head">
                <div style="display:flex;gap:12px;align-items:flex-start;">
                    <div class="resource-kind-icon">${inferredIcon}</div>
                    <div>
                        <h4 style="margin:0 0 4px;color:#1e293b;">${escapeHtml(r.title)}</h4>
                        <span style="font-size:12px;background:#eff6ff;color:#1d4ed8;padding:4px 10px;border-radius:999px;font-weight:700;">${String(r.type || 'link').toUpperCase()}</span>
                    </div>
                </div>
                <button onclick="deleteResource('${r._id}')" class="resource-icon-btn" style="width:36px;height:36px;">🗑️</button>
            </div>
            ${contentHtml}
            <div style="margin-top:12px;font-size:11px;color:#94a3b8;">${new Date(r.date).toLocaleDateString()}</div>
        </div>`;
        });
    } catch (e) { console.error('Resources fetch error:', e); }
}
async function addResource() {
    const title = document.getElementById('resTitle').value.trim();
    const type = document.getElementById('resType').value;
    if (!title) return alert('Title is required!');
    const formData = new FormData();
    formData.append('title', title);
    formData.append('type', type);
    if (type === 'pdf') {
        const file = document.getElementById('resFile').files[0];
        if (!file) return alert('Please select a PDF file!');
        formData.append('file', file);
        formData.append('content', '');
    } else {
        const content = document.getElementById('resContent').value.trim();
        if (!content) return alert('Content/URL is required!');
        formData.append('content', content);
    }
    try {
        const res = await fetch('/api/admin/add-resource', {
            method: 'POST', credentials: 'include',
            body: formData
        });
        const data = await res.json();
        alert(data.message);
        document.getElementById('resTitle').value = '';
        document.getElementById('resContent').value = '';
        if (document.getElementById('resFile')) document.getElementById('resFile').value = '';
        fetchAdminResources();
    } catch (e) { alert('Failed to add resource'); }
}
async function deleteResource(id) {
    if (!confirm('Delete this resource?')) return;
    try {
        await fetch('/api/admin/delete-resource/' + id, { method: 'DELETE', credentials: 'include' });
        fetchAdminResources();
    } catch (e) { alert('Failed to delete'); }
}
function bindResourceEvents() {
    const resourceDropzone = document.getElementById('resourceDropzone');
    if (resourceDropzone && resourceDropzone.dataset.bound !== 'true') {
        resourceDropzone.dataset.bound = 'true';
        resourceDropzone.addEventListener('dragover', (event) => {
            event.preventDefault();
        });
        resourceDropzone.addEventListener('drop', (event) => {
            event.preventDefault();
            const file = event.dataTransfer?.files?.[0];
            if (!file) return;
            document.getElementById('resType').value = 'pdf';
            toggleResourceInput();
            const fileInput = document.getElementById('resFile');
            try {
                const dt = new DataTransfer();
                dt.items.add(file);
                fileInput.files = dt.files;
            } catch (e) {
                showToast('Drag-and-drop ready. Please choose the PDF again if your browser blocked the file handoff.', 'warning');
            }
        });
    }
}

window.bindContentKnowledgeEvents = function () {
    bindBlogEvents();
    bindResourceEvents();
};
// ==========================================
// 🎬 MEETING FUNCTIONS
// ==========================================
async function scheduleMeeting() {
    const topic = document.getElementById('meetTopic').value.trim();
    const localTime = document.getElementById('meetTime').value;
    const password = document.getElementById('meetPass').value.trim();
    if (!topic || !localTime) return alert('Topic & Time required!');
    // 🟢 Timezone Fix: Convert local time to UTC (ISO)
    const scheduledTime = new Date(localTime).toISOString();
    try {
        const res = await fetch('/api/admin/create-meeting', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ topic, scheduledTime, password }), credentials: 'include'
        });
        const data = await res.json();
        alert(data.message);
        document.getElementById('meetTopic').value = '';
        document.getElementById('meetTime').value = '';
        document.getElementById('meetPass').value = '';
        fetchMeetings();
    } catch (e) { alert('Failed to schedule meeting'); }
}
async function fetchMeetings() {
    try {
        const res = await fetch('/api/meetings', { credentials: 'include' });
        const data = await res.json();
        const list = document.getElementById('meetingsList');
        list.innerHTML = '';
        if (!data.meetings || data.meetings.length === 0) {
            list.innerHTML = '<div style="text-align:center;color:#94a3b8;padding:40px;grid-column:1/-1;">No meetings scheduled yet 🎬</div>';
            return;
        }
        data.meetings.forEach(m => {
            const statusColors = { 'Scheduled': '#f59e0b', 'Live': '#10b981', 'Ended': '#94a3b8' };
            const statusBg = { 'Scheduled': '#fffbeb', 'Live': '#f0fdf4', 'Ended': '#f8fafc' };
            const isUpcoming = new Date(m.scheduledTime) > new Date() || m.status === 'Live';
            // 🟢 Escape quotes for safe onclick handlers
            const safeTopic = (m.topic || "").replace(/'/g, "\\'");
            const safeRoom = (m.roomName || "").replace(/'/g, "\\'");
            list.innerHTML += `
        <div class="staff-card" style="padding:20px;border-left:4px solid ${statusColors[m.status] || '#cbd5e1'};">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                <span style="font-size:12px;padding:3px 10px;border-radius:12px;font-weight:bold;background:${statusBg[m.status]};color:${statusColors[m.status]};">${m.status === 'Live' ? '🔴 LIVE' : m.status === 'Ended' ? '⭕ Ended' : '📅 Scheduled'} ${m.password ? '🔒' : ''}</span>
                <div style="display:flex;gap:5px;">
                    <button onclick="openEditMeetingModal('${m._id}', '${safeTopic}', '${m.scheduledTime}')" style="background:#f1f5f9;border:none;color:#64748b;padding:4px 8px;border-radius:6px;cursor:pointer;font-size:11px;">✏️</button>
                    <button onclick="deleteMeeting('${m._id}')" style="background:#fee2e2;border:none;color:#ef4444;padding:4px 8px;border-radius:6px;cursor:pointer;font-size:11px;">🗑️</button>
                </div>
            </div>
            <h4 style="margin-bottom:8px;color:#1e293b;">${m.topic}</h4>
            <p style="font-size:13px;color:#64748b;margin-bottom:12px;">🕒 ${new Date(m.scheduledTime).toLocaleString()}</p>
            
            <div style="display:flex;gap:8px;">
                ${isUpcoming ? `<button onclick="joinMeeting('${safeRoom}', 'Admin')" style="flex:1;background:#6c63ff;color:white;border:none;padding:10px;border-radius:8px;cursor:pointer;font-weight:bold;font-size:14px;transition:0.3s;" onmouseover="this.style.background='#5a52d5'" onmouseout="this.style.background='#6c63ff'">🎬 Join Meeting</button>` : ''}
                <button onclick="copyMeetingLink('${safeRoom}', this)" style="flex:1;background:#f1f5f9;color:#64748b;border:none;padding:10px;border-radius:8px;cursor:pointer;font-weight:bold;font-size:14px;">🔗 Copy Link</button>
            </div>
        </div>`;
        });
    } catch (e) { console.error('Meetings error:', e); }
}
async function deleteMeeting(id) {
    if (!confirm('Delete this meeting?')) return;
    try {
        await fetch('/api/admin/delete-meeting/' + id, { method: 'DELETE', credentials: 'include' });
        fetchMeetings();
    } catch (e) { alert('Failed to delete'); }
}
function joinMeeting(roomName, displayName) {
    // Hide meetings list section and show JaaS container
    document.getElementById('meetings-section').style.display = 'none';
    document.getElementById('jaas-container').style.display = 'flex';
    document.body.style.overflow = 'hidden';
    const container = document.getElementById('jitsi-iframe-wrapper');
    container.innerHTML = '';
    // Load JaaS External API script
    const script = document.createElement('script');
    script.src = 'https://8x8.vc/external_api.js';
    script.onload = () => {
        const cleanRoomName = roomName.trim();
        window.currentJaasRoomName = cleanRoomName;
        const api = new JitsiMeetExternalAPI('8x8.vc', {
            roomName: cleanRoomName,
            parentNode: container,
            width: '100%',
            height: '100%',
            userInfo: { displayName: displayName || 'Admin' },
            configOverwrite: {
                startWithAudioMuted: true,
                startWithVideoMuted: false,
                prejoinPageEnabled: true
            },
            interfaceConfigOverwrite: {
                TOOLBAR_BUTTONS: ['microphone', 'camera', 'desktop', 'chat', 'raisehand', 'participants-pane', 'tileview', 'hangup'],
                SHOW_JITSI_WATERMARK: false,
                SHOW_WATERMARK_FOR_GUESTS: false
            }
        });
        window.currentJaasApi = api;
        api.addEventListener('videoConferenceLeft', () => {
            leaveJaasCall();
        });
    };
    document.body.appendChild(script);
}
function toggleFullScreen(elemId) {
    const elem = document.getElementById(elemId);
    if (!document.fullscreenElement) {
        if (elem.requestFullscreen) elem.requestFullscreen();
        else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen();
        else if (elem.msRequestFullscreen) elem.msRequestFullscreen();
    } else {
        if (document.exitFullscreen) document.exitFullscreen();
    }
}
// 🟢 NAYA: Unified Copy Link Function
window.copyMeetingLink = function (arg1, arg2) {
    let link = "";
    let btn = null;
    if (arg1 === 'jaas-copy-btn') {
        if (!window.currentJaasRoomName) return;
        const roomId = window.currentJaasRoomName.split('/').pop();
        link = window.location.origin + '/join-meeting?room=' + encodeURIComponent(roomId);
        btn = document.getElementById(arg1);
    } else {
        const roomId = arg1.split('/').pop();
        link = window.location.origin + '/join-meeting?room=' + encodeURIComponent(roomId);
        btn = arg2;
    }
    if (link && btn) {
        navigator.clipboard.writeText(link).then(() => {
            const originalText = btn.innerHTML;
            btn.innerHTML = '✅ Copied!';
            const originalColor = btn.style.color;
            btn.style.color = '#10b981';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.style.color = originalColor;
            }, 2000);
        }).catch(err => console.error('Copy failed:', err));
    }
}
// 🟢 NAYA: Meeting Rescheduling Logic
window.openEditMeetingModal = function (id, topic, time) {
    window.editingMeetingId = id;
    document.getElementById('editMeetTopic').innerText = topic;
    const d = new Date(time);
    const localStr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    document.getElementById('editMeetTime').value = localStr;
    document.getElementById('editMeetingModal').style.display = 'flex';
}
window.closeEditMeetingModal = function () {
    document.getElementById('editMeetingModal').style.display = 'none';
}
window.updateMeetingTime = async function () {
    const localTime = document.getElementById('editMeetTime').value;
    if (!localTime) return;
    // 🟢 Timezone Fix: Convert local time to UTC (ISO)
    const newTime = new Date(localTime).toISOString();
    try {
        const res = await fetch('/api/admin/update-meeting-time', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ meetingId: window.editingMeetingId, newTime }),
            credentials: 'include'
        });
        const data = await res.json();
        if (data.success) {
            alert(data.message);
            closeEditMeetingModal();
            fetchMeetings();
        }
    } catch (e) { alert("Failed to update time"); }
}
function leaveJaasCall() {
    if (document.fullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen();
    }
    if (window.currentJaasApi) {
        window.currentJaasApi.dispose();
        window.currentJaasApi = null;
    }
    document.getElementById('jitsi-iframe-wrapper').innerHTML = '';
    document.getElementById('jaas-container').style.display = 'none';
    document.getElementById('meetings-section').style.display = 'block';
    document.body.style.overflow = '';
}
// Socket: Listen for new meeting notifications
socket.on('new_meeting_scheduled', (data) => {
    console.log('🎬 Meeting Scheduled:', data.topic);
});

// Window Bindings
window.fetchReviews = fetchReviews;
window.deleteReview = deleteReview;
window.fetchPendingReviews = fetchPendingReviews;
window.moderateReview = moderateReview;
window.fetchBlogs = fetchBlogs;
window.fetchAutoBlogConfig = fetchAutoBlogConfig;
window.generateSlug = generateSlug;
window.initBlogEditor = initBlogEditor;
window.fetchAdminTickets = fetchAdminTickets;
window.updateTicketStatus = updateTicketStatus;
window.replyToTicket = replyToTicket;
window.fetchAdminResources = fetchAdminResources;
window.addResource = addResource;
window.deleteResource = deleteResource;
window.scheduleMeeting = scheduleMeeting;
window.fetchMeetings = fetchMeetings;
window.deleteMeeting = deleteMeeting;
window.joinMeeting = joinMeeting;

window.adminEndActiveChat = function () {
    if (!adminChatCurrentTicket) return;
    if (confirm('Are you sure you want to end this live chat session?')) {
        window.adminSocket.emit('support_close_chat', { ticketId: adminChatCurrentTicket._id, userType: 'Admin' });
    }
};

window.adminResolveActiveTicket = async function () {
    if (!adminChatCurrentTicket) return;
    if (confirm('Are you sure you want to mark this ticket as Resolved?')) {
        try {
            const res = await fetch('/api/admin/resolve-ticket', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ticketId: adminChatCurrentTicket._id }),
                credentials: 'include'
            });
            const data = await res.json();
            if (data.success) {
                alert('Ticket resolved successfully!');

                const endChatBtn = document.getElementById('adminEndChatBtn');
                const resolveBtn = document.getElementById('adminResolveBtn');
                if (endChatBtn) endChatBtn.style.display = 'none';
                if (resolveBtn) resolveBtn.style.display = 'none';

                const pillEl = document.getElementById('adminChatModalStatusPill');
                if (pillEl) {
                    pillEl.textContent = 'Resolved';
                    pillEl.style.cssText = 'background:#f0fdf4;color:#15803d;font-size:10px;font-weight:700;padding:4px 10px;border-radius:20px;';
                }

                adminChatCurrentTicket.status = 'Resolved';
                adminChatCurrentTicket.chatActive = false;

                if (typeof fetchAdminTickets === 'function') fetchAdminTickets();
            } else {
                alert(data.error || 'Failed to resolve ticket.');
            }
        } catch (e) {
            alert('Failed to connect to resolve endpoint.');
        }
    }
};

window.triggerAdminTicketRefresh = async function () {
    const btn = document.getElementById('refreshTicketsBtn');
    if (!btn) return;
    btn.disabled = true;
    btn.innerHTML = `<span class="refresh-spinning">🔄</span> Refreshing...`;
    
    if (typeof fetchAdminTickets === 'function') {
        await fetchAdminTickets();
    }
    
    setTimeout(() => {
        btn.disabled = false;
        btn.innerHTML = `🔄 Refresh`;
    }, 400);
};
