class WarehouseApp {
    constructor() {
        this.apiBase = '/api';
        this.items = [];
        this.categories = [];
        this.currentItemId = null;
        this.currentSection = 'dashboard';
        this.historyStack = ['dashboard'];
        this.selectedItems = new Set();
        this.historyIndex = 0;
        this.searchQuery = '';
        this.categoryChart = null;
        this.statusChart = null;
        this.currentUser = null;
        this.init();
    }

    async init() {
        this.loadTheme();
        const authenticated = await this.checkAuth();
        if (!authenticated) return;
        this.bindEvents();
        await this.loadData();
        this.render();
        this.updateHistoryButtons();
        this.initCharts();
    }

    async checkAuth() {
        try {
            const res = await fetch('/api/auth/me', { credentials: 'include' });
            const data = await res.json();
            if (data.authenticated) {
                this.currentUser = data.user;
                this.renderUserInfo();
                return true;
            }
        } catch (err) {
            console.error('Auth check failed:', err);
        }
        window.location.href = 'login.html';
        return false;
    }

    renderUserInfo() {
        if (!this.currentUser) return;
        const nameEl = document.getElementById('userName');
        const roleEl = document.getElementById('userRole');
        if (nameEl) nameEl.textContent = this.currentUser.full_name || this.currentUser.username;
        if (roleEl) roleEl.textContent = this.currentUser.role || 'User';
    }

    async logout() {
        try {
            await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
        } catch (err) {
            console.error('Logout error:', err);
        }
        window.location.href = 'login.html';
    }

    bindEvents() {
        document.querySelectorAll('.nav-links li').forEach(li => {
            li.addEventListener('click', () => this.navigateTo(li.dataset.section));
        });

        document.getElementById('backBtn').addEventListener('click', () => this.goBack());
        document.getElementById('forwardBtn').addEventListener('click', () => this.goForward());

        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) logoutBtn.addEventListener('click', () => this.logout());

