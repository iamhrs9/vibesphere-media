(function () {
    let financeTrendChart = null;

    function escFinJs(str) {
        return String(str ?? '')
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'")
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function renderFinanceSection() {
        return `
            <div class="premium-section finance-shell">
                <div class="finance-glass-hero">
                    <div class="section-header" style="position:relative;z-index:1;">
                        <div>
                            <span class="finance-hero-eyebrow"><i class="ri-line-chart-line"></i> Fintech &amp; Ledger Desk</span>
                            <h2 class="section-title">Finance</h2>
                            <p class="section-subtitle">Real-time paid revenue, net profit, salaries, expenses, and manual payment approvals.</p>
                        </div>
                        <div class="section-actions">
                            <button class="section-refresh-btn" style="background:rgba(255,255,255,0.88);backdrop-filter:blur(10px);" onclick="fetchFinanceData()"><i class="ri-refresh-line"></i> Refresh</button>
                        </div>
                    </div>

                    <div class="finance-metrics" style="position:relative;z-index:1;">
                        <div class="finance-card">
                            <span class="label"><span>Paid Revenue</span><i class="ri-arrow-up-circle-line" style="color:#16a34a;"></i></span>
                            <div id="financeTotalRevenue" class="amount" style="color:#15803d;">₹0</div>
                            <div class="sub">Verified non-refunded sales</div>
                        </div>
                        <div class="finance-card">
                            <span class="label"><span>Net Profit</span><i class="ri-funds-line" style="color:#4f46e5;"></i></span>
                            <div id="financeNetProfit" class="amount" style="color:#4338ca;">₹0</div>
                            <div class="sub">Revenue - Expenses - Salaries</div>
                        </div>
                        <div class="finance-card">
                            <span class="label"><span>Total Expenses</span><i class="ri-shopping-bag-line" style="color:#dc2626;"></i></span>
                            <div id="financeTotalExpenses" class="amount" style="color:#b91c1c;">₹0</div>
                            <div class="sub">Ads, server &amp; tools spend</div>
                        </div>
                        <div class="finance-card">
                            <span class="label"><span>Salaries Paid</span><i class="ri-wallet-3-line" style="color:#0f766e;"></i></span>
                            <div id="financeTotalSalariesPaid" class="amount" style="color:#0f766e;">₹0</div>
                            <div class="sub">Approved staff payouts</div>
                        </div>
                        <div class="finance-card">
                            <span class="label"><span>Pending Salary</span><i class="ri-time-line" style="color:#d97706;"></i></span>
                            <div id="financePendingStaffSalary" class="amount" style="color:#b45309;">₹0</div>
                            <div class="sub">Awaiting staff payout</div>
                        </div>
                    </div>
                </div>

                <div class="finance-grid">
                    <div class="chart-card">
                        <div class="section-header" style="margin-bottom:14px;">
                            <div>
                                <strong style="font-size:1rem;color:var(--text);">Revenue vs Expenses &amp; Salaries</strong>
                                <p class="section-subtitle" style="margin-top:4px;">Month-wise verified cashflow across selected year.</p>
                            </div>
                            <div class="section-actions">
                                <select id="financeMonthFilter" class="approvals-filter" onchange="handleFinanceFilterChange()">
                                    <option value="all">All Months</option>
                                </select>
                                <select id="financeYearFilter" class="approvals-filter" onchange="handleFinanceFilterChange()"></select>
                            </div>
                        </div>
                        <div class="finance-chart-frame">
                            <canvas id="financeTrendChart"></canvas>
                        </div>
                    </div>

                    <div class="finance-glass-panel">
                        <h3 style="margin:0 0 4px;font-size:1.05rem;font-weight:800;color:#0f172a;">➕ Log Business Expense</h3>
                        <p style="margin:0 0 14px;font-size:0.8rem;color:#64748b;">Record ads, server, tools or operational spends.</p>
                        <div style="display:flex;flex-direction:column;gap:12px;">
                            <div>
                                <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Title</label>
                                <input type="text" id="expTitle" class="finance-form-control" placeholder="e.g. Facebook Ads / Hosting">
                            </div>
                            <div>
                                <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Amount (₹)</label>
                                <input type="number" id="expAmount" class="finance-form-control" step="0.01" min="0.01" placeholder="5000">
                            </div>
                            <div>
                                <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Category</label>
                                <select id="expCategory" class="finance-form-control">
                                    <option value="Ads">📢 Ads &amp; Marketing</option>
                                    <option value="Server">🖥️ Server &amp; Infra</option>
                                    <option value="Salaries">💼 Salaries</option>
                                    <option value="Tools">🛠️ Software &amp; Tools</option>
                                    <option value="General">📦 General</option>
                                </select>
                            </div>
                            <button type="button" id="addExpenseBtn" onclick="addExpense(this)" style="width:100%;height:40px;min-height:40px;border:none;border-radius:12px;background:linear-gradient(135deg,#4f46e5,#2563eb);color:#fff;font-size:0.88rem;font-weight:700;cursor:pointer;box-shadow:0 8px 18px rgba(79,70,229,0.22);">Add Expense</button>
                        </div>
                    </div>
                </div>

                <div class="modern-table-shell">
                    <div class="table-head">
                        <div>
                            <h3 style="margin:0;font-size:1.02rem;color:#b45309;display:flex;align-items:center;gap:8px;">
                                <i class="ri-shield-check-line"></i> Pending Wallet Recharge Approvals
                                <span id="financePendingCountBadge" style="font-size:0.72rem;padding:2px 9px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:800;">0</span>
                            </h3>
                            <p class="section-subtitle" style="margin-top:6px;">Review and verify uploaded manual wallet top-up UTRs &amp; screenshots. Order payments are verified directly in Orders / SMM Orders.</p>
                        </div>
                    </div>
                    <div class="table-responsive" style="overflow-x:auto;width:100%;">
                        <table class="modern-list-table">
                            <thead>
                                <tr>
                                    <th>Order &amp; Customer</th>
                                    <th>Amount</th>
                                    <th>UTR / Ref</th>
                                    <th>Proof</th>
                                    <th>Date</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody id="financePendingPaymentsTable">
                                <tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:24px;">Loading pending payments...</td></tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="modern-table-shell">
                    <div class="table-head">
                        <div>
                            <h3 style="margin:0;font-size:1.02rem;color:var(--text);">Transactions Ledger</h3>
                            <p class="section-subtitle" style="margin-top:6px;">Recent verified income, expense, and salary payout entries.</p>
                        </div>
                        <div class="finance-filter-tabs">
                            <button type="button" class="finance-filter-btn active" data-finance-filter="all" onclick="setFinanceTransactionFilter('all')">All</button>
                            <button type="button" class="finance-filter-btn" data-finance-filter="income" onclick="setFinanceTransactionFilter('income')">Income</button>
                            <button type="button" class="finance-filter-btn" data-finance-filter="expense" onclick="setFinanceTransactionFilter('expense')">Expense</button>
                            <button type="button" class="finance-filter-btn" data-finance-filter="salaries" onclick="setFinanceTransactionFilter('salaries')">Salaries</button>
                        </div>
                    </div>
                    <div class="table-responsive transaction-list-table" style="overflow-x:auto;width:100%;">
                        <table class="modern-list-table">
                            <thead>
                                <tr>
                                    <th>Transaction</th>
                                    <th>Type</th>
                                    <th>Meta</th>
                                    <th>Date</th>
                                    <th>Amount</th>
                                    <th style="text-align:right;">Action</th>
                                </tr>
                            </thead>
                            <tbody id="financeTransactionsTable">
                                <tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:24px;">Transactions will appear here.</td></tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    function mountAdminFinanceSection(targetId) {
        const target = document.getElementById(targetId || 'finance-section');
        if (!target || target.dataset.moduleMounted === 'true') return;
        target.innerHTML = renderFinanceSection();
        target.dataset.moduleMounted = 'true';
    }

                function isSalaryFinanceTransaction(item) {
                    const haystack = [
                        item?.title,
                        item?.subtitle,
                        item?.meta
                    ].join(' ').toLowerCase();
                    return haystack.includes('salary') || haystack.includes('salaries');
                }

                function seedFinanceFilters(selectedYear, selectedMonth = 'all') {
                    const monthSelect = document.getElementById('financeMonthFilter');
                    const yearSelect = document.getElementById('financeYearFilter');
                    if (!monthSelect || !yearSelect) return;

                    if (!monthSelect.dataset.seeded) {
                        const monthOptions = ['<option value="all">All Months</option>'].concat(
                            Array.from({ length: 12 }).map((_, index) => {
                                const month = index + 1;
                                const label = adminMonthLabel(month, 2026).replace(/\s+\d+$/, '');
                                return `<option value="${month}">${label}</option>`;
                            })
                        );
                        monthSelect.innerHTML = monthOptions.join('');
                        monthSelect.dataset.seeded = 'true';
                    }

                    const baseYear = Number(selectedYear) || new Date().getFullYear();
                    const yearOptions = [baseYear + 1, baseYear, baseYear - 1, baseYear - 2]
                        .filter((year, index, arr) => arr.indexOf(year) === index)
                        .map((year) => `<option value="${year}">${year}</option>`)
                        .join('');
                    yearSelect.innerHTML = yearOptions;
                    yearSelect.value = String(baseYear);
                    monthSelect.value = String(selectedMonth || 'all');
                }

                function getFilteredFinanceTransactions() {
                    const transactions = Array.isArray(adminUiState.financeTransactions) ? adminUiState.financeTransactions : [];
                    const filter = adminUiState.financeTransactionFilter || 'all';
                    if (filter === 'income') return transactions.filter((item) => item.kind === 'credit');
                    if (filter === 'expense') return transactions.filter((item) => item.kind === 'debit' && !isSalaryFinanceTransaction(item));
                    if (filter === 'salaries') return transactions.filter((item) => isSalaryFinanceTransaction(item));
                    return transactions;
                }

                function renderFinanceTransactions() {
                    const tbody = document.getElementById('financeTransactionsTable');
                    if (!tbody) return;

                    const filteredTransactions = getFilteredFinanceTransactions();
                    document.querySelectorAll('[data-finance-filter]').forEach((button) => {
                        button.classList.toggle('active', button.dataset.financeFilter === adminUiState.financeTransactionFilter);
                    });

                    if (!filteredTransactions.length) {
                        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:24px;">No transactions match the selected filter.</td></tr>';
                        return;
                    }

                    tbody.innerHTML = filteredTransactions.map((item) => `
                        <tr>
                            <td><strong>${escapeHtml(item.title)}</strong><br><small style="color:#94a3b8;">${escapeHtml(item.subtitle || '')}</small></td>
                            <td><span style="padding:5px 10px;border-radius:999px;font-size:12px;font-weight:700;background:${item.kind === 'credit' ? '#dcfce7' : '#f1f5f9'};color:${item.kind === 'credit' ? '#166534' : '#334155'};">${item.kind === 'credit' ? 'Credit' : 'Debit'}</span></td>
                            <td>${escapeHtml(item.meta || '—')}</td>
                            <td>${formatAdminDate(item.date)}</td>
                            <td class="${item.kind}">${item.kind === 'credit' ? '+' : '-'}${formatCurrency(item.amount)}</td>
                            <td style="text-align:right;">
                                ${item.expenseId
                                    ? `<button onclick="deleteExpense('${item.expenseId}')" class="delete-btn" style="padding:5px 10px;font-size:12px;" title="Delete Expense">🗑️</button>`
                                    : '<span style="color:#cbd5e1;">—</span>'}
                            </td>
                        </tr>
                    `).join('');
                }


                async function fetchFinanceData() {
                    await fetchFinanceOverview();
                }

                function handleFinanceFilterChange() {
                    fetchFinanceOverview();
                }

                async function fetchFinanceOverview() {
                    try {
                        const month = document.getElementById('financeMonthFilter')?.value || 'all';
                        const year = document.getElementById('financeYearFilter')?.value || new Date().getFullYear();
                        const params = new URLSearchParams({ year: String(year) });
                        if (month && month !== 'all') params.set('month', String(month));

                        const res = await fetch(`/api/finance/stats?${params.toString()}`, { credentials: 'include' });
                        const data = await res.json();
                        if (!data.success) throw new Error(data.message || 'Failed to load finance overview.');

                        const summary = data.summary || {};
                        const filters = data.filters || {};
                        seedFinanceFilters(filters.year || year, filters.month || month);
                        const totalRevenue = Number(data.totalRevenue ?? summary.totalRevenue ?? 0);
                        const totalSalaryPaid = Number(data.totalSalaryPaid ?? summary.totalSalaryPaid ?? summary.totalSalariesPaid ?? 0);
                        const totalExpenses = Number(data.totalExpenses ?? summary.totalExpenses ?? 0);
                        const pendingSalary = Number(data.pendingSalary ?? summary.pendingSalary ?? summary.pendingStaffSalary ?? 0);
                        const netProfit = Number(data.netProfit ?? summary.netProfit ?? (totalRevenue - totalExpenses - totalSalaryPaid));
                        document.getElementById('financeTotalRevenue').innerText = formatCurrency(totalRevenue);
                        const profitEl = document.getElementById('financeNetProfit');
                        if (profitEl) {
                            profitEl.innerText = formatCurrency(netProfit);
                            profitEl.style.color = netProfit < 0 ? '#dc2626' : '#4338ca';
                        }
                        document.getElementById('financeTotalSalariesPaid').innerText = formatCurrency(totalSalaryPaid);
                        document.getElementById('financeTotalExpenses').innerText = formatCurrency(totalExpenses);
                        document.getElementById('financePendingStaffSalary').innerText = formatCurrency(pendingSalary);
                        adminUiState.financeTransactions = Array.isArray(data.transactions) ? data.transactions : [];
                        renderFinanceTransactions();

                        // Fetch Pending Manual Payments
                        fetchPendingManualPayments();

                        const canvas = document.getElementById('financeTrendChart');
                        if (canvas) {
                            if (financeTrendChart) financeTrendChart.destroy();
                            const activeMonthVal = String(filters.month || month || 'all');
                            const isSingleMonth = activeMonthVal !== 'all' && Number(activeMonthVal) > 0;
                            financeTrendChart = new Chart(canvas, {
                                type: isSingleMonth ? 'bar' : 'line',
                                data: {
                                    labels: (data.chart || []).map((item) => item.label),
                                    datasets: [
                                        {
                                            label: 'Revenue',
                                            data: (data.chart || []).map((item) => item.revenue),
                                            borderColor: '#16a34a',
                                            backgroundColor: isSingleMonth ? 'rgba(22, 163, 74, 0.78)' : 'rgba(22, 163, 74, 0.14)',
                                            borderRadius: isSingleMonth ? 8 : 0,
                                            tension: 0.32,
                                            fill: !isSingleMonth,
                                            borderWidth: isSingleMonth ? 0 : 2.5
                                        },
                                        {
                                            label: 'Expenses',
                                            data: (data.chart || []).map((item) => item.expenses),
                                            borderColor: '#2563eb',
                                            backgroundColor: isSingleMonth ? 'rgba(37, 99, 235, 0.75)' : 'rgba(37, 99, 235, 0.1)',
                                            borderRadius: isSingleMonth ? 8 : 0,
                                            tension: 0.32,
                                            fill: !isSingleMonth,
                                            borderWidth: isSingleMonth ? 0 : 2.5
                                        },
                                        {
                                            label: 'Salary Payouts',
                                            data: (data.chart || []).map((item) => item.salaryPayouts || 0),
                                            borderColor: '#f97316',
                                            backgroundColor: isSingleMonth ? 'rgba(249, 115, 22, 0.78)' : 'rgba(249, 115, 22, 0.14)',
                                            borderRadius: isSingleMonth ? 8 : 0,
                                            tension: 0.32,
                                            fill: !isSingleMonth,
                                            borderWidth: isSingleMonth ? 0 : 2.5
                                        }
                                    ]
                                },
                                options: {
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    resizeDelay: 120,
                                    plugins: {
                                        legend: {
                                            position: 'top',
                                            labels: { usePointStyle: true, boxWidth: 8, color: '#334155' }
                                        },
                                        tooltip: {
                                            callbacks: {
                                                label: (context) => `${context.dataset.label}: ${formatCurrency(context.parsed.y)}`
                                            }
                                        }
                                    },
                                    scales: {
                                        y: {
                                            beginAtZero: true,
                                            ticks: {
                                                color: '#64748b',
                                                callback: (value) => `₹${Number(value).toLocaleString('en-IN')}`
                                            },
                                            grid: { color: 'rgba(226, 232, 240, 0.8)' }
                                        },
                                        x: {
                                            ticks: { color: '#64748b' },
                                            grid: { display: false }
                                        }
                                    }
                                }
                            });
                        }
                    } catch (e) {
                        console.error('Finance overview error:', e);
                        showToast(e.message || 'Failed to load finance overview.', 'error');
                    }
                }

                async function addExpense(btnEl) {
                    const title = document.getElementById('expTitle').value.trim();
                    const rawAmt = Number(document.getElementById('expAmount').value || 0);
                    const category = document.getElementById('expCategory').value;
                    if (!title || !Number.isFinite(rawAmt) || rawAmt <= 0) {
                        showToast('Please enter a valid expense title and amount.', 'warning');
                        return;
                    }
                    const btn = btnEl || document.getElementById('addExpenseBtn');
                    const prevText = btn ? btn.textContent : 'Add Expense';
                    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }

                    try {
                        const res = await fetch('/api/admin/add-expense', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ title, amount: rawAmt, category }),
                            credentials: 'include'
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok || !data.success) throw new Error(data.error || data.message || 'Failed to add expense');
                        showToast(data.message || 'Expense added successfully!', 'success');
                        document.getElementById('expTitle').value = '';
                        document.getElementById('expAmount').value = '';
                        await fetchFinanceData();
                    } catch (e) {
                        showToast(e.message || 'Failed to add expense', 'error');
                    } finally {
                        if (btn) { btn.disabled = false; btn.textContent = prevText; }
                    }
                }

                async function deleteExpense(id) {
                    if (!confirm('Delete this expense entry?')) return;
                    try {
                        const res = await fetch('/api/admin/delete-expense/' + encodeURIComponent(id), { method: 'DELETE', credentials: 'include' });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to delete expense');
                        showToast(data.message || 'Expense deleted!', 'success');
                        await fetchFinanceData();
                    } catch (e) {
                        showToast(e.message || 'Failed to delete expense', 'error');
                    }
                }



    window.setFinanceTransactionFilter = function (filter) {
        adminUiState.financeTransactionFilter = filter || 'all';
        renderFinanceTransactions();
    };

    async function fetchPendingManualPayments() {
        try {
            const tbody = document.getElementById('financePendingPaymentsTable');
            const badge = document.getElementById('financePendingCountBadge');
            if (!tbody) return;
            const res = await fetch('/api/admin/manual-payments?type=wallet_topup', { credentials: 'include' });
            const data = await res.json();
            const list = (data.success && Array.isArray(data.orders))
                ? data.orders.filter((order) => String(order?.orderType || '') === 'wallet_topup')
                : [];
            if (badge) badge.textContent = String(list.length);

            if (!list.length) {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:24px;font-weight:600;">No pending manual wallet recharge requests.</td></tr>';
                return;
            }

            tbody.innerHTML = list.map(order => {
                const jsOrderId = escFinJs(order.orderId || '');
                const amt = Number(order.finalAmount || order.orderAmount || 0);
                return `
                <tr>
                    <td>
                        <strong style="color:#0f172a;">${escapeHtml(order.orderId)}</strong><br>
                        <small style="color:#64748b;">${escapeHtml(order.customerName || 'User')} (${escapeHtml(order.phone || 'No Phone')})</small>
                    </td>
                    <td style="font-weight:800; color:#15803d;">₹${amt.toFixed(2)}</td>
                    <td><code style="background:rgba(241,245,249,0.9);padding:3px 8px;border-radius:6px;font-size:0.8rem;">${escapeHtml(order.paymentId || 'N/A')}</code></td>
                    <td>
                        ${order.manualPaymentProof
                            ? `<a href="${escapeHtml(order.manualPaymentProof)}" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none;font-size:0.8rem;font-weight:700;">View Proof ↗</a>`
                            : '<span style="color:#94a3b8;font-size:0.78rem;">No file</span>'}
                    </td>
                    <td><small style="color:#64748b;font-weight:600;">${escapeHtml(order.date || '—')}</small></td>
                    <td>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                            <button type="button" onclick="approveManualPayment('${jsOrderId}', this)" class="finance-action-pill approve">✅ Approve</button>
                            <button type="button" onclick="rejectManualPayment('${jsOrderId}', this)" class="finance-action-pill reject">❌ Reject</button>
                        </div>
                    </td>
                </tr>
            `;
            }).join('');
        } catch (e) {
            console.error('Failed to load pending payments:', e);
        }
    }

    async function approveManualPayment(orderId, btnEl) {
        if (!confirm(`Approve manual payment for ${orderId}? The order will be marked Paid.`)) return;
        const btn = btnEl || null;
        const originalHtml = btn ? btn.innerHTML : '✅ Approve';
        if (btn) {
            btn.innerHTML = 'Approving...';
            btn.disabled = true;
        }
        try {
            const res = await fetch(`/api/admin/manual-payments/${encodeURIComponent(orderId)}/approve`, {
                method: 'POST',
                credentials: 'include'
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                showToast('Payment approved successfully!', 'success');
                await fetchFinanceData();
            } else {
                throw new Error(data.error || 'Failed to approve payment');
            }
        } catch (e) {
            showToast(e.message || 'Failed to approve payment', 'error');
            if (btn) {
                btn.innerHTML = originalHtml;
                btn.disabled = false;
            }
        }
    }

    async function rejectManualPayment(orderId, btnEl) {
        const reason = prompt('Please enter the reason for rejection (this will be sent to the user):');
        if (reason === null) return;
        const btn = btnEl || null;
        const originalHtml = btn ? btn.innerHTML : '❌ Reject';
        if (btn) {
            btn.innerHTML = 'Rejecting...';
            btn.disabled = true;
        }
        try {
            const res = await fetch(`/api/admin/manual-payments/${encodeURIComponent(orderId)}/reject`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason: reason.trim() }),
                credentials: 'include'
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                showToast('Payment rejected and user notified!', 'success');
                await fetchFinanceData();
            } else {
                throw new Error(data.error || 'Failed to reject payment');
            }
        } catch (e) {
            showToast(e.message || 'Failed to reject payment', 'error');
            if (btn) {
                btn.innerHTML = originalHtml;
                btn.disabled = false;
            }
        }
    }

    window.fetchPendingManualPayments = fetchPendingManualPayments;
    window.approveManualPayment = approveManualPayment;
    window.rejectManualPayment = rejectManualPayment;

    window.fetchFinanceData = fetchFinanceData;
    window.handleFinanceFilterChange = handleFinanceFilterChange;
    window.addExpense = addExpense;
    window.deleteExpense = deleteExpense;
    window.AdminFinanceSection = {
        render: renderFinanceSection,
        mount: mountAdminFinanceSection
    };
    window.mountAdminFinanceSection = mountAdminFinanceSection;
})();
