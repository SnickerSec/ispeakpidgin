// Dictionary Page Specialized JavaScript
document.addEventListener('DOMContentLoaded', function() {
    initDictionaryPage();
});

async function initDictionaryPage() {
    // Initialize all dictionary page components
    setupSearch();
    setupFilters();
    setupBackToTop();
    setupResponsivePlaceholder();

    // Wait for dictionary data to be fully loaded
    await waitForDictionaryLoad();

    // Read before loadInitialEntries(), which resets the address bar to "no search"
    const params = new URLSearchParams(window.location.search);

    // Now set up alphabet browser with loaded data
    setupAlphabetBrowser();
    loadInitialEntries();
    applyLinkedSearch(params);

    // Text update removed per user request
}

// Links into the dictionary: ?q= (site search), ?search= (Google's SearchAction), ?category=
function applyLinkedSearch(params) {
    const term = (params.get('q') || params.get('search') || '').trim();
    const category = params.get('category');
    if (term) {
        document.getElementById('dictionary-search').value = term;
        document.getElementById('dictionary-search-btn').click();
    } else if (category) {
        const btn = [...document.querySelectorAll('.dict-category')].find(b => b.dataset.category === category);
        if (btn) btn.click();
    }
}

window.addEventListener('pidginDataError', () => {
    const loading = document.getElementById('loading-state');
    const count = document.getElementById('search-results-count');
    if (count) count.textContent = '';
    if (loading) {
        loading.innerHTML = `
            <p class="text-lg mb-6">The dictionary could not load. Check your connection and try again.</p>
            <button type="button" class="bg-blue-600 text-white px-8 py-3 rounded-full font-bold hover:bg-blue-700 transition" onclick="location.reload()">Try again</button>`;
    }
});

// Helper function to wait for dictionary to load
async function waitForDictionaryLoad() {
    // Check if already loaded
    if (pidginDictionary && pidginDictionary.dataLoader && pidginDictionary.dataLoader.loaded) {
        return;
    }

    // Wait for the pidginDataLoaded event
    return new Promise((resolve) => {
        const checkLoaded = () => {
            if (pidginDictionary && pidginDictionary.dataLoader && pidginDictionary.dataLoader.loaded) {
                resolve();
            } else {
                setTimeout(checkLoaded, 100);
            }
        };

        // Also listen for the custom event
        window.addEventListener('pidginDataLoaded', resolve, { once: true });

        // Start checking
        checkLoaded();
    });
}

// Search functionality
function setupSearch() {
    const searchInput = document.getElementById('dictionary-search');
    const searchBtn = document.getElementById('dictionary-search-btn');
    const quickSearchBtns = document.querySelectorAll('.quick-search');

    // Main search
    if (searchBtn && searchInput) {
        searchBtn.addEventListener('click', performSearch);
        searchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                performSearch();
            }
        });

        // Real-time search
        searchInput.addEventListener('input', debounce(performSearch, 300));
    }

    // Quick search buttons
    quickSearchBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const word = btn.dataset.word;
            searchInput.value = word;
            performSearch();

            // Scroll to results
            document.getElementById('dictionary-grid').scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });
        });
    });

    // No local hit: once the user pauses, ask the server, whose semantic search finds related
    // words ("grandma" → tūtū). The server logs the search gap itself when it finds nothing too.
    let relatedTimer;
    const relatedCache = new Map();
    function showRelated(term) {
        relatedTimer = setTimeout(async () => {
            let related = relatedCache.get(term);
            if (!related) {
                try {
                    const res = await fetch(`/api/dictionary/search?q=${encodeURIComponent(term)}`);
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    const { results = [] } = await res.json();
                    related = results.map(r => (window.pidginDataLoader && window.pidginDataLoader.getById(r.id)) || r);
                    relatedCache.set(term, related);
                } catch (e) {
                    logSearchGap(term);
                    return;
                }
            }
            if (searchInput.value.trim() !== term || related.length === 0) return;
            displayResults(related);
            const statsEl = document.getElementById('search-results-count');
            if (statsEl) {
                statsEl.textContent = `No exact match for "${term}" — ${related.length} related word${related.length !== 1 ? 's' : ''}`;
            }
        }, 1000);
    }

    function performSearch() {
        const term = searchInput.value.trim();
        let results;
        clearTimeout(relatedTimer);

        if (term) {
            results = pidginDictionary.searchDictionary(term);

            // Track search query event
            if (typeof window !== 'undefined' && window.gtag) {
                window.gtag('event', 'dictionary_search', {
                    'search_term': term,
                    'results_count': results.length
                });
            }
            
            // No exact match: look for related words (and log the gap if there are none)
            if (results.length === 0 && term.length >= 3) {
                showRelated(term);
            }
        } else {
            results = pidginDictionary.getByCategory('all');
        }

        displayResults(results);
        updateSearchStats(results.length, term);
    }

    /**
     * Log a search term that returned no results
     * Fails silently to not affect user experience
     */
    async function logSearchGap(term) {
        try {
            await fetch('/api/dictionary/search-gap', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ term })
            });
        } catch (e) {
            console.warn('Could not log search gap:', e.message);
        }
    }
}