        const searchInput = document.getElementById('searchInput');
        searchInput.addEventListener('input', debounce((e) => this.handleSearchInput(e), 150));
        searchInput.addEventListener('keydown', (e) => this.handleSearchKeydown(e));
        searchInput.addEventListener('focus', () => this.showSuggestionsIfAny());

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.search-box')) {
                this.hideSuggestions();
            }
        });

        document.getElementById('categoryFilter').addEventListener('change', this.filterItems.bind(this));
        document.getElementById('lowStockFilter').addEventListener('change', this.filterItems.bind(this));

        document.getElementById('addItemBtn').addEventListener('click', () => this.openModal());
        document.getElementById('themeToggle').addEventListener('click', this.toggleTheme.bind(this));

        document.getElementById('detailEditBtn').addEventListener('click', () => {
            if (this.currentItemId) this.editItem(this.currentItemId);
        });
        document.getElementById('detailDeleteBtn').addEventListener('click', () => {
            if (this.currentItemId) this.deleteItem(this.currentItemId);
        });

        setInterval(() => this.loadStats(), 30000);
    }

    toggleTheme() {
        const html = document.documentElement;
        const currentTheme = html.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        html.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);

        const toggle = document.getElementById('themeToggle');
        toggle.innerHTML = newTheme === 'dark'
            ? '<i class="fas fa-sun"></i>'
            : '<i class="fas fa-moon"></i>';

        this.updateChartsTheme();
        this.refreshCurrentSection();
    }

    loadTheme() {
        const savedTheme = localStorage.getItem('theme') || 'light';
        document.documentElement.setAttribute('data-theme', savedTheme);

        const toggle = document.getElementById('themeToggle');
        toggle.innerHTML = savedTheme === 'dark'
            ? '<i class="fas fa-sun"></i>'
            : '<i class="fas fa-moon"></i>';
    }

    refreshCurrentSection() {
        const section = this.currentSection || 'dashboard';
        if (section === 'dashboard') {
            this.renderCharts();
            this.renderReorderSuggestions();
        } else if (section === 'inventory') {
            this.renderInventory();
        } else if (section === 'categories') {
            this.renderCategories();
        } else if (section === 'flowchart') {
            this.renderFlowchart();
        } else if (section === 'reports') {
            this.generateReport();
        } else if (section === 'itemDetails' && this.currentItemId) {
            this.showItemDetails(this.currentItemId);
        }
    }

    initCharts() {
        this.renderCharts();
    }

    renderCharts() {
        this.renderCategoryChart();
        this.renderStatusChart();
    }

    renderCategoryChart() {
        const ctx = document.getElementById('categoryChart');
        if (!ctx) return;

        const catData = {};
        this.categories.forEach(cat => {
            catData[cat.name] = { quantity: 0, icon: cat.icon };
        });
        this.items.forEach(item => {
            const catName = item.category_name || 'Uncategorized';
            if (!catData[catName]) catData[catName] = { quantity: 0 };
            catData[catName].quantity += item.quantity;
        });

        const labels = Object.keys(catData);
        const data = labels.map(l => catData[l].quantity);
        const colors = labels.map((_, i) => {
            const palette = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16'];
            return palette[i % palette.length];
        });

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

        if (this.categoryChart) {
            this.categoryChart.destroy();
        }

        this.categoryChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Quantity',
                    data,
                    backgroundColor: colors,
                    borderRadius: 8,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: isDark ? '#1e293b' : '#ffffff',
                        titleColor: isDark ? '#f1f5f9' : '#1e293b',
                        bodyColor: isDark ? '#94a3b8' : '#64748b',
                        borderColor: isDark ? '#334155' : '#e2e8f0',
                        borderWidth: 1,
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        grid: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
                        ticks: { color: isDark ? '#94a3b8' : '#64748b' }
                    },
                    x: {
                        grid: { display: false },
                        ticks: { color: isDark ? '#94a3b8' : '#64748b' }
                    }
                }
            }
        });
    }

    renderStatusChart() {
        const ctx = document.getElementById('statusChart');
        if (!ctx) return;

        let okCount = 0;
        let lowCount = 0;
        this.items.forEach(item => {
            if (item.quantity <= item.min_stock) lowCount++;
            else okCount++;
        });

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

        if (this.statusChart) {
            this.statusChart.destroy();
        }

        this.statusChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Stock OK', 'Low Stock'],
                datasets: [{
                    data: [okCount, lowCount],
                    backgroundColor: ['#10b981', '#f59e0b'],
                    borderWidth: 0,
                    hoverOffset: 8
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '65%',
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: isDark ? '#94a3b8' : '#64748b',
                            padding: 20,
                            usePointStyle: true,
                        }
                    },
                    tooltip: {
                        backgroundColor: isDark ? '#1e293b' : '#ffffff',
                        titleColor: isDark ? '#f1f5f9' : '#1e293b',
                        bodyColor: isDark ? '#94a3b8' : '#64748b',
                        borderColor: isDark ? '#334155' : '#e2e8f0',
                        borderWidth: 1,
                    }
                }
            }
        });
    }

    updateChartsTheme() {
        setTimeout(() => this.renderCharts(), 100);
    }

    levenshteinDistance(a, b) {
        const matrix = [];
        for (let i = 0; i <= b.length; i++) matrix[i] = [i];
        for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                matrix[i][j] = b.charAt(i - 1) === a.charAt(j - 1)
                    ? matrix[i - 1][j - 1]
                    : Math.min(matrix[i - 1][j - 1] + 1, Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1));
            }
        }
        return matrix[b.length][a.length];
    }

    fuzzyScore(query, text) {
        if (!query || !text) return 0;
        query = query.toLowerCase();
        text = text.toLowerCase();
        if (text === query) return 100;
        if (text.startsWith(query)) return 90;
        if (text.includes(query)) return 80;
        const words = text.split(/[\s\-_]+/);
        for (const word of words) {
            if (word.startsWith(query)) return 70;
        }
        const maxLen = Math.max(query.length, text.length);
        if (maxLen === 0) return 0;
        const distance = this.levenshteinDistance(query, text);
        const similarity = ((maxLen - distance) / maxLen) * 100;
        return similarity > 40 ? similarity * 0.5 : 0;
    }

    findMatchPositions(query, text) {
        if (!query || !text) return [];
        query = query.toLowerCase();
        text = text.toLowerCase();
        const positions = [];
        let idx = text.indexOf(query);
        while (idx !== -1) {
            for (let i = 0; i < query.length; i++) positions.push(idx + i);
            idx = text.indexOf(query, idx + 1);
        }
        return positions;
    }

    highlightMatch(text, query) {
        if (!query || !text) return escapeHtml(text);
        const positions = this.findMatchPositions(query, text);
        if (positions.length === 0) return escapeHtml(text);
        let result = '';
        let i = 0;
        while (i < text.length) {
            if (positions.includes(i)) {
                let match = '';
                while (i < text.length && positions.includes(i)) {
                    match += text[i];
                    i++;
                }
                result += '<span class="search-highlight">' + escapeHtml(match) + '</span>';
            } else {
                result += escapeHtml(text[i]);
                i++;
            }
        }
        return result;
    }

    searchItems(items, query) {
        if (!query || query.trim() === '') return items.map(item => ({ ...item, _score: 0 }));
        const scored = items.map(item => {
            const nameScore = this.fuzzyScore(query, item.name) * 2;
            const locationScore = this.fuzzyScore(query, item.location || '') * 1.5;
            const categoryScore = this.fuzzyScore(query, item.category_name || '') * 1.2;
            const unitScore = this.fuzzyScore(query, item.unit || '') * 0.5;
            const totalScore = Math.max(nameScore, locationScore, categoryScore, unitScore);
            return { ...item, _score: totalScore };
        });
        return scored
            .filter(item => item._score > 0)
            .sort((a, b) => b._score - a._score || a.name.localeCompare(b.name));
    }

    handleSearchInput(e) {
        const query = e.target.value.trim();
        this.searchQuery = query;
        if (query.length === 0) {
            this.hideSuggestions();
            this.filterItems();
            return;
        }
        this.showSuggestions(query);
        this.filterItems();
    }

    showSuggestions(query) {
        const suggestionsBox = document.getElementById('searchSuggestions');
        const scored = this.searchItems(this.items, query).slice(0, 6);
        if (scored.length === 0) {
            this.hideSuggestions();
            return;
        }
        let html = '';
        scored.forEach((item, index) => {
            const highlightedName = this.highlightMatch(item.name, query);
            html += '<div class="suggestion-item" data-index="' + index + '" data-id="' + item.id + '" onclick="app.selectSuggestion(' + item.id + ')">';
            html += '<i class="fas fa-' + (item.category_icon || 'box') + '"></i>';
            html += '<span>' + highlightedName + '</span>';
            html += '<small style="margin-left:auto;color:var(--text-muted)">' + item.quantity + ' ' + escapeHtml(item.unit) + '</small>';
            html += '</div>';
        });
        suggestionsBox.innerHTML = html;
        suggestionsBox.classList.add('active');
        this.selectedSuggestionIndex = -1;
    }

    showSuggestionsIfAny() {
        if (this.searchQuery && this.searchQuery.trim().length > 0) {
            this.showSuggestions(this.searchQuery);
        }
    }

    hideSuggestions() {
        document.getElementById('searchSuggestions').classList.remove('active');
        this.selectedSuggestionIndex = -1;
    }

    selectSuggestion(itemId) {
        document.getElementById('searchInput').value = '';
        this.searchQuery = '';
        this.hideSuggestions();
        this.navigateTo('itemDetails', itemId);
    }

    handleSearchKeydown(e) {
        const suggestionsBox = document.getElementById('searchSuggestions');
        const items = suggestionsBox.querySelectorAll('.suggestion-item');
        if (e.key === 'Escape') {
            this.hideSuggestions();
            return;
        }
        if (e.key === 'Enter') {
            if (this.selectedSuggestionIndex >= 0 && items[this.selectedSuggestionIndex]) {
                const itemId = items[this.selectedSuggestionIndex].dataset.id;
                this.selectSuggestion(itemId);
            } else {
                this.hideSuggestions();
                this.filterItems();
            }
            return;
        }
        if (!suggestionsBox.classList.contains('active') || items.length === 0) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            this.selectedSuggestionIndex = Math.min(this.selectedSuggestionIndex + 1, items.length - 1);
            this.updateSuggestionSelection(items);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.selectedSuggestionIndex = Math.max(this.selectedSuggestionIndex - 1, -1);
            this.updateSuggestionSelection(items);
        }
    }

    updateSuggestionSelection(items) {
        items.forEach((item, idx) => {
            item.classList.toggle('selected', idx === this.selectedSuggestionIndex);
        });
        if (this.selectedSuggestionIndex >= 0) {
            items[this.selectedSuggestionIndex].scrollIntoView({ block: 'nearest' });
        }
    }

    setSearchLoading(loading) {
        const icon = document.getElementById('searchIcon');
        if (loading) {
            icon.classList.remove('fa-search');
            icon.classList.add('fa-spinner', 'loading');
        } else {
            icon.classList.remove('fa-spinner', 'loading');
            icon.classList.add('fa-search');
        }
    }

    navigateTo(section, itemId = null) {
        if (this.historyIndex < this.historyStack.length - 1) {
            this.historyStack = this.historyStack.slice(0, this.historyIndex + 1);
        }
        const state = itemId ? `${section}:${itemId}` : section;
        this.historyStack.push(state);
        this.historyIndex++;
        this.applyNavigation(state);
        this.updateHistoryButtons();
    }

    goBack() {
        if (this.historyIndex > 0) {
            this.historyIndex--;
            this.applyNavigation(this.historyStack[this.historyIndex]);
            this.updateHistoryButtons();
        }
    }

    goForward() {
        if (this.historyIndex < this.historyStack.length - 1) {
            this.historyIndex++;
            this.applyNavigation(this.historyStack[this.historyIndex]);
            this.updateHistoryButtons();
        }
    }

    updateHistoryButtons() {
        const backBtn = document.getElementById('backBtn');
        const forwardBtn = document.getElementById('forwardBtn');
        backBtn.disabled = this.historyIndex <= 0;
        forwardBtn.disabled = this.historyIndex >= this.historyStack.length - 1;
    }

    applyNavigation(state) {
        if (state.startsWith('itemDetails:')) {
            const itemId = parseInt(state.split(':')[1]);
            this.showItemDetails(itemId);
        } else {
            this.switchSection(state);
        }
    }

    async loadData() {
        try {
            const [statsRes, categoriesRes, itemsRes] = await Promise.all([
                fetch(`${this.apiBase}/stats`),
                fetch(`${this.apiBase}/categories`),
                fetch(`${this.apiBase}/items`)
            ]);
            const stats = await statsRes.json();
            const categories = await categoriesRes.json();
            const items = await itemsRes.json();
            this.stats = stats;
            this.categories = categories;
            this.items = items;
            this.updateStats(stats);
            this.populateCategoryFilter();
            this.populateItemCategorySelect();
        } catch (error) {
            this.showToast('Failed to load data. Make sure PostgreSQL is running and database is set up.', 'error');
        }
    }

    updateStats(stats) {
        document.getElementById('totalItems').textContent = stats.totalItems;
        document.getElementById('totalCategories').textContent = stats.totalCategories;
        document.getElementById('lowStockItems').textContent = stats.lowStockItems;
        document.getElementById('totalQuantity').textContent = stats.totalQuantity.toLocaleString();
        this.renderActivityLog();
    }

    populateCategoryFilter() {
        const select = document.getElementById('categoryFilter');
        select.innerHTML = '<option value="">All Categories</option>' +
            this.categories.map(cat => `<option value="${cat.id}">${escapeHtml(cat.name)}</option>`).join('');
    }

    populateItemCategorySelect() {
        const select = document.getElementById('itemCategory');
        select.innerHTML = '<option value="">Select Category</option>' +
            this.categories.map(cat => `<option value="${cat.id}">${escapeHtml(cat.name)}</option>`).join('');
    }

    async loadStats() {
        try {
            const res = await fetch(`${this.apiBase}/stats`);
            const stats = await res.json();
            this.stats = stats;
            this.updateStats(stats);
        } catch (error) {
            console.error('Failed to refresh stats:', error);
        }
    }

    getActivityLog() {
        const log = localStorage.getItem('wms_activity_log');
        return log ? JSON.parse(log) : [];
    }

    addActivity(action, itemName, details = '') {
        const log = this.getActivityLog();
        log.unshift({
            action,
            itemName,
            details,
            time: new Date().toISOString()
        });
        if (log.length > 50) log.pop();
        localStorage.setItem('wms_activity_log', JSON.stringify(log));
        this.renderActivityLog();
    }

    clearActivityLog() {
        if (!confirm('Clear all activity history?')) return;
        localStorage.removeItem('wms_activity_log');
        this.renderActivityLog();
        this.showToast('Activity log cleared', 'success');
    }

    renderActivityLog() {
        const container = document.getElementById('activityList');
        const log = this.getActivityLog();

        if (log.length === 0) {
            container.innerHTML = `
                <li style="justify-content:center;padding:24px 0;cursor:default;">
                    <div style="text-align:center;color:var(--text-muted);">
                        <i class="fas fa-clipboard-list" style="font-size:24px;margin-bottom:8px;display:block;"></i>
                        <p style="font-size:13px;">No activity recorded yet</p>
                    </div>
                </li>
            `;
            return;
        }

        container.innerHTML = log.slice(0, 10).map(entry => {
            const icons = { add: 'plus', update: 'edit', delete: 'trash', view: 'eye' };
            const colors = { add: 'add', update: 'update', delete: 'delete', view: 'view' };
            const timeAgo = this.timeAgo(new Date(entry.time));
            return `
                <li>
                    <div class="activity-icon ${colors[entry.action] || 'update'}">
                        <i class="fas fa-${icons[entry.action] || 'edit'}"></i>
                    </div>
                    <div class="activity-details">
                        <h4>${escapeHtml(entry.itemName)}</h4>
                        <p>${escapeHtml(entry.action.toUpperCase())} • ${escapeHtml(entry.details)} • ${timeAgo}</p>
                    </div>
                </li>
            `;
        }).join('');
    }

    timeAgo(date) {
        const seconds = Math.floor((new Date() - date) / 1000);
        if (seconds < 60) return 'just now';
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes}m ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        return `${days}d ago`;
    }

    switchSection(section) {
        this.currentSection = section;
        document.querySelectorAll('.nav-links li').forEach(li => li.classList.remove('active'));
        const navItem = document.querySelector(`[data-section="${section}"]`);
        if (navItem) navItem.classList.add('active');

        const titles = {
            dashboard: 'Dashboard',
            inventory: 'Inventory Management',
            categories: 'Categories',
            itemDetails: 'Item Details',
            flowchart: 'Warehouse Flowchart',
            reports: 'Reports'
        };
        document.querySelector('.page-title').textContent = titles[section] || 'Dashboard';

        document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
        const targetSection = document.getElementById(section);
        if (targetSection) targetSection.classList.add('active');

        if (section === 'dashboard') {
            this.loadStats();
            this.renderCharts();
            this.renderReorderSuggestions();
        } else if (section === 'inventory') {
            this.renderInventory();
        } else if (section === 'categories') {
            this.renderCategories();
        } else if (section === 'flowchart') {
            this.renderFlowchart();
        } else if (section === 'reports') {
            this.generateReport();
        }
    }

    async showItemDetails(itemId) {
        try {
            const res = await fetch(`${this.apiBase}/items/${itemId}`);
            if (!res.ok) {
                const error = await res.json().catch(() => ({ error: 'Failed to load item details' }));
                this.showToast(error.error || 'Item not found', 'error');
                return;
            }
            const item = await res.json();
            this.currentItemId = itemId;
            this.currentSection = 'itemDetails';

            document.getElementById('detailName').textContent = item.name;
            document.getElementById('detailQuantity').textContent = item.quantity;
            document.getElementById('detailUnit').textContent = item.unit;
            document.getElementById('detailMinStock').textContent = item.min_stock;
            document.getElementById('detailCategory').innerHTML = `<i class="fas fa-tag"></i> ${escapeHtml(item.category_name || 'Uncategorized')}`;
            document.getElementById('detailLocation').innerHTML = `<i class="fas fa-map-marker-alt"></i> ${escapeHtml(item.location || 'N/A')}`;
            document.getElementById('detailCreated').textContent = new Date(item.created_at).toLocaleString();
            document.getElementById('detailUpdated').textContent = new Date(item.updated_at).toLocaleString();

            const iconEl = document.getElementById('detailIcon');
            iconEl.innerHTML = `<i class="fas fa-${item.category_icon || 'box'}"></i>`;

            const statusEl = document.getElementById('detailStatus');
            if (item.quantity <= item.min_stock) {
                statusEl.innerHTML = `<span class="badge badge-warning"><i class="fas fa-exclamation-triangle"></i> Low Stock</span>`;
            } else {
                statusEl.innerHTML = `<span class="badge badge-success"><i class="fas fa-check"></i> Stock OK</span>`;
            }

            document.querySelectorAll('.nav-links li').forEach(li => li.classList.remove('active'));
            document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
            document.getElementById('itemDetails').classList.add('active');
            document.querySelector('.page-title').textContent = 'Item Details';

            this.addActivity('view', item.name, `Qty: ${item.quantity}`);

            this.generateQR(item);
            this.renderStockHistory(itemId);
        } catch (error) {
            this.showToast('Failed to load item details', 'error');
        }
    }

    async filterItems() {
        const search = document.getElementById('searchInput').value.trim().toLowerCase();
        const category = document.getElementById('categoryFilter').value;
        const lowStock = document.getElementById('lowStockFilter').checked;
        this.setSearchLoading(true);

        const params = new URLSearchParams();
        if (search && search.length > 2) params.append('search', search);
        if (category) params.append('category', category);
        if (lowStock) params.append('lowstock', 'true');

        try {
            const url = `${this.apiBase}/items?${params}`;
            const res = await fetch(url);
            let items = await res.json();

            if (search.length > 0) {
                const scored = this.searchItems(items, search);
                items = scored;
            }

            this.filteredItems = items;
            this.renderInventoryTable(items, search);
        } catch (err) {
            console.error('Filter error:', err);
            this.renderInventoryTable([], search);
        } finally {
            this.setSearchLoading(false);
        }
    }

    renderInventory() {
        this.renderInventoryTable(this.filteredItems || this.items, this.searchQuery);
    }

    renderInventoryTable(items, highlightQuery = '') {
        const tbody = document.getElementById('inventoryTable');
        const emptyState = document.getElementById('emptyState');

        if (!items || items.length === 0) {
            tbody.innerHTML = '';
            emptyState.style.display = 'block';
            return;
        }

        emptyState.style.display = 'none';
        tbody.innerHTML = items.map(item => {
            const highlightedName = highlightQuery ? this.highlightMatch(item.name, highlightQuery) : escapeHtml(item.name);
            const highlightedLocation = highlightQuery && item.location ? this.highlightMatch(item.location, highlightQuery) : escapeHtml(item.location || 'N/A');
            return `
                <tr class="${this.selectedItems.has(item.id) ? 'row-selected' : ''}">
                    <td class="select-col">
                        <input type="checkbox" ${this.selectedItems.has(item.id) ? 'checked' : ''} onchange="app.toggleSelectItem(${item.id})">
                    </td>
                    <td>
                        <div class="item-info">
                            <strong onclick="app.navigateTo('itemDetails', ${item.id})">${highlightedName}</strong>
                            <small>${highlightedLocation}</small>
                        </div>
                    </td>
                    <td>
                        <div class="category-badge">
                            <i class="fas fa-${item.category_icon || 'box'}"></i>
                            ${escapeHtml(item.category_name || 'Uncategorized')}
                        </div>
                    </td>
                    <td>
                        <div class="quantity-display">
                            <span class="quantity">${item.quantity}</span>
                        </div>
                    </td>
                    <td>${escapeHtml(item.unit)}</td>
                    <td>${escapeHtml(item.location || '-')}</td>
                    <td>
                        ${item.quantity <= item.min_stock ?
                    `<span class="badge badge-warning"><i class="fas fa-exclamation-triangle"></i> Low Stock</span>` :
                    `<span class="badge badge-success"><i class="fas fa-check"></i> OK</span>`
                }
                    </td>
                    <td>
                        <div class="action-buttons">
                            <button class="btn btn-sm" onclick="app.editItem(${item.id})" title="Edit">
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="btn btn-sm btn-danger" onclick="app.deleteItem(${item.id})" title="Delete">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    openModal(itemId = null) {
        document.getElementById('itemModal').classList.add('active');
        document.getElementById('itemForm').reset();
        document.getElementById('modalTitle').textContent = itemId ? 'Edit Item' : 'Add New Item';
        document.getElementById('itemId').value = itemId || '';

        if (itemId) {
            this.loadItemIntoForm(itemId);
        }
    }

    async loadItemIntoForm(itemId) {
        try {
            const res = await fetch(`${this.apiBase}/items/${itemId}`);
            const item = await res.json();
            document.getElementById('itemName').value = item.name;
            document.getElementById('itemCategory').value = item.category_id || '';
            document.getElementById('itemQuantity').value = item.quantity;
            document.getElementById('itemUnit').value = item.unit;
            document.getElementById('itemMinStock').value = item.min_stock;
            document.getElementById('itemLocation').value = item.location || '';
        } catch (error) {
            this.showToast('Failed to load item data', 'error');
        }
    }

    async saveItem(event) {
        event.preventDefault();
        const itemData = {
            name: document.getElementById('itemName').value,
            category_id: document.getElementById('itemCategory').value || null,
            quantity: parseInt(document.getElementById('itemQuantity').value),
            unit: document.getElementById('itemUnit').value,
            min_stock: parseInt(document.getElementById('itemMinStock').value),
            location: document.getElementById('itemLocation').value
        };

        const itemId = document.getElementById('itemId').value;
        const url = itemId ? `${this.apiBase}/items/${itemId}` : `${this.apiBase}/items`;
        const method = itemId ? 'PUT' : 'POST';

        try {
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(itemData)
            });

            if (res.ok) {
                const result = await res.json();
                this.showToast(itemId ? 'Item updated successfully!' : 'Item added successfully!', 'success');
                this.closeModal();
                await this.loadData();

                this.addActivity(itemId ? 'update' : 'add', itemData.name, `Qty: ${itemData.quantity}`);
                this.addStockHistory(result.id, itemId ? 'adjust' : 'in', itemData.quantity, itemId ? 'Item updated' : 'Initial stock');

                if (this.currentSection === 'inventory') {
                    this.renderInventory();
                } else if (this.currentSection === 'itemDetails' && itemId) {
                    this.showItemDetails(itemId);
                } else if (this.currentSection === 'dashboard') {
                    this.renderCharts();
                }
            } else {
                const error = await res.json();
                this.showToast(error.error || 'Failed to save item', 'error');
            }
        } catch (error) {
            this.showToast('Failed to save item. Check server connection.', 'error');
        }
    }

    editItem(itemId) {
        this.openModal(itemId);
    }

    async deleteItem(itemId) {
        if (!confirm('Are you sure you want to delete this item?')) return;

        try {
            const res = await fetch(`${this.apiBase}/items/${itemId}`, { method: 'DELETE' });
            if (res.ok) {
                const item = this.items.find(i => i.id === itemId);
                this.showToast('Item deleted successfully!', 'success');
                this.addActivity('delete', item ? item.name : 'Unknown', `ID: ${itemId}`);
                await this.loadData();

                if (this.currentSection === 'inventory') {
                    this.renderInventory();
                } else if (this.currentSection === 'itemDetails') {
                    this.goBack();
                } else if (this.currentSection === 'dashboard') {
                    this.renderCharts();
                }
            } else {
                const error = await res.json();
                this.showToast(error.error || 'Failed to delete item', 'error');
            }
        } catch (error) {
            this.showToast('Failed to delete item', 'error');
        }
    }

    closeModal() {
        document.getElementById('itemModal').classList.remove('active');
        document.getElementById('itemForm').reset();
        if (this.currentSection !== 'itemDetails') {
            this.currentItemId = null;
        }
    }

    showLowStock() {
        document.getElementById('lowStockFilter').checked = true;
        this.filterItems();
        this.navigateTo('inventory');
    }

    renderReorderSuggestions() {
        const container = document.getElementById('reorderList');
        const reorderItems = this.items.filter(item => item.quantity <= item.min_stock);

        if (reorderItems.length === 0) {
            container.innerHTML = `
                <div class="reorder-empty">
                    <i class="fas fa-check-circle"></i>
                    <p>All items are well stocked! No reorders needed.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = reorderItems.map(item => {
            const needed = item.min_stock * 2 - item.quantity;
            return `
                <div class="reorder-item">
                    <div class="reorder-icon">
                        <i class="fas fa-exclamation"></i>
                    </div>
                    <div class="reorder-info">
                        <h4>${escapeHtml(item.name)}</h4>
                        <p>Current: ${item.quantity} ${escapeHtml(item.unit)} • Min: ${item.min_stock} ${escapeHtml(item.unit)} • Suggested: ${Math.max(needed, 10)} ${escapeHtml(item.unit)}</p>
                    </div>
                    <div class="reorder-actions">
                        <button class="btn btn-primary btn-sm" onclick="app.navigateTo('itemDetails', ${item.id})">
                            <i class="fas fa-eye"></i> View
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    exportCSV() {
        if (!this.items || this.items.length === 0) {
            this.showToast('No items to export', 'warning');
            return;
        }
        const headers = ['ID', 'Name', 'Category', 'Quantity', 'Unit', 'Min Stock', 'Location', 'Status'];
        const rows = this.items.map(item => [
            item.id,
            item.name,
            item.category_name || 'Uncategorized',
            item.quantity,
            item.unit,
            item.min_stock,
            item.location || '-',
            item.quantity <= item.min_stock ? 'Low Stock' : 'OK'
        ]);

        const csv = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `warehouse_inventory_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
        this.showToast('CSV exported successfully', 'success');
    }

    renderCategories() {
        const container = document.getElementById('categoriesGrid');
        container.innerHTML = this.categories.map(cat => `
            <div class="category-card" onclick="app.filterByCategory(${cat.id})">
                <div class="category-icon">
                    <i class="fas fa-${cat.icon || 'box'}"></i>
                </div>
                <div class="category-info">
                    <h3>${escapeHtml(cat.name)}</h3>
                    <p>${escapeHtml(cat.description || 'No description')}</p>
                </div>
            </div>
        `).join('');
    }

    filterByCategory(categoryId) {
        document.getElementById('categoryFilter').value = categoryId;
        this.filterItems();
        this.navigateTo('inventory');
    }

    async renderFlowchart() {
        const element = document.getElementById('warehouseFlowchart');
        if (!element) return;

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        mermaid.initialize({
            startOnLoad: false,
            theme: isDark ? 'dark' : 'default',
            securityLevel: 'loose'
        });

        const graphDefinition = `flowchart TD
A[Incoming Goods]--> B{Quality Check}
B-->|Pass| C[Sort by Category]
B-->|Fail| D[Return to Supplier]
C--> E[Food Items]
C--> F[Mechanical Parts]
C--> G[Electronics]
C--> H[Clothing]
C--> I[Tools]
C--> J[Chemicals]
C--> K[Packaging]
E--> L[Store in Aisle A]
F--> M[Store in Zone B]
G--> N[Store in Zone C]
H--> O[Store in Zone D]
I--> P[Store in Zone E]
J--> Q[Store in Zone G]
K--> R[Store in Zone H]
L--> S{Stock Check}
M--> S
N--> S
O--> S
P--> S
Q--> S
R--> S
S-->|Low Stock| T[Generate Reorder Alert]
S-->|OK| U[Monitor Inventory]
T--> V[Place Purchase Order]
U--> W[Fulfill Orders]
V--> A`;

        try {
            const { svg } = await mermaid.render('flowchart-svg', graphDefinition);
            element.innerHTML = svg;
        } catch (err) {
            console.error('Flowchart render error:', err);
            element.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-muted)"><i class="fas fa-exclamation-circle" style="font-size:32px;margin-bottom:12px;display:block"></i>Unable to render flowchart. Please refresh the page.</div>';
        }
    }

    getStockHistory(itemId) {
        const key = `wms_stock_history_${itemId}`;
        const history = localStorage.getItem(key);
        return history ? JSON.parse(history) : [];
    }

    addStockHistory(itemId, action, quantity, note = '') {
        const key = `wms_stock_history_${itemId}`;
        const history = this.getStockHistory(itemId);
        history.unshift({
            action,
            quantity,
            note,
            time: new Date().toISOString()
        });
        if (history.length > 20) history.pop();
        localStorage.setItem(key, JSON.stringify(history));
    }

    renderStockHistory(itemId) {
        const container = document.getElementById('stockHistoryList');
        const history = this.getStockHistory(itemId);

        if (history.length === 0) {
            container.innerHTML = `
                <li style="justify-content:center;color:var(--text-muted);padding:20px;">
                    <i class="fas fa-info-circle" style="margin-right:8px;"></i>
                    No stock movements recorded yet.
                </li>
            `;
            return;
        }

        container.innerHTML = history.map(entry => {
            const icons = { in: 'arrow-down', out: 'arrow-up', adjust: 'sync' };
            const labels = { in: 'Stock In', out: 'Stock Out', adjust: 'Adjustment' };
            const timeAgo = this.timeAgo(new Date(entry.time));
            return `
                <li>
                    <div class="history-icon ${entry.action}">
                        <i class="fas fa-${icons[entry.action] || 'sync'}"></i>
                    </div>
                    <div class="history-details">
                        <h4>${labels[entry.action] || 'Adjustment'}: ${entry.quantity > 0 ? '+' : ''}${entry.quantity}</h4>
                        <p>${escapeHtml(entry.note || 'No note')} • ${timeAgo}</p>
                    </div>
                </li>
            `;
        }).join('');
    }

    generateQR(item) {
        const container = document.getElementById('qrcode');
        container.innerHTML = '';
        const qrData = JSON.stringify({
            id: item.id,
            name: item.name,
            category: item.category_name,
            location: item.location,
            quantity: item.quantity
        });
        new QRCode(container, {
            text: qrData,
            width: 128,
            height: 128,
            colorDark: '#1e293b',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M
        });
    }

    downloadQR() {
        const canvas = document.querySelector('#qrcode canvas');
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `qr_item_${this.currentItemId || 'unknown'}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    }

    generateReport() {
        const container = document.getElementById('reportGrid');
        if (!container) return;

        const totalItems = this.items.length;
        const totalQuantity = this.items.reduce((sum, item) => sum + item.quantity, 0);
        const lowStockItems = this.items.filter(item => item.quantity <= item.min_stock);
        const categoryCounts = {};
        this.items.forEach(item => {
            const cat = item.category_name || 'Uncategorized';
            categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
        });
        const sortedCategories = Object.entries(categoryCounts).sort((a, b) => b[1] - a[1]);

        const now = new Date().toLocaleString();

        container.innerHTML = `
            <div class="report-section">
                <h3><i class="fas fa-info-circle"></i> Report Summary</h3>
                <p class="report-date">Generated: ${now}</p>
                <div class="report-stats">
                    <div class="report-stat">
                        <span class="report-stat-value">${totalItems}</span>
                        <span class="report-stat-label">Total Items</span>
                    </div>
                    <div class="report-stat">
                        <span class="report-stat-value">${totalQuantity.toLocaleString()}</span>
                        <span class="report-stat-label">Total Quantity</span>
                    </div>
                    <div class="report-stat">
                        <span class="report-stat-value">${lowStockItems.length}</span>
                        <span class="report-stat-label">Low Stock Alerts</span>
                    </div>
                    <div class="report-stat">
                        <span class="report-stat-value">${this.categories.length}</span>
                        <span class="report-stat-label">Categories</span>
                    </div>
                </div>
            </div>

            <div class="report-section">
                <h3><i class="fas fa-exclamation-triangle"></i> Low Stock Items</h3>
                ${lowStockItems.length === 0 ?
                '<p class="report-empty">No low stock items. All inventory is well stocked!</p>' :
                `<table class="report-table">
                        <thead>
                            <tr><th>Item</th><th>Category</th><th>Current</th><th>Min Required</th><th>Location</th></tr>
                        </thead>
                        <tbody>
                            ${lowStockItems.map(item => `
                                <tr>
                                    <td>${escapeHtml(item.name)}</td>
                                    <td>${escapeHtml(item.category_name || '-')}</td>
                                    <td>${item.quantity} ${escapeHtml(item.unit)}</td>
                                    <td>${item.min_stock} ${escapeHtml(item.unit)}</td>
                                    <td>${escapeHtml(item.location || '-')}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>`
            }
            </div>

            <div class="report-section">
                <h3><i class="fas fa-tags"></i> Items by Category</h3>
                <table class="report-table">
                    <thead>
                        <tr><th>Category</th><th>Item Count</th><th>Percentage</th></tr>
                    </thead>
                    <tbody>
                        ${sortedCategories.map(([cat, count]) => `
                            <tr>
                                <td>${escapeHtml(cat)}</td>
                                <td>${count}</td>
                                <td>
                                    <div class="report-bar">
                                        <div class="report-bar-fill" style="width:${(count / totalItems * 100).toFixed(1)}%"></div>
                                        <span>${(count / totalItems * 100).toFixed(1)}%</span>
                                    </div>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>

            <div class="report-section">
                <h3><i class="fas fa-warehouse"></i> Location Overview</h3>
                ${this.renderLocationReport()}
            </div>
        `;
    }

    renderLocationReport() {
        const locationGroups = {};
        this.items.forEach(item => {
            const loc = item.location || 'Unspecified';
            if (!locationGroups[loc]) locationGroups[loc] = [];
            locationGroups[loc].push(item);
        });
        const sortedLocs = Object.entries(locationGroups).sort((a, b) => b[1].length - a[1].length);

        return sortedLocs.map(([loc, items]) => `
            <div class="report-location">
                <div class="report-location-header">
                    <strong>${escapeHtml(loc)}</strong>
                    <span>${items.length} items</span>
                </div>
                <div class="report-location-items">
                    ${items.map(item => `
                        <span class="report-location-chip">${escapeHtml(item.name)} (${item.quantity})</span>
                    `).join('')}
                </div>
            </div>
        `).join('');
    }

    printReport() {
        const reportContent = document.getElementById('reportGrid').innerHTML;
        const printWindow = window.open('', '_blank');
        printWindow.document.write(`
            <html>
            <head>
                <title>Warehouse Report</title>
                <style>
                    body { font-family: Arial, sans-serif; padding: 40px; color: #1e293b; }
                    h3 { color: #4f46e5; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-top: 32px; }
                    .report-date { color: #64748b; font-size: 13px; margin-bottom: 16px; }
                    .report-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
                    .report-stat { background: #f8fafc; padding: 16px; border-radius: 8px; text-align: center; }
                    .report-stat-value { display: block; font-size: 24px; font-weight: 700; color: #4f46e5; }
                    .report-stat-label { font-size: 12px; color: #64748b; text-transform: uppercase; }
                    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
                    th, td { padding: 10px; text-align: left; border-bottom: 1px solid #e2e8f0; }
                    th { background: #f8fafc; font-weight: 600; font-size: 12px; text-transform: uppercase; }
                    .report-bar { display: flex; align-items: center; gap: 8px; }
                    .report-bar-fill { height: 8px; background: #4f46e5; border-radius: 4px; }
                    .report-location { background: #f8fafc; padding: 16px; border-radius: 8px; margin-bottom: 12px; }
                    .report-location-header { display: flex; justify-content: space-between; margin-bottom: 8px; }
                    .report-location-chip { display: inline-block; background: #e2e8f0; padding: 4px 10px; border-radius: 12px; font-size: 12px; margin: 2px; }
                    .report-empty { color: #10b981; padding: 16px; }
                </style>
            </head>
            <body>
                <h1 style="text-align:center;color:#4f46e5;">Warehouse Management Report</h1>
                ${reportContent}
            </body>
            </html>
        `);
        printWindow.document.close();
        printWindow.print();
    }

    downloadPDF() {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        doc.setFontSize(20);
        doc.setTextColor(79, 70, 229);
        doc.text('Warehouse Management Report', 105, 20, { align: 'center' });

        doc.setFontSize(10);
        doc.setTextColor(100, 116, 139);
        doc.text(`Generated: ${new Date().toLocaleString()}`, 105, 28, { align: 'center' });

        const totalItems = this.items.length;
        const totalQuantity = this.items.reduce((sum, item) => sum + item.quantity, 0);
        const lowStockItems = this.items.filter(item => item.quantity <= item.min_stock);

        doc.setFontSize(14);
        doc.setTextColor(79, 70, 229);
        doc.text('Summary', 14, 42);

        doc.setFontSize(11);
        doc.setTextColor(30, 41, 59);
        doc.text(`Total Items: ${totalItems}`, 14, 50);
        doc.text(`Total Quantity: ${totalQuantity.toLocaleString()}`, 70, 50);
        doc.text(`Low Stock Alerts: ${lowStockItems.length}`, 130, 50);
        doc.text(`Categories: ${this.categories.length}`, 14, 58);

        let yPos = 68;
        if (lowStockItems.length > 0) {
            doc.setFontSize(14);
            doc.setTextColor(79, 70, 229);
            doc.text('Low Stock Items', 14, yPos);
            yPos += 8;

            const lowStockData = lowStockItems.map(item => [
                item.name,
                item.category_name || '-',
                `${item.quantity} ${item.unit}`,
                `${item.min_stock} ${item.unit}`,
                item.location || '-'
            ]);

            doc.autoTable({
                startY: yPos,
                head: [['Item', 'Category', 'Current', 'Min Required', 'Location']],
                body: lowStockData,
                theme: 'striped',
                headStyles: { fillColor: [79, 70, 229], textColor: 255 },
                alternateRowStyles: { fillColor: [248, 250, 252] },
                styles: { fontSize: 10, textColor: [30, 41, 59] },
            });
            yPos = doc.lastAutoTable.finalY + 12;
        }

        const categoryCounts = {};
        this.items.forEach(item => {
            const cat = item.category_name || 'Uncategorized';
            categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
        });
        const sortedCategories = Object.entries(categoryCounts).sort((a, b) => b[1] - a[1]);

        if (sortedCategories.length > 0) {
            if (yPos > 250) { doc.addPage(); yPos = 20; }
            doc.setFontSize(14);
            doc.setTextColor(79, 70, 229);
            doc.text('Items by Category', 14, yPos);
            yPos += 8;

            doc.autoTable({
                startY: yPos,
                head: [['Category', 'Item Count', 'Percentage']],
                body: sortedCategories.map(([cat, count]) => [
                    cat,
                    count,
                    `${(count / totalItems * 100).toFixed(1)}%`
                ]),
                theme: 'striped',
                headStyles: { fillColor: [79, 70, 229], textColor: 255 },
                alternateRowStyles: { fillColor: [248, 250, 252] },
                styles: { fontSize: 10, textColor: [30, 41, 59] },
            });
            yPos = doc.lastAutoTable.finalY + 12;
        }

        if (this.items.length > 0) {
            if (yPos > 220) { doc.addPage(); yPos = 20; }
            doc.setFontSize(14);
            doc.setTextColor(79, 70, 229);
            doc.text('Full Inventory', 14, yPos);
            yPos += 8;

            doc.autoTable({
                startY: yPos,
                head: [['Name', 'Category', 'Qty', 'Unit', 'Location', 'Status']],
                body: this.items.map(item => [
                    item.name,
                    item.category_name || '-',
                    item.quantity,
                    item.unit,
                    item.location || '-',
                    item.quantity <= item.min_stock ? 'Low Stock' : 'OK'
                ]),
                theme: 'striped',
                headStyles: { fillColor: [79, 70, 229], textColor: 255 },
                alternateRowStyles: { fillColor: [248, 250, 252] },
                styles: { fontSize: 9, textColor: [30, 41, 59] },
                columnStyles: {
                    0: { cellWidth: 50 },
                    1: { cellWidth: 30 },
                    2: { cellWidth: 15 },
                    3: { cellWidth: 20 },
                    4: { cellWidth: 35 },
                    5: { cellWidth: 25 }
                }
            });
        }

        doc.save(`warehouse_report_${new Date().toISOString().slice(0, 10)}.pdf`);
        this.showToast('PDF report downloaded', 'success');
    }

    downloadReport() {
        const reportContent = document.getElementById('reportGrid').innerText;
        const blob = new Blob([reportContent], { type: 'text/plain;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `warehouse_report_${new Date().toISOString().slice(0, 10)}.txt`;
        link.click();
        URL.revokeObjectURL(link.href);
        this.showToast('Report downloaded', 'success');
    }

    render() {
        this.switchSection('dashboard');
    }

    showToast(message, type = 'info') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        const icons = { success: 'check-circle', error: 'exclamation-circle', warning: 'exclamation-triangle', info: 'info-circle' };
        toast.innerHTML = `
            <i class="fas fa-${icons[type] || 'info-circle'}"></i>
            <div>${escapeHtml(message)}</div>
        `;
        container.appendChild(toast);
        setTimeout(() => {
            toast.classList.add('hiding');
            setTimeout(() => toast.remove(), 400);
        }, 4000);
    }

    // ==================== ITEM SELECTION ====================
    toggleSelectAll() {
        const checkbox = document.getElementById('selectAllCheckbox');
        const visibleItems = this.filteredItems || this.items;
        if (checkbox.checked) {
            visibleItems.forEach(item => this.selectedItems.add(item.id));
        } else {
            visibleItems.forEach(item => this.selectedItems.delete(item.id));
        }
        this.renderInventoryTable(visibleItems, this.searchQuery);
        this.updateSelectionUI();
    }

    toggleSelectItem(itemId) {
        if (this.selectedItems.has(itemId)) {
            this.selectedItems.delete(itemId);
        } else {
            this.selectedItems.add(itemId);
        }
        this.renderInventoryTable(this.filteredItems || this.items, this.searchQuery);
        this.updateSelectionUI();
    }

    updateSelectionUI() {
        const bulkActions = document.getElementById('bulkActions');
        const countSpan = document.getElementById('selectedCount');
        const selectAllCheckbox = document.getElementById('selectAllCheckbox');

        if (this.selectedItems.size > 0) {
            bulkActions.style.display = 'flex';
            countSpan.textContent = `${this.selectedItems.size} item${this.selectedItems.size !== 1 ? 's' : ''} selected`;
        } else {
            bulkActions.style.display = 'none';
        }

        // Update select-all checkbox state
        const visibleItems = this.filteredItems || this.items;
        const allSelected = visibleItems.length > 0 && visibleItems.every(item => this.selectedItems.has(item.id));
        if (selectAllCheckbox) selectAllCheckbox.checked = allSelected;
    }

    clearSelection() {
        this.selectedItems.clear();
        const selectAllCheckbox = document.getElementById('selectAllCheckbox');
        if (selectAllCheckbox) selectAllCheckbox.checked = false;
        this.renderInventoryTable(this.filteredItems || this.items, this.searchQuery);
        this.updateSelectionUI();
    }

    getSelectedItemsData() {
        return this.items.filter(item => this.selectedItems.has(item.id));
    }

    exportSelectedCSV() {
        const selected = this.getSelectedItemsData();
        if (selected.length === 0) {
            this.showToast('No items selected', 'warning');
            return;
        }
        const headers = ['ID', 'Name', 'Category', 'Quantity', 'Unit', 'Min Stock', 'Location', 'Status'];
        const rows = selected.map(item => [
            item.id, item.name, item.category_name || 'Uncategorized',
            item.quantity, item.unit, item.min_stock,
            item.location || '-', item.quantity <= item.min_stock ? 'Low Stock' : 'OK'
        ]);
        const csv = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `warehouse_selected_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
        this.showToast(`${selected.length} items exported to CSV`, 'success');
    }

    exportSelectedPDF() {
        const selected = this.getSelectedItemsData();
        if (selected.length === 0) {
            this.showToast('No items selected', 'warning');
            return;
        }
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        doc.setFontSize(18);
        doc.setTextColor(79, 70, 229);
        doc.text('Selected Items Export', 105, 20, { align: 'center' });

        doc.setFontSize(10);
        doc.setTextColor(100, 116, 139);
        doc.text(`Generated: ${new Date().toLocaleString()}`, 105, 28, { align: 'center' });

        doc.autoTable({
            startY: 38,
            head: [['Name', 'Category', 'Qty', 'Unit', 'Location', 'Status']],
            body: selected.map(item => [
                item.name,
                item.category_name || '-',
                item.quantity,
                item.unit,
                item.location || '-',
                item.quantity <= item.min_stock ? 'Low Stock' : 'OK'
            ]),
            theme: 'striped',
            headStyles: { fillColor: [79, 70, 229], textColor: 255 },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            styles: { fontSize: 10, textColor: [30, 41, 59] },
        });

        doc.save(`warehouse_selected_${new Date().toISOString().slice(0, 10)}.pdf`);
        this.showToast(`${selected.length} items exported to PDF`, 'success');
    }
}

function escapeHtml(str) {
    if (str == null) return '';
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

const app = new WarehouseApp();
