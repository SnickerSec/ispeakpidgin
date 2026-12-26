const express = require('express');
const { query, param, body, validationResult } = require('express-validator');
const { searchEntries } = require('../services/dictionary-search');
const { embedTexts } = require('../services/gemini');
const { isFamilyFriendly } = require('../services/family-friendly');

// gemini-embedding-001 similarities are compressed: on 2026-10-02 real matches scored
// 0.64-0.69 (grandma → tūtū, family → ʻohana) and nonsense 0.57-0.62 (xyzzy → gecko).
const SEMANTIC_MATCH_THRESHOLD = 0.63;
const SEMANTIC_MAX_RESULTS = 5;

const TRAILING_FRAGMENT_WORDS = new Set(['a', 'an', 'the', 'my', 'your', 'our', 'his', 'her', 'to', 'of', 'in', 'for', 'and', 'or']);

function isLoggableSearchGap(rawTerm) {
    const cleaned = String(rawTerm || '').trim().toLowerCase();
    if (cleaned.length < 2 || cleaned.length > 60) return false;
    // Reject pure numbers or strings with digits (e.g. "544", "123")
    if (/\d/.test(cleaned)) return false;
    // Require at least 2 letters (including Hawaiian diacritics)
    const lettersOnly = cleaned.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
    if (lettersOnly.length < 2) return false;
    // Reject long multi-word sentences (> 4 words) or unfinished sentence fragments ("i need my")
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length > 4) return false;
    if (words.length >= 2 && TRAILING_FRAGMENT_WORDS.has(words[words.length - 1])) return false;
    return true;
}

/**
 * Dictionary Routes
 * @param {object} supabase - Supabase client
 * @param {object} dictionaryLimiter - Rate limiter for dictionary endpoints
 */