// Filter functionality
function setupFilters() {
    const categoryBtns = document.querySelectorAll('.dict-category');
    const showAllBtn = document.getElementById('show-all-btn');

    // Category filtering
    categoryBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            // Update button styles
            categoryBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Load entries for selected category
            const category = btn.dataset.category;
            let results;
            
            if (category === 'favorites') {
                const favKeys = window.favoritesManager.getAllFavorites();
                results = pidginDictionary.dataLoader.getAllEntries().filter(e => favKeys.includes(e.key || e.id));
            } else {
                results = pidginDictionary.getByCategory(category);
            }
            
            // Track category filter selection
            if (typeof window !== 'undefined' && window.gtag) {
                window.gtag('event', 'dictionary_category_filter', {
                    'category': category,
                    'results_count': results.length
                });
            }

            displayResults(results);
            updateSearchStats(results.length, '', category === 'favorites' ? 'Your Saved Words' : category);

            // Clear search input
            document.getElementById('dictionary-search').value = '';
        });
    });

    // Listen for favorites updates to refresh if on favorites tab
    window.addEventListener('favoritesUpdated', () => {
        const activeBtn = document.querySelector('.dict-category.active');
        if (activeBtn && activeBtn.dataset.category === 'favorites') {
            const favKeys = window.favoritesManager.getAllFavorites();
            const results = pidginDictionary.dataLoader.getAllEntries().filter(e => favKeys.includes(e.key || e.id));
            displayResults(results);
            updateSearchStats(results.length, '', 'Your Saved Words');
        }
    });

    // Show all button
    if (showAllBtn) {
        showAllBtn.addEventListener('click', () => {
            categoryBtns.forEach(b => b.classList.remove('active'));
            categoryBtns[0].classList.add('active'); // "All Categories"

            const results = pidginDictionary.getByCategory('all');
            displayResults(results);
            updateSearchStats(results.length);

            document.getElementById('dictionary-search').value = '';
        });
    }
}

// Alphabet browser
function setupAlphabetBrowser() {
    const alphabetBrowser = document.getElementById('alphabet-browser');

    if (alphabetBrowser) {
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
        alphabetBrowser.innerHTML = alphabet.map(letter => {
            const count = getLetterCount(letter);
            const escapedLetter = escapeHtml(letter);
            const escapedCount = escapeHtml(String(count));
            return `<button class="alphabet-btn px-3 py-2 bg-gray-100 dark:bg-slate-800 hover:bg-yellow-200 dark:hover:bg-yellow-500 rounded-lg transition font-bold text-sm border-2 border-transparent dark:border-slate-700/50 ${count === 0 ? 'opacity-30 cursor-not-allowed' : 'shadow-sm text-gray-800 dark:text-slate-200'}"
                     data-letter="${escapedLetter}"
                     ${count === 0 ? 'disabled' : ''}>
                     ${escapedLetter}<span class="text-xs block opacity-90">${escapedCount}</span>
                   </button>`;
        }).join('');

        // Add click handlers for alphabet buttons
        const alphabetBtns = alphabetBrowser.querySelectorAll('.alphabet-btn:not([disabled])');
        alphabetBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const letter = btn.dataset.letter;
                const isActive = btn.classList.contains('active');

                // If clicking the same letter again, clear the filter
                if (isActive) {
                    alphabetBtns.forEach(b => {
                        b.classList.remove('active');
                        b.style.removeProperty('background');
                        b.style.removeProperty('color');
                        b.style.removeProperty('transform');
                    });
                    // Force reset to original state by adding no-hover class
                    btn.classList.add('no-hover');
                    btn.blur();

                    // Remove no-hover class when mouse leaves the button
                    const removeNoHover = () => {
                        btn.classList.remove('no-hover');
                        btn.removeEventListener('mouseleave', removeNoHover);
                    };
                    btn.addEventListener('mouseleave', removeNoHover);

                    loadInitialEntries(); // Show all entries
                    updateSearchStats(pidginDictionary.getTotalCount(), '', 'All Entries');
                    return;
                }

                // Update button styles
                alphabetBtns.forEach(b => {
                    b.classList.remove('active');
                    b.style.removeProperty('background');
                    b.style.removeProperty('color');
                    b.style.removeProperty('transform');
                });
                btn.classList.add('active');

                const results = pidginDictionary.getByLetter(letter.toLowerCase());
                displayResults(results);
                updateSearchStats(results.length, '', `Letter "${letter}"`);

                // Clear search and category filters
                document.getElementById('dictionary-search').value = '';
                document.querySelectorAll('.dict-category').forEach(b => b.classList.remove('active'));
            });
        });
    }
}

