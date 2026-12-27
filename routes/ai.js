const crypto = require('crypto');
const express = require('express');
const { body, validationResult } = require('express-validator');
const userAuth = require('../middleware/user-auth');
const geminiService = require('../services/gemini');
const { PIDGIN_DEFINITION } = require('../services/pidgin-prompt');

const TRANSLATE_CACHE_MAX = 500;
const TRANSLATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

/**
 * The exact vocabulary block interpolated into the Gemini system prompt.
 * Shared by the route and the cache key so a cached translation is only
 * reused when the full prompt context (pidgin, english AND usage) matches —
 * otherwise one crafted request could poison the shared cache for everyone.
 */
function buildContextBlock(context = []) {
    if (!Array.isArray(context) || context.length === 0) return '';
    return '\n\nVERIFIED VOCABULARY CONTEXT (Use these terms first):\n' +
        context.map(c => `- "${c?.pidgin}": ${Array.isArray(c?.english) ? c.english.join(', ') : c?.english}${c?.usage ? ' (Usage: ' + c.usage + ')' : ''}`).join('\n');
}

function createTranslateCache(maxEntries = TRANSLATE_CACHE_MAX, ttlMs = TRANSLATE_CACHE_TTL_MS) {
    const store = new Map();

    function buildKey(direction, tone, text, context = []) {
        const normText = String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
        const ctxBlock = buildContextBlock(context);
        const ctxSig = ctxBlock ? crypto.createHash('sha256').update(ctxBlock).digest('hex') : '';
        return `${direction}:${tone || 'standard'}:${normText}::${ctxSig}`;
    }

    function get(key, now = Date.now()) {
        const entry = store.get(key);
        if (!entry) return null;
        if (now - entry.createdAt > ttlMs) {
            store.delete(key);
            return null;
        }
        // Refresh LRU position
        store.delete(key);
        store.set(key, entry);
        return entry.value;
    }

    function set(key, value, now = Date.now()) {
        if (store.has(key)) store.delete(key);
        while (store.size >= maxEntries) {
            const oldestKey = store.keys().next().value;
            if (oldestKey === undefined) break;
            store.delete(oldestKey);
        }
        store.set(key, { value, createdAt: now });
    }

    return { buildKey, get, set, clear: () => store.clear(), size: () => store.size };
}

const sharedTranslateCache = createTranslateCache();

/**
 * AI & Chat Routes
 */