module.exports = function(supabase, dictionaryLimiter, dictionaryCache, semanticSearchLimiter) {
    const router = express.Router();

    // Helper to handle validation errors
    const validate = (req, res, next) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }
        next();
    };

    // Load every entry from Supabase into dictionaryCache
    async function fetchDictionary() {
        const { data, error, count } = await supabase
            .from('dictionary_entries')
            .select('*', { count: 'exact' })
            .order('pidgin', { ascending: true })
            .limit(1000);

        if (error) throw new Error(error.message);

        const categoryCounts = data.reduce((acc, item) => {
            const cat = item.category || 'uncategorized';
            acc[cat] = (acc[cat] || 0) + 1;
            return acc;
        }, {});

        dictionaryCache.data = {
            entries: data,
            stats: {
                totalEntries: count || data.length,
                byCategory: categoryCounts,
                lastUpdated: new Date().toISOString()
            }
        };
        dictionaryCache.timestamp = Date.now();
        return dictionaryCache.data;
    }

    function isCacheFresh() {
        return dictionaryCache.data && (Date.now() - dictionaryCache.timestamp) < dictionaryCache.ttl;
    }

    // Cached entries for in-memory search (799 rows; avoids ilike, which cannot see
    // past kahakō/ʻokina and errors on the text[] english column)
    async function getDictionaryEntries() {
        if (isCacheFresh()) return dictionaryCache.data.entries;
        return (await fetchDictionary()).entries;
    }

    // Pre-warm dictionary cache
    async function prewarmDictionaryCache() {
        try {
            const { entries } = await fetchDictionary();
            console.log(`✅ Pre-warmed dictionary cache with ${entries.length} entries`);
        } catch (err) {
            console.error('❌ Failed to pre-warm dictionary cache:', err.message);
        }
    }

    // Initialize cache
    prewarmDictionaryCache();

    // GET /api/dictionary/all - Get ALL dictionary entries in single request
    router.get('/all', dictionaryLimiter, async (req, res) => {
        try {
            if (isCacheFresh()) {
                res.set('X-Cache', 'HIT');
                res.set('Cache-Control', 'public, max-age=300');
                return res.json(dictionaryCache.data);
            }

            let response;
            try {
                response = await fetchDictionary();
            } catch (err) {
                console.error('Supabase bulk query error:', err.message);
                return res.status(500).json({ error: 'Database query failed' });
            }

            res.set('X-Cache', 'MISS');
            res.set('Cache-Control', 'public, max-age=300');
            res.json(response);
        } catch (error) {
            console.error('Dictionary bulk API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // GET /api/dictionary - Get all dictionary entries with pagination
    router.get('/', dictionaryLimiter, async (req, res) => {
        try {
            const ALLOWED_SORT_FIELDS = ['pidgin', 'english', 'difficulty', 'category'];
            const MAX_LIMIT = 300; // Increased to accommodate game requests

            const page = Math.max(parseInt(req.query.page) || 1, 1);
            const limit = Math.min(Math.max(parseInt(req.query.limit) || 50, 1), MAX_LIMIT);
            const category = req.query.category;
            const difficulty = req.query.difficulty;
            const sort = ALLOWED_SORT_FIELDS.includes(req.query.sort) ? req.query.sort : 'pidgin';
            const order = req.query.order;
            const isRandom = req.query.random === 'true';

            // If random and we have cached data, use it for faster response
            if (isRandom && dictionaryCache.data && !category && !difficulty) {
                const shuffled = [...dictionaryCache.data.entries].sort(() => Math.random() - 0.5);
                return res.json({
                    entries: shuffled.slice(0, limit),
                    pagination: {
                        page: 1,
                        limit,
                        total: dictionaryCache.data.entries.length,
                        totalPages: 1
                    }
                });
            }

            const offset = (page - 1) * limit;
            const validOrders = ['asc', 'desc'];
            const sortOrder = validOrders.includes(order) ? order === 'asc' : true;

            let query = supabase
                .from('dictionary_entries')
                .select('*', { count: 'exact' });

            if (category) query = query.eq('category', category);
            if (difficulty) query = query.eq('difficulty', difficulty);

            if (isRandom) {
                // If random but filtered, we still need to fetch and shuffle
                // We'll fetch a larger set and shuffle a subset
                const { data, error, count } = await query.limit(500);
                if (error) {
                    console.error('Supabase random query error:', error);
                    return res.status(500).json({ error: 'Database query failed' });
                }
                
                const shuffled = data.sort(() => Math.random() - 0.5);
                return res.json({
                    entries: shuffled.slice(0, limit),
                    pagination: {
                        page: 1,
                        limit,
                        total: count,
                        totalPages: 1
                    }
                });
            }

            query = query
                .order(sort, { ascending: sortOrder })
                .range(offset, offset + limit - 1);

            const { data, error, count } = await query;

            if (error) {
                console.error('Supabase query error:', error);
                return res.status(500).json({ error: 'Database query failed' });
            }

            res.json({
                entries: data,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total: count,
                    totalPages: Math.ceil(count / parseInt(limit))
                }
            });
        } catch (error) {
            console.error('Dictionary API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // GET /api/dictionary/daily - Get a consistent word of the day
    router.get('/daily', dictionaryLimiter, async (req, res) => {
        try {
            // Get all entries (ideally from cache)
            let entries = [];
            if (dictionaryCache.data) {
                entries = dictionaryCache.data.entries;
            } else {
                const { data, error } = await supabase
                    .from('dictionary_entries')
                    .select('*')
                    .order('pidgin', { ascending: true });
                if (error) throw error;
                entries = data || [];
            }

            // The homepage features this word, so never pick a vulgar one
            entries = entries.filter(isFamilyFriendly);

            if (entries.length === 0) {
                return res.status(404).json({ error: 'No dictionary entries found' });
            }

            // Use the date to select a consistent word
            const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Honolulu' });
            const seedDate = new Date(today);
            const startOfYear = new Date(seedDate.getFullYear(), 0, 0);
            const diff = seedDate - startOfYear;
            const dayOfYear = Math.floor(diff / (1000 * 60 * 60 * 24));
            
            // Deterministic selection
            const index = dayOfYear % entries.length;
            const word = entries[index];

            res.json({
                word,
                date: today,
                dayOfYear
            });
        } catch (error) {
            console.error('Daily word API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // GET /api/dictionary/search - Full-text + Semantic search
    router.get('/search', semanticSearchLimiter || dictionaryLimiter, [
        query('q').trim().notEmpty().isLength({ min: 2, max: 100 }),
        query('limit').optional().isInt({ min: 1, max: 100 }).toInt()
    ], validate, async (req, res) => {
        try {
            const { q, limit = 20 } = req.query;

            let searchTerm = q.toLowerCase().replace(/[%_\\{},.()"']/g, '');
            
            // Map common search misspellings/variations
            if (searchTerm === 'kakua' || searchTerm === 'kakua kakua') {
                searchTerm = 'kokua';
            }
            
            const searchLimit = limit;

            // 1. Try traditional keyword search first
            let keywordResults;
            try {
                keywordResults = searchEntries(await getDictionaryEntries(), searchTerm, searchLimit);
            } catch (err) {
                console.error('Dictionary search error:', err.message);
                return res.status(500).json({ error: 'Search failed' });
            }

            let finalResults = [...keywordResults];
            let searchMethod = 'keyword';

            // 2. If results are thin, add Semantic Search (Gemini embeddings + pgvector, migration 016)
            const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
            if (finalResults.length < 5 && GEMINI_API_KEY) {
                try {
                    const [queryVector] = await embedTexts(GEMINI_API_KEY, [searchTerm], 'RETRIEVAL_QUERY');
                    const { data: semanticResults, error: semanticError } = await supabase
                        .rpc('match_dictionary_entries', {
                            query_embedding: `[${queryVector.join(',')}]`,
                            match_threshold: SEMANTIC_MATCH_THRESHOLD,
                            match_count: Math.min(searchLimit, SEMANTIC_MAX_RESULTS)
                        });

                    if (semanticError) throw new Error(semanticError.message);
                    if (semanticResults && semanticResults.length) {
                        searchMethod = 'hybrid';
                        // Merge results, removing duplicates by ID
                        const existingIds = new Set(finalResults.map(r => r.id));
                        semanticResults.forEach(res => {
                            if (!existingIds.has(res.id)) {
                                finalResults.push({ ...res, is_semantic: true });
                            }
                        });
                    }
                } catch (semanticErr) {
                    console.warn('Semantic search failed, falling back to keyword only:', semanticErr.message);
                }
            }

            // SEO Content Gap Logging: If no results, log this term to help grow the dictionary
            if (finalResults.length === 0 && searchTerm.length >= 3 && isLoggableSearchGap(searchTerm)) {
                try {
                    // Try to increment count if already exists, or insert new
                    const { data: existing } = await supabase
                        .from('search_gaps')
                        .select('id, count')
                        .eq('term', searchTerm)
                        .single();

                    if (existing) {
                        await supabase
                            .from('search_gaps')
                            .update({ 
                                count: (existing.count || 1) + 1, 
                                last_searched_at: new Date() 
                            })
                            .eq('id', existing.id);
                    } else {
                        await supabase
                            .from('search_gaps')
                            .insert([{ term: searchTerm, count: 1 }]);
                    }
                } catch (logErr) {
                    // Fail silently for the user, just log to console
                    console.warn('Failed to log search gap:', logErr.message);
                }
            }

            res.json({
                query: q,
                results: finalResults,
                count: finalResults.length,
                method: searchMethod
            });
        } catch (error) {
            console.error('Search API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // POST /api/dictionary/search-gap - Log a search gap
    router.post('/search-gap', dictionaryLimiter, [
        body('term').trim().notEmpty().isLength({ min: 2, max: 100 })
    ], validate, async (req, res) => {
        try {
            const { term } = req.body;
            const searchTerm = term.toLowerCase().replace(/[%_\\{},.()"']/g, '');

            if (searchTerm.length < 2) {
                return res.status(400).json({ error: 'Search term too short' });
            }

            if (!isLoggableSearchGap(searchTerm)) {
                return res.json({ status: 'ignored', reason: 'noise_filtered' });
            }

            // If a search for it finds an entry (tutu → tūtū), it is not a gap
            if (searchEntries(await getDictionaryEntries(), searchTerm, 1).length > 0) {
                return res.json({ status: 'ignored', reason: 'exists_in_dictionary' });
            }

            // Check if already in search_gaps
            const { data: existing } = await supabase
                .from('search_gaps')
                .select('id, count')
                .eq('term', searchTerm)
                .single();

            if (existing) {
                const { error: updateError } = await supabase
                    .from('search_gaps')
                    // No status here: a gap an admin marked added/ignored stays closed
                    .update({
                        count: (existing.count || 1) + 1,
                        last_searched_at: new Date()
                    })
                    .eq('id', existing.id);

                if (updateError) throw updateError;
            } else {
                const { error: insertError } = await supabase
                    .from('search_gaps')
                    .insert([{ term: searchTerm, count: 1, status: 'pending' }]);

                if (insertError) throw insertError;
            }

            res.json({ status: 'logged', term: searchTerm });
        } catch (error) {
            console.error('Search gap logging API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // GET /api/dictionary/categories - Get all unique categories
    router.get('/categories', dictionaryLimiter, async (req, res) => {
        try {
            const { data, error } = await supabase
                .from('dictionary_entries')
                .select('category')
                .not('category', 'is', null);

            if (error) {
                console.error('Supabase categories error:', error);
                return res.status(500).json({ error: 'Failed to fetch categories' });
            }

            const categoryCounts = data.reduce((acc, item) => {
                if (item.category) {
                    acc[item.category] = (acc[item.category] || 0) + 1;
                }
                return acc;
            }, {});

            res.json({
                categories: Object.entries(categoryCounts).map(([name, count]) => ({
                    name,
                    count
                })).sort((a, b) => a.name.localeCompare(b.name))
            });
        } catch (error) {
            console.error('Categories API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // GET /api/dictionary/random - Get random entries
    router.get('/random', dictionaryLimiter, [
        query('count').optional().isInt({ min: 1, max: 20 }).toInt(),
        query('difficulty').optional().isIn(['beginner', 'intermediate', 'advanced'])
    ], validate, async (req, res) => {
        try {
            const { count = 5, difficulty } = req.query;
            const limit = count;

            let countQuery = supabase
                .from('dictionary_entries')
                .select('*', { count: 'exact', head: true });

            if (difficulty) countQuery = countQuery.eq('difficulty', difficulty);

            const { count: total } = await countQuery;
            const maxOffset = Math.max(0, total - limit);
            const randomOffset = Math.floor(Math.random() * maxOffset);

            let query = supabase
                .from('dictionary_entries')
                .select('*')
                .range(randomOffset, randomOffset + limit - 1);

            if (difficulty) query = query.eq('difficulty', difficulty);

            const { data, error } = await query;

            if (error) {
                console.error('Supabase random error:', error);
                return res.status(500).json({ error: 'Failed to fetch random entries' });
            }

            const shuffled = data.sort(() => Math.random() - 0.5);

            res.json({
                entries: shuffled,
                count: shuffled.length
            });
        } catch (error) {
            console.error('Random API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // GET /api/dictionary/stats - Get dictionary statistics
    router.get('/stats', dictionaryLimiter, async (req, res) => {
        try {
            const { count: totalCount } = await supabase
                .from('dictionary_entries')
                .select('*', { count: 'exact', head: true });

            const { data: difficultyData } = await supabase
                .from('dictionary_entries')
                .select('difficulty');

            const difficultyCounts = difficultyData.reduce((acc, item) => {
                const diff = item.difficulty || 'unspecified';
                acc[diff] = (acc[diff] || 0) + 1;
                return acc;
            }, {});

            const { data: categoryData } = await supabase
                .from('dictionary_entries')
                .select('category');

            const categoryCounts = categoryData.reduce((acc, item) => {
                const cat = item.category || 'uncategorized';
                acc[cat] = (acc[cat] || 0) + 1;
                return acc;
            }, {});

            res.json({
                totalEntries: totalCount,
                byDifficulty: difficultyCounts,
                byCategory: categoryCounts,
                lastUpdated: new Date().toISOString()
            });
        } catch (error) {
            console.error('Stats API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // GET /api/dictionary/word/:pidgin - Get entry by Pidgin word
    router.get('/word/:pidgin', dictionaryLimiter, [
        param('pidgin').trim().notEmpty().isLength({ max: 100 }).escape()
    ], validate, async (req, res) => {
        try {
            const { pidgin } = req.params;

            const { data, error } = await supabase
                .from('dictionary_entries')
                .select('*')
                .ilike('pidgin', pidgin)
                .limit(1)
                .single();

            if (error) {
                if (error.code === 'PGRST116') return res.status(404).json({ error: 'Word not found' });
                console.error('Supabase word lookup error:', error);
                return res.status(500).json({ error: 'Failed to fetch word' });
            }

            res.json(data);
        } catch (error) {
            console.error('Word lookup API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    // GET /api/dictionary/:id - Get single entry by ID
    router.get('/:id', dictionaryLimiter, [
        param('id').trim().notEmpty().isUUID()
    ], validate, async (req, res) => {
        try {
            const { id } = req.params;

            const { data, error } = await supabase
                .from('dictionary_entries')
                .select('*')
                .eq('id', id)
                .single();

            if (error) {
                if (error.code === 'PGRST116') return res.status(404).json({ error: 'Entry not found' });
                console.error('Supabase get error:', error);
                return res.status(500).json({ error: 'Failed to fetch entry' });
            }

            res.json(data);
        } catch (error) {
            console.error('Get entry API error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });

    return router;
};