// Get count of words starting with a letter
function getLetterCount(letter) {
    if (pidginDictionary.isNewSystem && pidginDictionary.dataLoader && pidginDictionary.dataLoader.loaded) {
        return pidginDictionary.dataLoader.getByLetter(letter).length;
    }
    return 0;
}

// Pagination state
let currentPage = 1;
const ENTRIES_PER_PAGE = 48; // 4 columns x 12 rows = nice grid
let currentEntries = [];
let isLoadingMore = false;

// Helper to get mastery indicator HTML
function getMasteryHtml(wordKey) {
    if (!window.practiceData) return '';
    
    const mastery = window.practiceData.getWordMastery(wordKey);
    if (mastery === 0) return ''; // Don't show anything for unpracticed words

    const config = [
        { label: 'New', color: 'bg-gray-100 text-gray-600', icon: 'lucide:star' },
        { label: 'Struggling', color: 'bg-red-100 text-red-600', icon: 'lucide:frown' },
        { label: 'Learning', color: 'bg-orange-100 text-orange-600', icon: 'lucide:book-open' },
        { label: 'Good', color: 'bg-yellow-100 text-yellow-700', icon: 'lucide:thumbs-up' },
        { label: 'Strong', color: 'bg-green-100 text-green-700', icon: 'lucide:check' },
        { label: 'Mastered', color: 'bg-blue-100 text-blue-700', icon: 'lucide:check-circle-2' }
    ];

    const { label, color, icon } = config[mastery] || config[0];
    const prefix = label === 'Mastered' ? '✅ ' : (label === 'Learning' ? '📖 ' : '');

    return `
        <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md ${color} text-[10px] font-bold uppercase tracking-wider mb-2 border border-current opacity-80" title="Your Mastery: ${label}">
            <iconify-icon icon="${icon}"></iconify-icon> ${prefix}${label}
        </div>
    `;
}

// Most no-result searches are English words ("bed", "princess") that Pidgin says the same way,
// so point them at the translator (?q= is English -> Pidgin) instead of a dead end.
function showTranslateOffer() {
    const input = document.getElementById('dictionary-search');
    const term = input ? input.value.trim() : '';
    const link = document.getElementById('no-results-translate');
    const hint = document.getElementById('no-results-english-hint');
    if (!link) return;
    link.classList.toggle('hidden', !term);
    if (hint) hint.classList.toggle('hidden', !term);
    if (!term) return;
    link.href = `translator.html?q=${encodeURIComponent(term)}`;
    document.getElementById('no-results-term').textContent = term.length > 40 ? `${term.slice(0, 40)}…` : term;
}

