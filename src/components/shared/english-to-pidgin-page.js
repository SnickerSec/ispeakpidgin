/**
 * English to Pidgin Dictionary Page
 * Handles rendering and searching of English -> Pidgin translations
 */

document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('english-search');
    const azNav = document.getElementById('az-nav');
    const grid = document.getElementById('translations-grid');
    const noResults = document.getElementById('no-results');
    
    let allEntries = [];
    let currentLetter = 'all';
    let searchTerm = '';
    const PAGE_SIZE = 60; // rendering all ~1,700 cards made the page 450,000px tall on a phone
    let shown = PAGE_SIZE;
    const showMore = document.getElementById('show-more');
    const resultsCount = document.getElementById('results-count');

    // Initialize
    const init = () => {
        // Wait for data to be loaded
        if (window.supabaseDataLoader && window.supabaseDataLoader.loaded) {
            setup();
        } else {
            window.addEventListener('pidginDataLoaded', setup, { once: true });
            window.addEventListener('pidginDataError', () => {
                grid.innerHTML = `
                    <div class="col-span-full text-center py-20">
                        <p class="text-xl mb-6">The words could not load. Check your connection and try again.</p>
                        <button type="button" class="bg-blue-600 text-white px-8 py-3 rounded-full font-bold hover:bg-blue-700 transition" onclick="location.reload()">Try again</button>
                    </div>`;
            });
        }
    };

    const setup = () => {
        allEntries = window.supabaseDataLoader.getAllEntries();
        renderAZ();
        render();
        
        // Listen for search
        searchInput.addEventListener('input', (e) => {
            searchTerm = e.target.value.trim().toLowerCase();
            shown = PAGE_SIZE;
            render();
        });

        showMore.addEventListener('click', () => {
            const firstNew = shown;
            shown += PAGE_SIZE;
            render();
            // Keep keyboard users where they were: on the first newly added card
            grid.children[firstNew]?.querySelector('a')?.focus({ preventScroll: true });
        });
    };

    const renderAZ = () => {
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
        const html = ['all', ...alphabet].map(letter => `
            <button class="letter-btn ${currentLetter === letter.toLowerCase() ? 'active' : ''} w-10 h-10 rounded-lg border border-gray-300 dark:border-slate-700 flex items-center justify-center font-bold hover:border-blue-500 transition dark:text-slate-300 dark:bg-slate-800" 
                    data-letter="${letter.toLowerCase()}">
                ${letter.toUpperCase()}
            </button>
        `).join('');
        
        azNav.innerHTML = html;
        
        // Add click listeners
        azNav.querySelectorAll('.letter-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                azNav.querySelectorAll('.letter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentLetter = btn.dataset.letter;
                shown = PAGE_SIZE;
                render();
            });
        });
    };

    const render = () => {
        let filtered = allEntries.flatMap(entry => {
            if (!Array.isArray(entry.english)) return [];
            
            return entry.english.map(eng => ({
                english: eng,
                pidgin: entry.pidgin,
                category: entry.category,
                example: entry.examples?.[0] || '',
                id: entry.id
            }));
        });

        // Apply Letter Filter (on English word)
        if (currentLetter !== 'all') {
            filtered = filtered.filter(item => item.english.toLowerCase().startsWith(currentLetter));
        }

        // Apply Search Filter
        if (searchTerm) {
            filtered = filtered.filter(item => 
                item.english.toLowerCase().includes(searchTerm) || 
                item.pidgin.toLowerCase().includes(searchTerm)
            );
        }

        // Alphabetical, but while searching put exact matches first, then meanings that
        // start with the term ("eat" before "a great deal")
        const rank = (item) => {
            if (!searchTerm) return 0;
            const english = item.english.toLowerCase();
            return english === searchTerm ? 0 : english.startsWith(searchTerm) ? 1 : 2;
        };
        filtered.sort((a, b) => rank(a) - rank(b) || a.english.localeCompare(b.english));

        showMore.classList.toggle('hidden', filtered.length <= shown);
        resultsCount.textContent = filtered.length
            ? `Showing ${Math.min(shown, filtered.length)} of ${filtered.length} translations`
            : '';

        if (filtered.length === 0) {
            grid.innerHTML = '';
            noResults.classList.remove('hidden');
            document.getElementById('no-results-translate').href =
                searchTerm ? `/translator.html?q=${encodeURIComponent(searchTerm)}` : '/translator.html';
            return;
        }

        noResults.classList.add('hidden');
        
        grid.innerHTML = filtered.slice(0, shown).map(item => `
            <div class="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 hover:shadow-md transition group">
                <div class="flex justify-between items-start mb-2">
                    <span class="text-xs font-bold text-blue-500 dark:text-blue-400 uppercase tracking-widest">${escapeHtml(item.category || 'general')}</span>
                </div>
                <div class="text-lg font-bold text-gray-600 dark:text-slate-400 mb-1">English: <span class="text-gray-900 dark:text-slate-100">${escapeHtml(item.english)}</span></div>
                <div class="text-2xl font-black text-blue-600 dark:text-blue-400 mb-3">
                    <span class="text-gray-600 dark:text-slate-400 text-sm font-normal">Pidgin:</span> ${escapeHtml(item.pidgin)}
                </div>
                ${item.example ? `
                    <div class="bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg border border-blue-100 dark:border-blue-800/50 italic text-sm text-blue-800 dark:text-blue-300">
                        "${escapeHtml(item.example)}"
                    </div>
                ` : ''}
                <div class="mt-4 flex justify-end">
                    <a href="/word/${slugify(item.pidgin)}.html" class="text-xs font-bold text-gray-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition flex items-center gap-1">
                        VIEW DETAILS <iconify-icon icon="lucide:arrow-right"></iconify-icon>
                    </a>
                </div>
            </div>
        `).join('');
    };

    const slugify = (text) => {
        return text.toLowerCase()
            .replace(/['ʻ`‘’]/g, '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
    };

    const escapeHtml = (text) => {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    };

    init();
});
