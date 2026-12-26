// Navigation JavaScript - automatically included on all pages
(function() {
    function initNavigation() {
        // --- shadcn Navigation Menu Controller ---
        const menuItems = document.querySelectorAll('.nav-menu-item');
        let activeItem = null;
        let closeTimeout = null;

        function closeMenuItem(item) {
            if (!item) return;
            const trigger = item.querySelector('.nav-menu-trigger');
            const content = item.querySelector('.nav-menu-content');
            if (trigger) {
                trigger.setAttribute('data-state', 'closed');
                trigger.setAttribute('aria-expanded', 'false');
            }
            if (content) {
                content.setAttribute('data-state', 'closed');
                content.classList.add('hidden');
            }
            if (activeItem === item) activeItem = null;
        }

        function openMenuItem(item) {
            if (!item) return;
            clearTimeout(closeTimeout);

            // Close any other open menu item
            if (activeItem && activeItem !== item) {
                closeMenuItem(activeItem);
            }

            const trigger = item.querySelector('.nav-menu-trigger');
            const content = item.querySelector('.nav-menu-content');
            if (!trigger || !content) return;

            content.classList.remove('hidden');
            trigger.setAttribute('data-state', 'open');
            trigger.setAttribute('aria-expanded', 'true');
            content.setAttribute('data-state', 'open');
            activeItem = item;

            // Viewport edge collision detection
            const rect = content.getBoundingClientRect();
            const viewportWidth = window.innerWidth;
            if (rect.right > viewportWidth - 16) {
                const overflow = rect.right - (viewportWidth - 16);
                content.style.left = `-${overflow}px`;
            } else {
                content.style.left = '0px';
            }
        }

        function closeAllMenus() {
            menuItems.forEach(item => closeMenuItem(item));
        }

        menuItems.forEach(item => {
            const trigger = item.querySelector('.nav-menu-trigger');
            const content = item.querySelector('.nav-menu-content');
            if (!trigger || !content) return;

            // 1. Desktop Hover: enter
            item.addEventListener('mouseenter', () => {
                if (window.innerWidth >= 1024) {
                    openMenuItem(item);
                }
            });

            // 2. Desktop Hover: leave with grace buffer
            item.addEventListener('mouseleave', () => {
                if (window.innerWidth >= 1024) {
                    clearTimeout(closeTimeout);
                    closeTimeout = setTimeout(() => {
                        closeMenuItem(item);
                    }, 200);
                }
            });

            // 3. Click / Tap toggle
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = trigger.getAttribute('data-state') === 'open';
                if (isOpen) {
                    closeMenuItem(item);
                } else {
                    openMenuItem(item);
                }
            });

            // Prevent clicks inside the dropdown menu card from closing it
            content.addEventListener('click', (e) => {
                e.stopPropagation();
            });
        });

        // Close on outside click
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.nav-menu-item')) {
                closeAllMenus();
            }
        });

        // Mobile Menu Drawer Logic
        const mobileBtn = document.getElementById('mobile-menu-btn');
        const mobileMenu = document.getElementById('mobile-menu');
        const closeMobileBtn = document.getElementById('close-mobile-menu');

        // Full-screen layers (mobile menu, search): lock scrolling, keep Tab inside, and
        // hand focus back to whatever opened them.
        let openLayer = null;
        let returnFocusTo = null;

        function showLayer(layer, focusTarget) {
            hideLayer();
            openLayer = layer;
            returnFocusTo = document.activeElement;
            layer.classList.remove('hidden');
            document.body.style.overflow = 'hidden';
            if (layer === mobileMenu && mobileBtn) mobileBtn.setAttribute('aria-expanded', 'true');
            if (focusTarget) focusTarget.focus();
        }

        function hideLayer() {
            if (!openLayer) return;
            openLayer.classList.add('hidden');
            document.body.style.overflow = '';
            if (openLayer === mobileMenu && mobileBtn) mobileBtn.setAttribute('aria-expanded', 'false');
            openLayer = null;
            if (returnFocusTo) returnFocusTo.focus({ preventScroll: true });
            returnFocusTo = null;
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeAllMenus();
                hideLayer();
            } else if (e.key === 'Tab' && openLayer) {
                const items = [...openLayer.querySelectorAll('a[href], button, input')].filter(el => el.offsetParent !== null);
                if (!items.length) return;
                const first = items[0];
                const last = items[items.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        });

        if (mobileBtn && mobileMenu) {
            mobileBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                showLayer(mobileMenu, closeMobileBtn);
            });
            if (closeMobileBtn) closeMobileBtn.addEventListener('click', hideLayer);
        }

        // --- Theme Enforcement (Island Night Exclusive) ---
        document.documentElement.classList.add('dark');
        localStorage.removeItem('pidgin_theme');

        // Quick Search Overlay Logic
        const searchBtns = document.querySelectorAll('.nav-search-trigger');
        const searchOverlay = document.getElementById('search-overlay');
        const searchInput = document.getElementById('nav-search-input');
        const closeSearch = document.getElementById('close-search');
        const searchResults = document.getElementById('search-results');
        const searchPlaceholder = document.getElementById('search-placeholder');

        if (searchBtns.length && searchOverlay) {
            searchBtns.forEach(btn => btn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeAllMenus();
                showLayer(searchOverlay, searchInput);
                ensureSearchData().catch(() => {}); // warm up; performSearch reports failures
            }));

            if (closeSearch) closeSearch.addEventListener('click', hideLayer);
            searchOverlay.addEventListener('click', (e) => {
                if (e.target === searchOverlay) hideLayer();
            });

            searchOverlay.querySelectorAll('.nav-search-suggestion').forEach(btn => {
                btn.addEventListener('click', () => {
                    searchInput.value = btn.textContent.trim();
                    searchInput.focus();
                    performSearch(searchInput.value.toLowerCase());
                });
            });

            // Arrow keys walk the results; Up from the first one returns to the input
            searchOverlay.addEventListener('keydown', (e) => {
                if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
                const links = [...searchResults.querySelectorAll('a')];
                if (!links.length || searchResults.classList.contains('hidden')) return;
                e.preventDefault();
                const next = links.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
                (next < 0 ? searchInput : links[Math.min(next, links.length - 1)]).focus();
            });

            // Live Search Implementation
            let searchTimeout;
            if (searchInput) {
                searchInput.addEventListener('input', (e) => {
                    clearTimeout(searchTimeout);
                    const query = e.target.value.trim().toLowerCase();

                    if (query.length < 2) {
                        if (searchResults) searchResults.classList.add('hidden');
                        if (searchPlaceholder) searchPlaceholder.classList.remove('hidden');
                        return;
                    }

                    searchTimeout = setTimeout(() => {
                        performSearch(query);
                    }, 200);
                });

                // Handle Enter key
                searchInput.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter') {
                        const query = searchInput.value.trim();
                        if (query) {
                            window.location.href = `/dictionary.html?q=${encodeURIComponent(query)}`;
                        }
                    }
                });
            }

            // Most pages (word pages, games, guides) don't ship the dictionary scripts, so
            // fetch them the first time someone opens search.
            let searchData = null;
            function ensureSearchData() {
                if (!searchData) {
                    searchData = (async () => {
                        if (!window.pidginDataLoader && document.querySelector('script[src*="supabase-data-loader"]') && document.readyState !== 'complete') {
                            await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
                        }
                        if (!window.pidginDataLoader) {
                            await loadScript('/js/components/dictionary-cache.js');
                            await loadScript('/js/components/supabase-data-loader.js');
                        }
                        await window.pidginDataLoader.autoLoad();
                    })().catch(error => {
                        searchData = null; // allow a retry on the next keystroke
                        throw error;
                    });
                }
                return searchData;
            }

            function loadScript(src) {
                return new Promise((resolve, reject) => {
                    const script = document.createElement('script');
                    script.src = src;
                    script.onload = resolve;
                    script.onerror = () => reject(new Error(`Could not load ${src}`));
                    document.head.appendChild(script);
                });
            }

            function showSearchMessage(html) {
                searchPlaceholder.classList.add('hidden');
                searchResults.classList.remove('hidden');
                searchResults.innerHTML = `<div class="p-8 text-center text-slate-300">${html}</div>`;
            }

            async function performSearch(query) {
                if (!searchResults || !searchPlaceholder) return;
                if (!window.pidginDataLoader || !window.pidginDataLoader.loaded) {
                    showSearchMessage('<p>Loading da dictionary...</p>');
                }
                try {
                    await ensureSearchData();
                } catch (error) {
                    console.error('Search data failed to load:', error);
                    showSearchMessage(`<p>Search could not load. Check your connection, or
                        <a class="text-amber-400 underline" href="/dictionary.html?q=${encodeURIComponent(query)}">search on the dictionary page</a>.</p>`);
                    return;
                }
                // The visitor may have kept typing while the data loaded
                if (searchInput.value.trim().toLowerCase() !== query) return;

                // Same ranked, kahakō/ʻokina-insensitive search as the dictionary page
                displayResults(window.pidginDataLoader.search(query).slice(0, 8), query);
            }

            function escapeHtml(s) {
                return String(s ?? '').replace(/[&<>"']/g, c => ({
                    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
                }[c]));
            }

            function displayResults(matches, query) {
                if (!searchResults || !searchPlaceholder) return;
                searchPlaceholder.classList.add('hidden');
                searchResults.classList.remove('hidden');

                if (matches.length === 0) {
                    const q = encodeURIComponent(query);
                    showSearchMessage(`
                        <p class="text-lg">No Pidgin word for "${escapeHtml(query)}" yet</p>
                        <div class="mt-4 flex flex-wrap justify-center gap-2 text-sm font-semibold">
                            <a href="/translator.html?q=${q}" class="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-900 transition-colors">Translate it</a>
                            <a href="/dictionary.html?q=${q}" class="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors">Find related words</a>
                        </div>`);
                    return;
                }

                searchResults.innerHTML = matches.map(entry => {
                    const slug = entry.slug || entry.pidgin.toLowerCase().replace(/['ʻ`‘’]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                    const english = Array.isArray(entry.english) ? entry.english[0] : entry.english;
                    return `
                    <a href="/word/${encodeURIComponent(slug)}.html"
                       class="flex items-center justify-between p-3.5 hover:bg-slate-800 rounded-xl transition group">
                        <div>
                            <div class="font-bold text-slate-100 group-hover:text-amber-400 transition-colors">${escapeHtml(entry.pidgin)}</div>
                            <div class="text-xs text-slate-400 line-clamp-1">${escapeHtml(english)}</div>
                        </div>
                        <iconify-icon icon="lucide:chevron-right" class="text-slate-600 group-hover:text-amber-400 transition-colors"></iconify-icon>
                    </a>
                    `;
                }).join('');

                if (matches.length >= 8) {
                    searchResults.innerHTML += `
                        <a href="/dictionary.html?q=${encodeURIComponent(query)}" class="block text-center p-3 text-sm font-bold text-amber-400 hover:text-amber-300 transition-colors">
                            View all results in dictionary
                        </a>
                    `;
                }
            }
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initNavigation);
    } else {
        initNavigation();
    }
})();