// Display search results with pagination
function displayResults(entries, append = false) {
    const grid = document.getElementById('dictionary-grid');
    const loadingState = document.getElementById('loading-state');
    const noResults = document.getElementById('no-results');

    // Ensure practice data is loaded for mastery indicators
    if (!window.practiceData && typeof PracticeData !== 'undefined') {
        window.practiceData = new PracticeData();
    }

    // Hide loading state
    if (loadingState) loadingState.style.display = 'none';

    if (entries.length === 0) {
        grid.innerHTML = '';
        grid.style.display = 'none';
        if (noResults) noResults.classList.remove('hidden');
        showTranslateOffer();
        removeLoadMoreButton();
        return;
    }

    // Show grid and hide no results
    grid.style.display = '';
    if (noResults) noResults.classList.add('hidden');

    // Sort entries alphabetically (only on new search, not append)
    if (!append) {
        entries.sort((a, b) => a.pidgin.localeCompare(b.pidgin));
        currentEntries = entries;
        currentPage = 1;
    }

    // Calculate which entries to show
    const startIdx = append ? (currentPage - 1) * ENTRIES_PER_PAGE : 0;
    const endIdx = currentPage * ENTRIES_PER_PAGE;
    const entriesToRender = currentEntries.slice(startIdx, endIdx);

    const html = entriesToRender.map(entry => {
        // Handle both new and legacy data formats
        const englishText = Array.isArray(entry.english) ? entry.english.join(', ') : entry.english;
        const exampleText = Array.isArray(entry.examples) ? entry.examples[0] || entry.example || '' : entry.example || '';
        const pronunciationText = entry.pronunciation || '';
        const audioText = entry.audioExample || exampleText;
        
        const escapedPidgin = escapeHtml(entry.pidgin);
        const escapedEnglish = escapeHtml(englishText);
        const escapedExample = escapeHtml(exampleText);
        const escapedPronunciation = escapeHtml(pronunciationText);
        const escapedAudioText = escapeHtml(audioText);
        const escapedCategory = escapeHtml(entry.category);
        const escapedId = escapeHtml(entry.key || entry.id);

        const masteryHtml = getMasteryHtml(entry.key || entry.id);
        const isFav = window.favoritesManager.isFavorite(entry.key || entry.id);

        // Create slug for individual entry page
        const slug = entry.pidgin.toLowerCase()
            .replace(/['ʻ`‘’]/g, '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
        const entryPageUrl = `/word/${slug}.html`;

        return `
        <div class="dictionary-entry-card bg-white dark:bg-slate-800 rounded-xl p-6 shadow-md hover:shadow-xl transition-all duration-300 cursor-pointer border-l-4 border-transparent dark:border-slate-700"
             data-word="${escapedId}">
            <div class="flex justify-between items-start mb-1">
                <div class="flex flex-col">
                    <a href="${entryPageUrl}" class="font-display text-xl text-purple-700 dark:text-purple-400 hover:text-purple-900 dark:hover:text-purple-300 transition">${escapedPidgin}</a>
                    ${entry.source_language === 'hawaiian' ? `<span class="olelo-badge mt-1 self-start" title="From ʻŌlelo Hawaiʻi, the Hawaiian language. Pidgin speakers use it, but it is not a Pidgin word.">ʻŌlelo Hawaiʻi</span>` : ''}
                </div>
                <div class="flex gap-2 items-center">
                    <button class="dict-fav-btn p-2 rounded-full hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors" 
                            data-word="${escapedId}" 
                            title="${isFav ? 'Remove from My Words' : 'Save to My Words'}">
                        <iconify-icon icon="lucide:heart" class="text-lg ${isFav ? 'text-red-500 fill-red-500' : 'text-gray-400 dark:text-slate-500'}"></iconify-icon>
                    </button>
                    <span class="text-xs px-3 py-1 bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-300 rounded-full font-bold">
                        ${escapedCategory}
                    </span>
                </div>
            </div>

            ${masteryHtml}

            <p class="text-gray-900 dark:text-white mb-3 font-bold leading-relaxed">${escapedEnglish}</p>

            ${escapedExample ? `
            <div class="mb-4">
                <p class="text-sm text-gray-800 dark:text-slate-200 italic font-medium">"${escapedExample}"</p>
            </div>
            ` : ''}

            ${escapedPronunciation ? `
            <div class="mb-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg p-3 border border-yellow-200 dark:border-yellow-700/50">
                <div class="text-xs text-yellow-900 dark:text-yellow-400 font-black mb-1 uppercase tracking-wider">Pronunciation:</div>
                <div class="text-sm text-yellow-800 dark:text-yellow-100 font-bold">${escapedPronunciation}</div>
            </div>
            ` : ''}

            <div class="flex gap-2 flex-wrap mt-auto">
                <button class="dict-speak-btn text-xs px-3 py-2 bg-blue-100 dark:bg-blue-900/30 hover:bg-blue-200 dark:hover:bg-blue-800/40 text-blue-700 dark:text-blue-300 rounded-full transition font-bold flex items-center gap-1"
                        data-text="${escapedAudioText}">
                    <iconify-icon icon="lucide:volume-2"></iconify-icon> Listen
                </button>
                <a href="${entryPageUrl}" class="inline-block text-xs px-3 py-2 bg-green-100 dark:bg-green-900/30 hover:bg-green-200 dark:hover:bg-green-800/40 text-green-700 dark:text-green-300 rounded-full transition font-bold flex items-center gap-1">
                    <iconify-icon icon="lucide:book-open"></iconify-icon> Full Page
                </a>
                <button class="dict-practice-btn text-xs px-3 py-2 bg-purple-100 dark:bg-purple-900/30 hover:bg-purple-200 dark:hover:bg-purple-800/40 text-purple-700 dark:text-purple-300 rounded-full transition font-bold flex items-center gap-1"
                        data-word="${escapedId}">
                    <iconify-icon icon="lucide:target"></iconify-icon> Practice
                </button>
            </div>
        </div>
        `;
    }).join('');

    // Append or replace content
    if (append) {
        grid.insertAdjacentHTML('beforeend', html);
    } else {
        grid.innerHTML = html;
    }

    // Add event listeners to new entries
    addEntryEventListeners();

    // Show/hide load more button
    if (endIdx < currentEntries.length) {
        showLoadMoreButton(currentEntries.length - endIdx);
    } else {
        removeLoadMoreButton();
    }

    isLoadingMore = false;
}

// Load more entries button
function showLoadMoreButton(remaining) {
    let btn = document.getElementById('load-more-btn');
    if (!btn) {
        btn = document.createElement('button');
        btn.id = 'load-more-btn';
        btn.className = 'w-full py-4 bg-purple-100 hover:bg-purple-200 text-purple-700 font-semibold rounded-xl transition mt-6';
        btn.addEventListener('click', loadMoreEntries);

        const grid = document.getElementById('dictionary-grid');
        grid.parentNode.insertBefore(btn, grid.nextSibling);
    }
    btn.textContent = `Load More (${remaining} remaining)`;
    btn.style.display = 'block';
}

function removeLoadMoreButton() {
    const btn = document.getElementById('load-more-btn');
    if (btn) btn.style.display = 'none';
}

function loadMoreEntries() {
    if (isLoadingMore) return;
    isLoadingMore = true;

    currentPage++;
    displayResults(currentEntries, true);
}

// Add event listeners to dictionary entries
function addEntryEventListeners() {
    const grid = document.getElementById('dictionary-grid');

    // Speak buttons
    const speakBtns = grid.querySelectorAll('.dict-speak-btn');
    speakBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const text = btn.dataset.text;
            speakText(text);

            // Visual feedback
            btn.innerHTML = '<iconify-icon icon="lucide:volume-2"></iconify-icon> Playing...';
            setTimeout(() => {
                btn.innerHTML = '<iconify-icon icon="lucide:volume-2"></iconify-icon> Listen';
            }, 2000);
        });
    });

    // Details buttons
    const detailsBtns = grid.querySelectorAll('.dict-details-btn');
    detailsBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const word = btn.dataset.word;
            showWordDetails(word);
        });
    });

    // Practice buttons
    const practiceBtns = grid.querySelectorAll('.dict-practice-btn');
    practiceBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const word = btn.dataset.word;
            startWordPractice(word);
        });
    });

    // Favorite buttons
    const favBtns = grid.querySelectorAll('.dict-fav-btn');
    favBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const wordKey = btn.dataset.word;
            const isAdded = window.favoritesManager.toggleFavorite(wordKey);
            
            // Update icon and title
            const icon = btn.querySelector('iconify-icon') || btn.querySelector('i');
            if (isAdded) {
                if (icon) {
                    icon.setAttribute('icon', 'lucide:heart');
                    icon.className = 'text-red-500 fill-red-500 text-lg animate-bounce-subtle';
                }
                btn.title = 'Remove from My Words';
            } else {
                if (icon) {
                    icon.setAttribute('icon', 'lucide:heart');
                    icon.className = 'text-gray-400 text-lg';
                }
                btn.title = 'Save to My Words';
            }
        });
    });

    // Full Page links - prevent modal popup on mobile
    const fullPageLinks = grid.querySelectorAll('a[href^="/word/"]');
    fullPageLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.stopPropagation();
            // Let the default link navigation happen
        });
    });

    // Card click for details
    const entries = grid.querySelectorAll('.dictionary-entry-card');
    entries.forEach(entry => {
        entry.addEventListener('click', () => {
            const word = entry.dataset.word;
            showWordDetails(word);
        });
    });
}