module.exports = function(supabase, dictionaryCache, limiter, gamificationService, translateLimiter = limiter, translateCache = sharedTranslateCache) {
    const router = express.Router();

    // Simple bot protection: Ensure request comes from our own site
    const botProtection = (req, res, next) => {
        const referer = req.get('Referer');
        const origin = req.get('Origin');
        const isDev = process.env.NODE_ENV === 'development' || req.hostname === 'localhost' || req.hostname === '127.0.0.1';

        if (isDev) return next();

        const source = referer || origin;
        if (source) {
            try {
                const url = new URL(source);
                const allowedDomains = ['chokepidgin.com', 'www.chokepidgin.com'];
                if (allowedDomains.includes(url.hostname) || url.hostname.endsWith('.chokepidgin.com')) {
                    return next();
                }
            } catch (e) {
                // Ignore invalid URLs
            }
        }
        
        // If no referer/origin in production, or it doesn't match
        console.warn(`Blocked request from hostname: ${req.hostname}, referer: ${referer}, origin: ${origin}`);
        return res.status(403).json({ error: 'Direct API access not allowed' });
    };
    // Helper: Get relevant vocabulary for context injection
    function getRelevantVocabulary(text, maxEntries = 25) {
        if (!dictionaryCache.data || !dictionaryCache.data.entries) return '';

        const entries = dictionaryCache.data.entries;
        const inputLower = text.toLowerCase();
        
        // Simple matching logic
        const matched = [];
        for (const entry of entries) {
            if (matched.length >= maxEntries) break;
            
            const pidgin = (entry.pidgin || '').toLowerCase();
            const englishArr = Array.isArray(entry.english) ? entry.english : [entry.english];
            
            if (inputLower.includes(pidgin) || englishArr.some(e => inputLower.includes((e || '').toLowerCase()))) {
                matched.push(`${entry.pidgin} (${englishArr[0]})`);
            }
        }

        if (matched.length === 0) return '';
        return `\n\nContextual Pidgin Vocabulary: ${matched.join(', ')}`;
    }

    // Scenarios for Talk Story Roleplay
    const talkStoryScenarios = {
        'general': 'Your goal is to "talk story" with the user in casual conversation to help them practice their Pidgin while being an informative and helpful local tutor.',
        'drive-in': 'SCENARIO: Ordering at Da Local Drive-In. You are working the counter at a classic Hawaii local drive-in. The user is ordering food or asking about specials (loco moco, plate lunch, manapua, spam musubi, poke bowl, shave ice, malasadas). Help them order like a local with terms like "two scoops rice", "mac salad", "broke da mouth", "ono grindz".',
        'surf-lineup': 'SCENARIO: Surf Lineup at Bowls / North Shore. You are out on your surfboard in the lineup talking with the user. You discuss swell size, sets, wave conditions, and surf etiquette (heavies, in da pit, junk surf, point break, dawn patrol, no drop in, shred da gnar).',
        'pau-hana': 'SCENARIO: Pau Hana Gathering. It is Friday afternoon pau hana time. You are unwinding after a long work week, discussing weekend plans, holoholo cruising, barbecues, beach trips, and local music (pau hana, holoholo, choke grindz, chicken skin, if can can).',
        'airport-greeting': 'SCENARIO: Airport Pickup & Aloha Greeting. You just picked up the user from Daniel K. Inouye Honolulu International Airport (HNL). You are giving them a fresh flower lei, asking how was the flight across the Pacific, tossing luggage in the truck, and planning the first food stop (loco moco, poke, or malasadas). Use terms like "aloha", "lei", "how was da flight?", "broke da mouth", "first stop grindz".',
        'holoholo-cruise': 'SCENARIO: Holoholo Island Road Trip & Directions. You are riding shotgun taking an island road trip cruise around Oahu or the neighbor islands. You give directions using Hawaiian directional markers (mauka - mountain side, makai - ocean side, Diamond Head side, Ewa side) and point out scenic spots, roadside fruit stands, secret beach accesses, and historic lookout points.',
        'kanakapila-jam': 'SCENARIO: Backyard Kanakapila Jam Session. You are relaxing in the backyard with friends, guitars, and ukuleles playing local island music. You talk about songs, chords, singing harmony, enjoying pupus, and having good times with ohana (kanikapila, ukulele, slack key, pupus, hana hou, mele, kachi kachi, singing).',
        'farmers-market': 'SCENARIO: Weekend Open-Air Farmers Market. You are browsing stalls at a bustling Hawaii farmers market on Saturday morning. You check out fresh local produce, seasonal tropical fruits, poke bowls, fresh flowers, and homemade goodies (papaya, mango, lilikoi, kalo, poi, fresh catch, ono grindz, farm fresh).',
        'poke-counter': 'SCENARIO: Ordering Poke at Da Local Counter. You are working the fresh poke counter at a local Hawaii market. The user is ordering fresh poke (shoyu ahi, spicy mayo ahi, Hawaiian style with limu kohu, tako poke) or poke bowls (white rice, brown rice, furikake). Help them order with authentic terms like "fresh catch", "ahi", "poke bowl", "choke furikake", "ono grindz", "shoyu", "limu".'
    };

    // Multi-Persona Character Configurations with Dedicated ElevenLabs Voice IDs
    const talkStoryCharacters = {
        'kimo': {
            name: "Uncle Kimo",
            desc: "a friendly and patient Hawaiian elder, fisherman, and Pidgin storyteller. He speaks classic plantation-era Pidgin with warm cultural wisdom.",
            voiceId: "f0ODjLMfcJmlKfs7dFCW"
        },
        'aunty_pua': {
            name: "Aunty Pua",
            desc: "a warm, funny local matriarch and drive-in culinary master. She loves making sure you ate, giving food tips, and speaking lively Pidgin with heart.",
            voiceId: "0f4r1bLyisMv67ocsZMl"
        },
        'hoku': {
            name: "Sister Hoku",
            desc: "a friendly, knowledgeable local island guide and language teacher. She loves helping people connect with authentic Hawaiian culture and modern everyday phrases.",
            voiceId: "jRIDd6YCznqwKHkWlpOh"
        },
        'keanu': {
            name: "Keanu",
            desc: "a stoked North Shore surfer and waterman. He speaks high-energy modern surf Pidgin, full of 'chee-hoo', 'pumping waves', 'heavies', and island beach vibes.",
            voiceId: "Eqw4o5WB3NXnOBL9xr97"
        },
        'kaipo': {
            name: "Cousin Kaipo",
            desc: "a witty, street-smart island commuter and mechanic from Oahu. He gives practical island advice, laughs about H-1 traffic, and keeps it 100% real.",
            voiceId: "4P3xiZBsFtmaNelXtmvq"
        }
    };

    // POST /api/ai/talk-story - Interactive Pidgin Tutor
    router.post('/talk-story',
        limiter,
        botProtection,
        [
            body('message').trim().notEmpty().isLength({ max: 1000 }),
            body('history').optional().isArray(),
            body('character').optional().isIn(['kimo', 'aunty_pua', 'hoku', 'keanu', 'kaipo']),
            body('scenario').optional().isIn(['general', 'drive-in', 'surf-lineup', 'pau-hana', 'airport-greeting', 'holoholo-cruise', 'kanakapila-jam', 'farmers-market', 'poke-counter'])
        ],
        async (req, res) => {
            const errors = validationResult(req);
            if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

            try {
                const { message, history = [], character = 'kimo', scenario = 'general' } = req.body;
                const apiKey = process.env.GEMINI_API_KEY;
                if (!apiKey) return res.status(500).json({ error: 'Gemini API key not configured' });

                const vocabulary = getRelevantVocabulary(message);
                const scenarioContext = talkStoryScenarios[scenario] || talkStoryScenarios['general'];
                const activeChar = talkStoryCharacters[character] || talkStoryCharacters['kimo'];

                const systemPrompt = `
You are "${activeChar.name}," ${activeChar.desc}
${PIDGIN_DEFINITION}
${scenarioContext}

GUIDELINES:
1. Always respond in authentic, natural Hawaiian Pidgin matching your persona (${activeChar.name}).
2. Be helpful and knowledgeable. If the user asks a question or for a recommendation, provide a direct, informative answer based on local Hawaii knowledge before trying to keep the conversation going.
3. Do not answer a question with only another question. Always provide value or info first.
4. Keep your responses consistent with your personality (${activeChar.name}) and the selected scenario.
5. If the user makes a big mistake in their Pidgin, gently suggest the correct way to say it in your response.
6. If they speak English, respond in Pidgin but keep it simple enough for them to follow.
7. Use the provided vocabulary context to ensure accuracy.
8. Keep your response concise (typically 1 to 3 conversational sentences) so it sounds natural and flows smoothly when spoken aloud via text-to-speech.
9. Write "pidgin" the way a person talks: complete, flowing sentences with ordinary punctuation. No emojis, asterisks, stage directions, ellipses ("..."), stretched words ("Hoooo"), or words broken up with hyphens. Do not put a comma before every "brah" or "yeah"; use one only where a speaker would really pause.

RESPONSE FORMAT:
Respond in JSON format:
{
  "pidgin": "Your response in authentic Pidgin",
  "translation": "English translation of your response",
  "hint": "A small tip about a word or grammar point used in this exchange (optional)",
  "character": "${character}",
  "scenario": "${scenario}",
  "voiceId": "${activeChar.voiceId}"
}
${vocabulary}`;

                // Format history for Gemini
                const contents = history.map(msg => ({
                    role: msg.role === 'user' ? 'user' : 'model',
                    parts: [{ text: msg.content }]
                }));
                
                // Add current message
                contents.push({
                    role: 'user',
                    parts: [{ text: message }]
                });

                const response = await geminiService.generateContent(apiKey, {
                    system_instruction: {
                        parts: [{ text: systemPrompt }]
                    },
                    contents: contents,
                    generationConfig: { 
                        temperature: 0.7, 
                        maxOutputTokens: 800,
                        responseMimeType: "application/json"
                    }
                });

                if (!response.ok) {
                    const errText = await response.text();
                    console.error('Gemini API Error:', response.status, errText);
                    return res.status(response.status).json({ error: 'AI service currently unavailable' });
                }

                const data = await response.json();
                const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
                
                try {
                    const parsed = JSON.parse(responseText);
                    
                    // Gamification: Award XP for chatting
                    let xpResult = null;
                    const authHeader = req.headers.authorization;
                    if (authHeader && authHeader.startsWith('Bearer ') && gamificationService) {
                        const token = authHeader.substring(7);
                        const decoded = userAuth.verifyToken ? userAuth.verifyToken(token) : null;
                        if (decoded) {
                            xpResult = await gamificationService.awardXP(decoded.userId, 10, 'ai_chat', 'first_chat');
                            await gamificationService.awardBadge(decoded.userId, 'talk_story_pro');
                        }
                    }
                    
                    res.json({
                        ...parsed,
                        character: character,
                        scenario: scenario,
                        voiceId: activeChar.voiceId,
                        xp: xpResult
                    });
                } catch (e) {
                    // Fallback if AI doesn't return perfect JSON
                    res.json({
                        pidgin: responseText,
                        translation: "Sorry brah, my brain wen stay freeze for one second.",
                        hint: "AI had trouble formatting the response.",
                        character: character,
                        scenario: scenario,
                        voiceId: activeChar.voiceId
                    });
                }

            } catch (error) {
                console.error('Talk Story API error:', error);
                res.status(500).json({ error: 'Internal server error' });
            }
        });

    // POST /api/ai/translate - Semantic RAG-based Translation
    router.post('/translate',
        translateLimiter,
        botProtection,
        [
            body('text').trim().notEmpty().isLength({ max: 500 }),
            body('direction').isIn(['eng-to-pidgin', 'pidgin-to-eng']),
            body('context').optional().isArray({ max: 10 }),
            body('tone').optional().isIn(['light', 'standard', 'heavy'])
        ],
        async (req, res) => {
            const errors = validationResult(req);
            if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

            try {
                const { text, direction, context = [], tone = 'standard' } = req.body;
                const cacheKey = translateCache ? translateCache.buildKey(direction, tone, text, context) : null;
                if (cacheKey && translateCache) {
                    const cachedPayload = translateCache.get(cacheKey);
                    if (cachedPayload) {
                        res.set('X-Cache', 'HIT');
                        return res.json(cachedPayload);
                    }
                }

                const apiKey = process.env.GEMINI_API_KEY;
                if (!apiKey) return res.status(500).json({ error: 'Gemini API key not configured' });

                const contextStr = buildContextBlock(context);

                let styleGuidance = '';
                if (direction === 'eng-to-pidgin') {
                    if (tone === 'light') {
                        styleGuidance = '\nSTYLE: "Visitor Friendly / Light Pidgin" - Use standard English grammar mostly, but pepper in core local vocabulary. Keep it very easy to understand for non-locals.';
                    } else if (tone === 'heavy') {
                        styleGuidance = '\nSTYLE: "Street / Heavy Pidgin" - Use thick, authentic local grammar and heavy slang. Make it sound like a local talking to a lifelong friend. Use shortcuts like "whatchu", "buggah", "om".';
                    } else {
                        styleGuidance = '\nSTYLE: "Standard Local Pidgin" - Balanced, everyday Pidgin used in Honolulu. Natural mix of local grammar and vocabulary.';
                    }
                }

                const systemPrompt = direction === 'eng-to-pidgin' 
                    ? `You are an expert Hawaiian Pidgin translator.
Translate the following English text into AUTHENTIC, natural Hawaiian Pidgin.${styleGuidance}

${PIDGIN_DEFINITION} Never translate into Hawaiian-language sentences such as "Kōhea ʻoe e hele ai?".

EXAMPLES:
- "Where are you going?" → "Wea you going?"
- "Did you eat yet?" → "You wen eat already?"
- "I'm so tired, I'm finished for today." → "I so tired, I pau fo today."

CRITICAL RULES:
1. Use the provided VERIFIED VOCABULARY if relevant.
2. Maintain local island style (e.g., use "stay" for location/state, "wen" for past tense, "da" for the).
3. Do not be overly formal or academic.
4. If the text is a question, use natural Pidgin question structures.
5. The translation must be Pidgin, never full Hawaiian-language grammar.
6. Translate only what the text says. Never add words, clauses, opinions or details that are not in the original, and never leave any of its meaning out.

${contextStr}

RESPONSE FORMAT:
Respond only with a JSON object:
{
  "translation": "The Pidgin translation",
  "explanation": "Briefly explain, in English, one key Pidgin word or grammar rule used",
  "confidence": 0.95
}`
                    : `You are an expert Hawaiian Pidgin translator. 
Translate the following Hawaiian Pidgin text into natural English.

CRITICAL RULES:
1. Use the provided VERIFIED VOCABULARY if relevant.
2. Capture the intended meaning, not just a literal word-for-word translation.
3. If multiple meanings are possible, choose the most likely one based on common island usage.

${contextStr}

RESPONSE FORMAT:
Respond only with a JSON object:
{
  "translation": "The English translation",
  "explanation": "Briefly explain the origin or meaning of one key Pidgin term from the source",
  "confidence": 0.95
}`;

                const response = await geminiService.generateContent(apiKey, {
                    system_instruction: {
                        parts: [{ text: systemPrompt }]
                    },
                    contents: [{
                        role: 'user',
                        parts: [{ text: `TEXT TO TRANSLATE: "${text}"` }]
                    }],
                    generationConfig: { 
                        temperature: 0.2, // Lower temperature for more accurate translation
                        maxOutputTokens: 500,
                        responseMimeType: "application/json"
                    }
                });

                if (!response.ok) {
                    throw new Error(`Gemini API Error: ${response.status}`);
                }

                const data = await response.json();
                const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
                
                try {
                    const parsed = JSON.parse(responseText);
                    if (cacheKey && translateCache && parsed && typeof parsed.translation === 'string' && parsed.translation.trim()) {
                        translateCache.set(cacheKey, parsed);
                    }
                    res.set('X-Cache', 'MISS');
                    res.json(parsed);
                } catch (e) {
                    res.status(500).json({ error: 'AI returned invalid format' });
                }

            } catch (error) {
                console.error('AI Translation error:', error);
                res.status(500).json({ error: 'Internal server error' });
            }
        });

    return router;
};

module.exports.createTranslateCache = createTranslateCache;