// Show detailed word information
function showWordDetails(wordKey) {
    // Get entry from enhanced data system
    let entry = null;

    if (pidginDictionary.isNewSystem) {
        entry = pidginDictionary.dataLoader.getById(wordKey);
    }

    if (!entry) return;

    const isFav = window.favoritesManager.isFavorite(wordKey);

    // Markup only: these are HTML-escaped. Anything that is not markup (speech, URLs) takes the
    // raw values below, or it gets "&#039;ono" for 'ono.
    const spokenExample = entry.audioExample || entry.examples?.[0] || entry.example || '';
    const displayEntry = {
        pidgin: escapeHtml(entry.pidgin),
        english: escapeHtml(Array.isArray(entry.english) ? entry.english.join(', ') : entry.english),
        pronunciation: escapeHtml(entry.pronunciation || ''),
        examples: (Array.isArray(entry.examples) ? entry.examples : [entry.example || '']).map(ex => escapeHtml(ex)),
        usage: escapeHtml(entry.usage || ''),
        origin: escapeHtml(entry.origin || ''),
        category: escapeHtml(entry.category || ''),
        audioExample: escapeHtml(spokenExample)
    };

    const escapedWordKey = escapeHtml(wordKey);

    // Create modal
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50';

    modal.innerHTML = `
        <div class="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <!-- Header -->
            <div class="bg-gradient-to-r from-purple-600 to-blue-600 text-white p-8 rounded-t-2xl">
                <div class="flex justify-between items-start">
                    <div>
                        <h2 class="text-4xl font-bold mb-2">${displayEntry.pidgin}</h2>
                        <p class="text-xl text-purple-100">${displayEntry.english}</p>
                    </div>
                    <div class="flex gap-4 items-center">
                        <button class="modal-fav-btn p-3 rounded-full bg-white/10 hover:bg-white/20 transition-colors" 
                                data-word="${escapedWordKey}"
                                title="${isFav ? 'Remove from My Words' : 'Save to My Words'}">
                            <iconify-icon icon="lucide:heart" class="${isFav ? 'text-red-400 fill-red-400' : 'text-white'} text-2xl"></iconify-icon>
                        </button>
                        <button class="close-modal text-white hover:text-purple-200 text-3xl font-bold">×</button>
                    </div>
                </div>
            </div>

            <!-- Content -->
            <div class="p-8 space-y-6">
                ${displayEntry.pronunciation ? `
                <!-- Pronunciation -->
                <div class="bg-purple-50 rounded-xl p-6">
                    <h3 class="font-bold text-purple-800 mb-3 text-lg flex items-center">
                        <iconify-icon icon="lucide:megaphone"></iconify-icon> Pronunciation
                    </h3>
                    <p class="text-2xl text-purple-700 font-mono">${displayEntry.pronunciation}</p>
                    <button class="mt-3 px-6 py-3 bg-purple-600 text-white rounded-full hover:bg-purple-700 transition speak-word"
                            data-text="${displayEntry.pidgin}">
                        <iconify-icon icon="lucide:volume-2"></iconify-icon> Hear Pronunciation
                    </button>
                </div>
                ` : ''}

                ${displayEntry.examples.filter(ex => ex).length > 0 ? `
                <!-- Examples -->
                <div class="bg-blue-50 rounded-xl p-6">
                    <h3 class="font-bold text-blue-800 mb-3 text-lg flex items-center">
                        <iconify-icon icon="lucide:message-square"></iconify-icon> Examples
                    </h3>
                    ${displayEntry.examples.filter(ex => ex).map(example => `
                        <p class="text-xl italic text-blue-700 mb-3">"${example}"</p>
                    `).join('')}
                    <button class="px-6 py-3 bg-blue-600 text-white rounded-full hover:bg-blue-700 transition speak-example"
                            data-text="${displayEntry.audioExample}">
                        <iconify-icon icon="lucide:volume-2"></iconify-icon> Listen to Example
                    </button>
                </div>
                ` : ''}

                ${displayEntry.usage ? `
                <!-- Usage & Context -->
                <div class="bg-green-50 rounded-xl p-6">
                    <h3 class="font-bold text-green-800 mb-3 text-lg flex items-center">
                        <iconify-icon icon="lucide:book-open"></iconify-icon> Usage & Context
                    </h3>
                    <p class="text-green-700 text-lg">${displayEntry.usage}</p>
                </div>
                ` : ''}

                ${displayEntry.origin ? `
                <!-- Cultural Origin -->
                <div class="bg-yellow-50 rounded-xl p-6">
                    <h3 class="font-bold text-yellow-800 mb-3 text-lg flex items-center">
                        <iconify-icon icon="lucide:flower-2"></iconify-icon> Cultural Origin
                    </h3>
                    <p class="text-yellow-700 text-lg">${displayEntry.origin}</p>
                </div>
                ` : ''}

                <!-- Category -->
                <div class="bg-gray-50 rounded-xl p-6">
                    <h3 class="font-bold text-gray-800 mb-3 text-lg flex items-center">
                        <iconify-icon icon="lucide:tag"></iconify-icon> Category
                    </h3>
                    <span class="inline-block px-4 py-2 bg-purple-200 text-purple-800 rounded-full font-medium">
                        ${displayEntry.category}
                    </span>
                    ${entry.source_language === 'hawaiian' ? `<a href="/pidgin-vs-hawaiian.html" class="olelo-badge ml-2 align-middle" title="From ʻŌlelo Hawaiʻi, the Hawaiian language. Pidgin speakers use it, but it is not a Pidgin word.">ʻŌlelo Hawaiʻi &middot; Pidgin vs. Hawaiian &rarr;</a>` : ''}
                </div>
            </div>

            <!-- Actions -->
            <div class="p-8 border-t bg-gray-50 rounded-b-2xl">
                <div class="flex gap-4 justify-center flex-wrap">
                    <button class="px-8 py-4 bg-purple-600 text-white rounded-full hover:bg-purple-700 transition font-semibold practice-word"
                            data-word="${escapedWordKey}">
                        <iconify-icon icon="lucide:target"></iconify-icon> Practice This Word
                    </button>
                    <button class="px-8 py-4 bg-green-700 text-white rounded-full hover:bg-green-800 transition font-semibold translate-word"
                            data-text="${displayEntry.pidgin}">
                        <iconify-icon icon="lucide:rotate-cw"></iconify-icon> Use in Translator
                    </button>
                    <button class="px-8 py-4 bg-gray-500 text-white rounded-full hover:bg-gray-600 transition font-semibold close-btn">
                        ✓ Got It!
                    </button>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(modal);

    // Event handlers
    const closeBtn = modal.querySelector('.close-modal');
    const gotItBtn = modal.querySelector('.close-btn');
    const speakWordBtn = modal.querySelector('.speak-word');
    const speakExampleBtn = modal.querySelector('.speak-example');
    const practiceBtn = modal.querySelector('.practice-word');
    const translateBtn = modal.querySelector('.translate-word');
    const favBtn = modal.querySelector('.modal-fav-btn');

    // Close modal
    [closeBtn, gotItBtn].forEach(btn => {
        btn.addEventListener('click', () => document.body.removeChild(modal));
    });

    modal.addEventListener('click', (e) => {
        if (e.target === modal) document.body.removeChild(modal);
    });

    // Favorite action
    favBtn.addEventListener('click', () => {
        const isAdded = window.favoritesManager.toggleFavorite(wordKey);
        const icon = favBtn.querySelector('iconify-icon') || favBtn.querySelector('i');
        
        if (isAdded) {
            if (icon) {
                icon.setAttribute('icon', 'lucide:heart');
                icon.className = 'text-red-400 fill-red-400 text-2xl animate-bounce-subtle';
            }
            favBtn.title = 'Remove from My Words';
        } else {
            if (icon) {
                icon.setAttribute('icon', 'lucide:heart');
                icon.className = 'text-white text-2xl';
            }
            favBtn.title = 'Save to My Words';
        }

        // Also update the card in the background if it exists
        const cardFavBtn = document.querySelector(`.dict-fav-btn[data-word="${wordKey}"]`);
        if (cardFavBtn) {
            const cardIcon = cardFavBtn.querySelector('iconify-icon') || cardFavBtn.querySelector('i');
            if (isAdded) {
                if (cardIcon) {
                    cardIcon.setAttribute('icon', 'lucide:heart');
                    cardIcon.className = 'text-red-500 fill-red-500 text-lg';
                }
                cardFavBtn.title = 'Remove from My Words';
            } else {
                if (cardIcon) {
                    cardIcon.setAttribute('icon', 'lucide:heart');
                    cardIcon.className = 'text-gray-400 text-lg';
                }
                cardFavBtn.title = 'Save to My Words';
            }
        }
    });

    // Audio actions. Each button is only there when the entry has a pronunciation or an example.
    speakWordBtn?.addEventListener('click', () => speakText(entry.pidgin));
    speakExampleBtn?.addEventListener('click', () => speakText(spokenExample));

    // Practice action
    practiceBtn.addEventListener('click', () => {
        document.body.removeChild(modal);
        startWordPractice(wordKey);
    });

    // Translate action
    translateBtn.addEventListener('click', () => {
        window.location.href = `index.html#translator?word=${encodeURIComponent(entry.pidgin)}`;
    });
}

// Start word practice
function startWordPractice(wordKey) {
    // Use the new interactive practice system
    if (window.practiceSession) {
        window.practiceSession.start(wordKey, 'flashcard');
    } else {
        // Fallback to old system if practice session not loaded
        console.error('Practice session not available');

        // Get entry from enhanced data system
        let entry = null;
        if (pidginDictionary.isNewSystem) {
            entry = pidginDictionary.dataLoader.getById(wordKey);
        }

        if (!entry) return;

        const pidgin = entry.pidgin;
        const english = Array.isArray(entry.english) ? entry.english.join(', ') : entry.english;
        const example = Array.isArray(entry.examples) ? entry.examples[0] : entry.example || '';

        alert(`🎯 Practice Session Starting!

Word: ${pidgin}
Meaning: ${english}

Try using "${pidgin}" in a sentence!
${example ? `Example: "${example}"` : ''}

Practice speaking it out loud and use it in conversation today! 🌺`);
    }
}

// Update search statistics
function updateSearchStats(count, searchTerm = '', category = '') {
    // Keep the search in the address bar, so Back from a word page returns to the results
    const url = new URL(window.location.href);
    ['q', 'search', 'category'].forEach(key => url.searchParams.delete(key));
    if (searchTerm) url.searchParams.set('q', searchTerm);
    if (url.href !== window.location.href) history.replaceState(history.state, '', url);

    const statsEl = document.getElementById('search-results-count');
    if (!statsEl) return;

    let message = '';
    if (searchTerm) {
        message = `Found ${count} result${count !== 1 ? 's' : ''} for "${searchTerm}"`;
    } else if (category) {
        message = `Showing ${count} word${count !== 1 ? 's' : ''} in ${category}`;
    } else {
        message = `Showing all ${count} dictionary entries`;
    }

    statsEl.textContent = message;
}

// Load initial entries
function loadInitialEntries() {
    // No delay needed - dictionary is already loaded
    const allEntries = pidginDictionary.getByCategory('all');
    displayResults(allEntries);
    updateSearchStats(allEntries.length);
}

// Back to top functionality
function setupBackToTop() {
    const backToTopBtn = document.getElementById('back-to-top');

    if (backToTopBtn) {
        window.addEventListener('scroll', () => {
            if (window.pageYOffset > 300) {
                backToTopBtn.style.opacity = '1';
                backToTopBtn.style.pointerEvents = 'auto';
            } else {
                backToTopBtn.style.opacity = '0';
                backToTopBtn.style.pointerEvents = 'none';
            }
        });

        backToTopBtn.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }
}

// Utility: Debounce function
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

// Mobile menu functionality is handled by the shared navigation component
// (src/components/shared/navigation.html) - do not duplicate here

// Enhanced text-to-speech functionality (reuse from main.js)
function speakText(text, options = {}) {
    if (typeof pidginSpeech !== 'undefined') {
        // Use the enhanced Pidgin speech synthesizer (handles all fallbacks internally)
        pidginSpeech.speak(text, options).catch(err => {
            console.error('All speech methods failed:', err);
            alert('Sorry, speech synthesis is not available right now.');
        });
    } else if (typeof window !== 'undefined' && window.speechSynthesis && window.SpeechSynthesisUtterance) {
        // Basic fallback only if pidginSpeech is not available
        const utterance = new window.SpeechSynthesisUtterance(text);
        utterance.rate = 0.9;
        window.speechSynthesis.speak(utterance);
    }
}

// Helper function to escape HTML entities to prevent XSS
function escapeHtml(text) {
    if (!text) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Responsive placeholder for search input
function setupResponsivePlaceholder() {
    const searchInput = document.getElementById('dictionary-search');
    if (!searchInput) return;

    function updatePlaceholder() {
        // Check if screen is mobile (< 640px, Tailwind's sm breakpoint)
        if (window.innerWidth < 640) {
            searchInput.placeholder = 'Search pidgin or English...';
        } else {
            searchInput.placeholder = 'Search for any pidgin word or English meaning...';
        }
    }

    // Set initial placeholder
    updatePlaceholder();

    // Update on resize
    window.addEventListener('resize', updatePlaceholder);
}