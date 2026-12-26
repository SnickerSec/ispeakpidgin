#!/usr/bin/env node

/**
 * Generate Individual Dictionary Entry Pages
 * Creates SEO-optimized pages for each dictionary entry
 * Uses shared utilities for consistent styling and data fetching
 */

const fs = require('fs');
const path = require('path');
const {
    createSlug,
    assignSlugs,
    escapeHtml,
    fetchFromSupabase,
    getNavAndFooter,
    getCommonHead,
    getGameLinksHtml,
    getQuickActionsHtml,
    getMiniQuizHtml,
    getGrammarTip,
    getCulturalFact,
    parallelForEach,
    SITE_URL,
    SITE_NAME,
    premiumPages,
    getPremiumPage
} = require('./shared-utils');
const { generateOgImage } = require('./og-image-generator');

// Output directories
const outputDir = path.join(__dirname, '../../public/word');
const ogOutputDir = path.join(__dirname, '../../public/assets/og/words');

// main() creates the output directories. Nothing runs at load time: tests import this
// module, and an empty public/word/ made run-all-tests --quick skip the build and audit 0 pages.

// True when `inner` (4+ letters) appears as whole words inside a longer `outer` headword.
function headwordContains(outer, inner) {
    const fold = t => ` ${String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim()} `;
    const o = fold(outer), i = fold(inner);
    return i.trim().length >= 4 && o.length > i.length && o.includes(i);
}

// Search snippets that answer the query instead of promising to. "Fosho Meaning: Definition,
// Examples & Audio" drew 3,651 impressions for "fosho meaning" at position 6 and 2 clicks
// (Search Console, 2026-09-22 → 10-09); the hand-written pau/shaka pages already lead with the answer.
const META_DESCRIPTION_MAX = 160;
const TITLE_MEANING_MAX = 30;

// Capitalized first words in dictionary_entries.english that are proper nouns, not sentence case
const PROPER_FIRST_WORD = /^(I|I'm|I'd|I'll|Hawaii|Hawaiian|Japanese|Portuguese|Filipino|Filipina|Korean|Korean-style|Chinese|Malay|Asian|Samoan|Tongan|Pacific|Puerto|Maui|Waikiki|Kona|Ko|Heineken|Merry)$/;

// Meanings as they read mid-sentence: "Dead" → "dead", but "I care" and "Maui is the best" keep their case.
function meaningForSentence(m) {
    const text = String(m || '').trim();
    if (PROPER_FIRST_WORD.test(text.split(/\s+/)[0])) return text;
    return text.charAt(0).toLowerCase() + text.slice(1);
}

// "a", "a or b", "a, b, or c"
function joinMeanings(meanings) {
    const quoted = meanings.map(m => `"${m}"`);
    if (quoted.length <= 2) return quoted.join(' or ');
    return `${quoted.slice(0, -1).join(', ')}, or ${quoted[quoted.length - 1]}`;
}

// A respelling worth showing: skip guides that only restate the headword ("bumbai" → "BUM-bye" stays).
function pronunciationHint(entry) {
    const fold = t => String(t || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
    const said = String(entry.pronunciation || '').trim();
    return said && fold(said) !== fold(entry.pidgin) ? said : '';
}

function answerFirstSnippet(entry, capitalizedWord) {
    const meanings = (Array.isArray(entry.english) ? entry.english : [entry.english])
        .filter(Boolean).map(meaningForSentence);
    const isHawaiian = entry.source_language === 'hawaiian';
    const said = pronunciationHint(entry);
    const subject = said ? `${capitalizedWord} (said "${said}")` : capitalizedWord;
    const first = meanings[0] || '';

    // Entries that define a spelling, not a meaning: "Phonetic spelling of 'auwe'"
    const spellingNote = /spelling of/i.test(first);
    const sentenceFor = n => spellingNote
        ? `${subject} is a ${first}.`
        : isHawaiian
            ? `${subject} means ${joinMeanings(meanings.slice(0, n))} in Hawaiian and Pidgin.`
            : `${subject} is Hawaiian Pidgin for ${joinMeanings(meanings.slice(0, n))}.`;

    const example = (entry.examples || [])
        .map(e => String(e).trim())
        .filter(e => e.length >= 12 && e.length <= 60)
        .sort((a, b) => a.length - b.length)
        .map(e => /[.!?]$/.test(e) ? e : `${e}.`)[0];
    const close = 'Hear it said.';

    // Longest version that fits: 3 meanings + example, then fewer meanings, then no example.
    let description = '';
    for (const withExample of [true, false]) {
        for (let n = Math.min(3, meanings.length); n >= 1 && !description; n--) {
            const parts = [sentenceFor(n), withExample && example ? `"${example}"` : '', close].filter(Boolean);
            const candidate = parts.join(' ');
            if (candidate.length <= META_DESCRIPTION_MAX) description = candidate;
        }
        if (description) break;
    }
    if (!description) description = `${sentenceFor(1)} ${close}`;

    const language = isHawaiian ? 'Hawaiian' : 'Hawaiian Pidgin';
    const title = first && !spellingNote && first.length <= TITLE_MEANING_MAX
        ? `${capitalizedWord} Meaning: "${first}" in ${language} + Audio | ChokePidgin`
        : `${capitalizedWord} Meaning in ${language}: Examples & Audio | ChokePidgin`;

    return { title, description };
}

// Hybrid question + quoted-answer snippets for /word/ pages that already rank on page 1 but
// barely get clicks. The generic answer-first description gives the whole answer away in the
// SERP; the hybrid format (shipped on the /what-does-* pages 10-26 → 11-12) leads with the
// searcher's question, keeps a short answer, and adds a reason to click (origin, usage, audio).
// Search Console, 28d to 2026-11-20:
//   garut     "garut meaning" pos 1.7, 565 impr, 0.88% CTR
//   tantaran  /word/tantaran.html 1,160 impr, 1.64% CTR
//   k den     "k den" pos 4.5, 495 impr, 0.61% CTR
// Each one is registered in tools/seo/experiment-readout.js; judge per query, not site totals.
// Keep descriptions <= META_DESCRIPTION_MAX; tools/testing/test-word-snippets.js enforces it.
const SNIPPET_OVERRIDES = {
    'garut': {
        title: 'What Does "Garut" Mean? Hawaii Slang for "Flirty" (Ilocano Roots) | ChokePidgin',
        description: 'What does garut mean? In Hawaii Pidgin, garut (said "gah-ROOT") means flirty or boy-crazy, a tease that came from Ilocano. Hear it + real examples.'
    },
    'tantaran': {
        title: 'What Does "Tantaran" Mean? Hawaii Pidgin for "Show-Off" | ChokePidgin',
        description: 'What does tantaran mean? In Hawaii Pidgin, tantaran (said "tan-tah-RAHN") means a show-off. "He stay tantaran wit\' his new car." Hear it said.'
    },
    'k den': {
        title: 'What Does "K Den" Mean? Pidgin for "Okay Then" | ChokePidgin',
        description: 'What does k den mean? K den (said "kay-DEN") is Hawaii Pidgin for "okay then", how locals agree or say bye. "K den, see you latahs." Hear it said.'
    }
};

function wordSnippet(entry, capitalizedWord) {
    const key = String(entry.pidgin || '').trim().toLowerCase();
    return SNIPPET_OVERRIDES[key] || answerFirstSnippet(entry, capitalizedWord);
}

// Helper: Find related terms (same category or similar tags)
function findRelatedTerms(entry, allEntries, limit = 6) {
    const related = allEntries
        .filter(e => e.id !== entry.id)
        .map(e => {
            let score = 0;
            // Same category
            if (e.category === entry.category) score += 3;
            // Shared tags
            const entryTags = entry.tags || [];
            const eTags = e.tags || [];
            const sharedTags = entryTags.filter(t => eTags.includes(t));
            score += sharedTags.length;
            // Same difficulty
            if (e.difficulty === entry.difficulty) score += 1;
            // One headword inside the other (mauka ↔ mauka makai): the strongest link there is
            if (headwordContains(entry.pidgin, e.pidgin) || headwordContains(e.pidgin, entry.pidgin)) score += 10;
            return { entry: e, score };
        })
        .filter(r => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(r => r.entry);

    return related;
}

// Generate HTML template for entry page
function generateEntryPage(entry, relatedTerms, navigation, footer) {
    const slug = createSlug(entry.pidgin);
    const englishArray = Array.isArray(entry.english) ? entry.english : [entry.english];
    const englishMeanings = englishArray.join(', ');
    const primaryMeaning = englishArray[0] || '';

    // Check if this word has a premium landing page
    const premiumPage = getPremiumPage(entry.pidgin);
    const premiumLink = premiumPage ? `${SITE_URL}/${premiumPage}` : null;

    // Title keeps the exact "X meaning" match; title and description both lead with the answer
    const capitalizedWord = entry.pidgin.charAt(0).toUpperCase() + entry.pidgin.slice(1);
    const { title: pageTitle, description: metaDescription } = wordSnippet(entry, capitalizedWord);

    const canonicalUrl = premiumLink || `${SITE_URL}/word/${slug}.html`;
    const ogImage = `${SITE_URL}/assets/og/words/${slug}.webp`;

    // Common head content
    const headContent = getCommonHead({
        title: pageTitle,
        metaDescription,
        keywords: `${entry.pidgin} meaning, ${entry.pidgin} hawaiian pidgin, what does ${entry.pidgin} mean, hawaiian slang, ${englishMeanings}, hawaii creole english`,
        canonicalUrl,
        ogType: 'article',
        ogTitle: `${capitalizedWord} Meaning & Pronunciation | Hawaiian Pidgin Dictionary`,
        ogDescription: metaDescription,
        ogImage
    });

    // Create schema markup
    const schema = {
        "@context": "https://schema.org",
        "@type": "DefinedTerm",
        "name": entry.pidgin,
        // haw = ʻŌlelo Hawaiʻi, hwc = Hawaiʻi Creole English (Pidgin)
        "inLanguage": entry.source_language === 'hawaiian' ? 'haw' : 'hwc',
        "description": escapeHtml(entry.usage || `Meaning of ${entry.pidgin}: ${englishMeanings}`),
        "inDefinedTermSet": {
            "@type": "DefinedTermSet",
            "name": "Hawaiian Pidgin English Dictionary",
            "url": `${SITE_URL}/dictionary.html`
        },
        "termCode": entry.id
    };

    if (entry.pronunciation) {
        schema.pronunciation = escapeHtml(entry.pronunciation);
    }

    // Create FAQ schema for rich snippets
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": `What does the Hawaiian Pidgin word "${escapeHtml(entry.pidgin)}" mean?`,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": `In Hawaiian Pidgin, "${escapeHtml(entry.pidgin)}" means "${escapeHtml(primaryMeaning)}".${entry.usage ? ' It is commonly used to mean ' + escapeHtml(entry.usage) + '.' : ''}`
                }
            },
            {
                "@type": "Question",
                "name": `How do you say "${escapeHtml(primaryMeaning)}" in Hawaiian Pidgin?`,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": `One of the most common ways to say "${escapeHtml(primaryMeaning)}" in Hawaiian Pidgin is "${escapeHtml(entry.pidgin)}".`
                }
            },
            {
                "@type": "Question",
                "name": `Is "${escapeHtml(entry.pidgin)}" a Hawaiian word or Pidgin?`,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": `${entry.origin ? `"${escapeHtml(entry.pidgin)}" has its origins in ${escapeHtml(entry.origin)}` : `"${escapeHtml(entry.pidgin)}"`} and is a key part of modern Hawaiian Pidgin English (Hawaii Creole English).`
                }
            }
        ]
    };

    // Breadcrumb schema
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            { "@type": "ListItem", "position": 1, "name": "Home", "item": `${SITE_URL}/` },
            { "@type": "ListItem", "position": 2, "name": "Dictionary", "item": `${SITE_URL}/dictionary.html` },
            { "@type": "ListItem", "position": 3, "name": entry.pidgin, "item": canonicalUrl }
        ]
    };

    // Build related terms HTML
    const relatedHtml = relatedTerms.length > 0 ? `
        <section class="mt-12 bg-white dark:bg-slate-800 rounded-2xl p-8 shadow-xl border border-gray-100 dark:border-slate-700">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-6 flex items-center gap-2">
                <iconify-icon icon="lucide:link"></iconify-icon> Related Pidgin Words
            </h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                ${relatedTerms.map(related => {
                    const relatedEnglish = Array.isArray(related.english) ? related.english : [related.english];
                    const relatedSlug = createSlug(related.pidgin);
                    const premiumPage = getPremiumPage(related.pidgin);
                    const href = premiumPage ? `/${premiumPage}` : `/word/${relatedSlug}.html`;
                    return `
                    <a href="${href}"
                       class="group bg-gradient-to-br from-gray-50 to-blue-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-5 hover:from-purple-50 hover:to-blue-100 dark:hover:from-slate-600 dark:hover:to-slate-700 transition-all duration-300 border border-gray-100 dark:border-slate-600 shadow-sm hover:shadow-md">
                        <h3 class="font-bold text-lg text-purple-700 dark:text-purple-300 group-hover:text-purple-900 dark:group-hover:text-purple-100 mb-1 transition-colors">${escapeHtml(related.pidgin)}</h3>
                        <p class="text-xs text-gray-600 dark:text-slate-300 line-clamp-2">${escapeHtml(relatedEnglish.join(', '))}</p>
                        <div class="mt-2 text-[10px] font-bold text-blue-500 dark:text-blue-400 uppercase tracking-wider flex items-center gap-1">
                            Learn More <iconify-icon icon="lucide:arrow-right" class="group-hover:translate-x-1 transition-transform"></iconify-icon>
                        </div>
                    </a>
                `}).join('')}
            </div>
        </section>
    ` : '';

    const examplesArray = Array.isArray(entry.examples) ? entry.examples : (entry.examples ? [entry.examples] : []);
    const jsEscapedWord = entry.pidgin.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const jsEscapedPrimaryMeaning = primaryMeaning.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const quickActionsHtml = getQuickActionsHtml(entry.pidgin);
    const gameLinksHtml = getGameLinksHtml();
    const miniQuizHtml = getMiniQuizHtml();

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
    ${headContent}

    <!-- Structured Data -->
    <script type="application/ld+json">
    ${JSON.stringify(schema, null, 2)}
    </script>

    <!-- FAQ Schema for Rich Snippets -->
    <script type="application/ld+json">
    ${JSON.stringify(faqSchema, null, 2)}
    </script>

    <!-- Breadcrumb Schema -->
    <script type="application/ld+json">
    ${JSON.stringify(breadcrumbSchema, null, 2)}
    </script>
</head>
<body class="min-h-screen bg-gray-50 dark:bg-slate-900 transition-colors duration-300">
    ${navigation}

    <!-- Back to Dictionary Button -->
    <div role="navigation" aria-label="Breadcrumb" class="bg-white dark:bg-slate-800 border-b dark:border-slate-700 transition-colors">
        <div class="container mx-auto px-4 py-4">
            <a href="/dictionary.html" class="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-full hover:from-purple-700 hover:to-blue-700 transition-all shadow-lg hover:shadow-xl font-semibold">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path>
                </svg>
                Back to Dictionary
            </a>
        </div>
    </div>

    <!-- Main Content -->
    <main class="container mx-auto px-4 py-8 max-w-4xl">
        ${premiumLink ? `
        <!-- Premium Landing Page Callout -->
        <div class="mb-8 bg-gradient-to-r from-orange-500 to-red-500 rounded-2xl p-1 shadow-lg">
            <div class="bg-white dark:bg-slate-800 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
                <div class="flex items-center gap-4">
                    <div class="text-4xl">📖</div>
                    <div>
                        <h2 class="text-xl font-bold text-gray-800 dark:text-white">Deep Dive: ${capitalizedWord}</h2>
                        <p class="text-gray-600 dark:text-slate-400">We have a complete cultural guide for this word!</p>
                    </div>
                </div>
                <a href="${premiumLink}" class="whitespace-nowrap px-6 py-3 bg-orange-500 text-white rounded-xl font-bold hover:bg-orange-600 transition-all shadow-md">
                    Read Full Guide <iconify-icon icon="lucide:arrow-right"></iconify-icon>
                </a>
            </div>
        </div>
        ` : ''}

        <!-- Word Header -->
        <div class="bg-gradient-to-br from-blue-100 via-purple-100 to-pink-100 dark:from-indigo-900 dark:via-slate-900 dark:to-purple-900 rounded-3xl p-8 mb-8 shadow-2xl border-2 border-purple-200 dark:border-indigo-500/30">
            <h1 class="text-4xl md:text-5xl font-bold text-gray-800 dark:text-white mb-2">${escapeHtml(entry.pidgin)}</h1>
            <p class="text-xl text-gray-600 dark:text-slate-300 mb-4">Meaning: <span class="font-semibold text-purple-700 dark:text-purple-400">${escapeHtml(primaryMeaning)}</span></p>

            ${entry.pronunciation ? `
            <div class="mb-4">
                <span class="inline-block bg-white/80 dark:bg-white/10 rounded-full px-6 py-2 text-lg text-gray-700 dark:text-slate-200 border border-transparent dark:border-white/10">
                    <iconify-icon icon="lucide:megaphone"></iconify-icon> <strong>Pronunciation:</strong> ${escapeHtml(entry.pronunciation)}
                </span>
            </div>
            ` : ''}

            <div class="mb-4 flex flex-wrap items-center gap-2">
                <span class="bg-white/80 dark:bg-white/10 text-gray-800 dark:text-slate-100 rounded-full px-4 py-1 text-base font-semibold">
                    ${escapeHtml(entry.category || 'general')}
                </span>
                ${entry.difficulty ? `
                <span class="bg-white/80 dark:bg-white/10 text-gray-800 dark:text-slate-100 rounded-full px-4 py-1 text-base font-semibold">
                    ${escapeHtml(entry.difficulty)}
                </span>
                ` : ''}
                ${entry.source_language === 'hawaiian' ? `
                <a href="/pidgin-vs-hawaiian.html" class="olelo-badge" title="From ʻŌlelo Hawaiʻi, the Hawaiian language. Pidgin speakers use it, but it is not a Pidgin word.">ʻŌlelo Hawaiʻi &middot; Pidgin vs. Hawaiian &rarr;</a>
                ` : ''}
            </div>

            <div class="flex flex-wrap gap-4">
                <button id="speak-word" class="bg-gradient-to-r from-blue-500 to-teal-500 text-white px-8 py-3 rounded-full hover:scale-105 transition-transform font-bold shadow-lg">
                    <iconify-icon icon="lucide:volume-2"></iconify-icon> Hear Pronunciation
                </button>
                <button id="download-audio" class="bg-gradient-to-r from-purple-500 to-blue-500 text-white px-8 py-3 rounded-full hover:scale-105 transition-transform font-bold shadow-lg">
                    <iconify-icon icon="lucide:download"></iconify-icon> Download MP3
                </button>
                <button id="fav-word" class="bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 px-8 py-3 rounded-full hover:bg-red-50 dark:hover:bg-red-900/20 transition-all font-bold shadow-lg border-2 border-transparent hover:border-red-200 dark:hover:border-red-800/50 flex items-center gap-2">
                    <iconify-icon icon="lucide:heart" class="text-red-500"></iconify-icon> <span id="fav-text">Save to My Words</span>
                </button>
                <button id="share-image-btn" class="bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 px-8 py-3 rounded-full hover:bg-purple-50 dark:hover:bg-purple-900/20 transition-all font-bold shadow-lg border-2 border-transparent hover:border-purple-200 dark:hover:border-purple-800/50 flex items-center gap-2">
                    <iconify-icon icon="lucide:camera" class="text-purple-600"></iconify-icon> Share as Image
                </button>
            </div>
        </div>

        <!-- Meaning Section -->
        <section class="bg-white dark:bg-slate-800 rounded-2xl p-8 mb-8 shadow-xl border border-gray-100 dark:border-slate-700">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-4"><iconify-icon icon="lucide:book-open"></iconify-icon> Meaning</h2>
            <div class="space-y-3">
                ${englishArray.map(meaning => `
                    <div class="flex items-start">
                        <span class="text-green-500 mr-2 text-xl">&bull;</span>
                        <span class="text-xl text-gray-700 dark:text-slate-200">${escapeHtml(meaning)}</span>
                    </div>
                `).join('')}
            </div>

            ${entry.usage ? `
            <div class="mt-6 bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border-l-4 border-blue-500">
                <p class="text-gray-700 dark:text-slate-300"><strong>Usage:</strong> ${escapeHtml(entry.usage)}</p>
            </div>
            ` : ''}
        </section>

        <!-- Mini Quiz for Engagement -->
        ${miniQuizHtml}

        <!-- Examples Section -->
        ${examplesArray.length > 0 ? `
        <section class="bg-white dark:bg-slate-800 rounded-2xl p-8 mb-8 shadow-xl border border-gray-100 dark:border-slate-700">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-4"><iconify-icon icon="lucide:message-square"></iconify-icon> Examples</h2>
            <div class="space-y-4">
                ${examplesArray.map(example => `
                    <div class="bg-gradient-to-r from-green-50 to-blue-50 dark:from-slate-700 dark:to-slate-800 rounded-lg p-4 border-l-4 border-green-500">
                        <p class="text-lg text-gray-800 dark:text-slate-200 italic">"${escapeHtml(example)}"</p>
                    </div>
                `).join('')}
            </div>
        </section>
        ` : ''}

        <!-- Origin & Cultural Context -->
        ${entry.origin ? `
        <section class="bg-white dark:bg-slate-800 rounded-2xl p-8 mb-8 shadow-xl border border-gray-100 dark:border-slate-700">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-4"><iconify-icon icon="lucide:flower-2"></iconify-icon> Origin & Cultural Context</h2>
            <div class="bg-gradient-to-r from-orange-50 to-pink-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-6">
                <p class="text-lg text-gray-700 dark:text-slate-200 mb-2">
                    <strong>Origin:</strong> ${escapeHtml(entry.origin)}
                </p>
                ${entry.cultural_notes ? `
                <p class="text-gray-700 dark:text-slate-300 mt-4">${escapeHtml(entry.cultural_notes)}</p>
                ` : ''}
            </div>
        </section>
        ` : ''}

        <!-- FAQ Section for Engagement -->
        <section class="bg-white dark:bg-slate-800 rounded-2xl p-8 mb-8 shadow-xl border border-gray-100 dark:border-slate-700">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-6"><iconify-icon icon="lucide:help-circle"></iconify-icon> Frequently Asked Questions</h2>
            <div class="space-y-4">
                <div class="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-5 border-l-4 border-blue-500">
                    <h3 class="font-bold text-lg text-gray-800 dark:text-white mb-2">What does "${escapeHtml(entry.pidgin)}" mean in Hawaiian Pidgin?</h3>
                    <p class="text-gray-700 dark:text-slate-300">"${escapeHtml(entry.pidgin)}" means "${escapeHtml(primaryMeaning)}" in Hawaiian Pidgin.${entry.usage ? ' ' + escapeHtml(entry.usage) + '.' : ''}</p>
                </div>
                <div class="bg-gradient-to-r from-green-50 to-teal-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-5 border-l-4 border-green-500">
                    <h3 class="font-bold text-lg text-gray-800 dark:text-white mb-2">How do you pronounce "${escapeHtml(entry.pidgin)}"?</h3>
                    <p class="text-gray-700 dark:text-slate-300">${entry.pronunciation ? `"${escapeHtml(entry.pidgin)}" is pronounced "${escapeHtml(entry.pronunciation)}". Click the "Hear Pronunciation" button above to listen!` : `"${escapeHtml(entry.pidgin)}" is pronounced phonetically as it appears. Click the "Hear Pronunciation" button above to listen!`}</p>
                </div>
                <div class="bg-gradient-to-r from-purple-50 to-pink-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-5 border-l-4 border-purple-500">
                    <h3 class="font-bold text-lg text-gray-800 dark:text-white mb-2">How do you use "${escapeHtml(entry.pidgin)}" in a sentence?</h3>
                    <p class="text-gray-700 dark:text-slate-300">${examplesArray.length > 0 ? `Example: "${escapeHtml(examplesArray[0])}"` : `"${escapeHtml(entry.pidgin)}" is commonly used in casual Hawaiian conversation.`}</p>
                </div>
            </div>
        </section>

        <!-- Quick Actions -->
        ${quickActionsHtml}

        ${relatedHtml}

        <!-- Educational Corner -->
        <section class="mt-8 bg-gradient-to-br from-blue-50 to-purple-50 dark:from-slate-800 dark:to-slate-900 rounded-2xl p-8 border border-blue-100 dark:border-slate-700 shadow-inner">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-6 flex items-center gap-2">
                <iconify-icon icon="lucide:graduation-cap"></iconify-icon> Pidgin & Local Culture Corner
            </h2>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div class="bg-white/60 dark:bg-slate-700/50 backdrop-blur-sm rounded-xl p-6 border border-white dark:border-slate-600">
                    <h3 class="text-sm font-bold text-blue-600 dark:text-blue-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                        <iconify-icon icon="lucide:languages"></iconify-icon> Pidgin Grammar Tip
                    </h3>
                    <p class="text-gray-700 dark:text-slate-200 leading-relaxed italic">
                        "${getGrammarTip()}"
                    </p>
                </div>
                <div class="bg-white/60 dark:bg-slate-700/50 backdrop-blur-sm rounded-xl p-6 border border-white dark:border-slate-600">
                    <h3 class="text-sm font-bold text-purple-600 dark:text-purple-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                        <iconify-icon icon="lucide:map-pin"></iconify-icon> Local Culture Fact
                    </h3>
                    <p class="text-gray-700 dark:text-slate-200 leading-relaxed italic">
                        "${getCulturalFact()}"
                    </p>
                </div>
            </div>
            <div class="mt-6 pt-6 border-t border-blue-100/50 dark:border-slate-700 text-center">
                <p class="text-xs text-gray-500 dark:text-slate-400">
                    Want to learn more? Try whole sentences in our <a href="/translator.html" class="text-blue-500 dark:text-blue-400 font-bold hover:underline">English to Pidgin translator</a>, check out our <a href="/learning-hub.html" class="text-blue-500 dark:text-blue-400 font-bold hover:underline">Learning Hub</a>, or <a href="/talk-story.html" class="text-purple-500 dark:text-purple-400 font-bold hover:underline">Talk Story with Kimo</a>!
                </p>
            </div>
        </section>

        <!-- Practice with Games -->
        ${getGameLinksHtml(entry.pidgin)}
    </main>

    ${footer}

    <script src="/js/components/supabase-api-loader.js"></script>
    <script src="/js/components/social-card-generator.js"></script>
    <script src="/js/components/mini-quiz.js"></script>
    <script src="/js/components/elevenlabs-speech.js"></script>
    <script src="/js/components/speech.js"></script>
    <script>
        // TTS button handler
        document.getElementById('speak-word')?.addEventListener('click', async () => {
            const text = "${jsEscapedWord}";
            if (window.pidginSpeech) {
                await window.pidginSpeech.speak(text);
            }
        });

        // Download button handler
        document.getElementById('download-audio')?.addEventListener('click', async () => {
            const text = "${jsEscapedWord}";
            const btn = document.getElementById('download-audio');
            if (!btn) return;
            const originalHtml = btn.innerHTML;
            try {
                btn.innerHTML = '<iconify-icon icon="lucide:loader-2" class="animate-spin"></iconify-icon> Downloading...';
                btn.disabled = true;

                const response = await fetch('/api/text-to-speech', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text: text, originalText: text })
                });
                if (!response.ok) throw new Error('TTS request failed: ' + response.status);
                const blob = await response.blob();
                if (!blob.size) throw new Error('Empty audio');
                const blobUrl = URL.createObjectURL(blob);

                const anchor = document.createElement('a');
                anchor.href = blobUrl;
                anchor.download = text.toLowerCase().replace(/\\s+/g, '-') + ".mp3";
                document.body.appendChild(anchor);
                anchor.click();
                document.body.removeChild(anchor);

                setTimeout(() => URL.revokeObjectURL(blobUrl), 100);
            } catch (e) {
                console.error('Audio download error:', e);
                alert('Aloha! Audio download is currently unavailable.');
            } finally {
                btn.innerHTML = originalHtml;
                btn.disabled = false;
            }
        });

        // Favorites toggle handler (runs once deferred favorites-manager.js initializes)
        (function initFav() {
            if (!window.favoritesManager && document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', initFav, { once: true });
                return;
            }
            const favBtn = document.getElementById('fav-word');
            const favIcon = favBtn?.querySelector('iconify-icon') || favBtn?.querySelector('i');
            const favText = document.getElementById('fav-text');
            const wordKey = "${entry.key || entry.id}";

            if (!favBtn || !window.favoritesManager) return;

            // Initial state
            if (window.favoritesManager.isFavorite(wordKey)) {
                if (favIcon) {
                    favIcon.setAttribute('icon', 'lucide:heart');
                    favIcon.className = 'text-red-500 fill-red-500';
                }
                favText.textContent = 'Saved to My Words';
                favBtn.classList.add('bg-red-50', 'border-red-200');
            }

            favBtn.addEventListener('click', () => {
                const isAdded = window.favoritesManager.toggleFavorite(wordKey);
                
                if (isAdded) {
                    if (favIcon) {
                        favIcon.setAttribute('icon', 'lucide:heart');
                        favIcon.className = 'text-red-500 fill-red-500 animate-bounce-subtle';
                    }
                    favText.textContent = 'Saved to My Words';
                    favBtn.classList.add('bg-red-50', 'border-red-200');
                } else {
                    if (favIcon) {
                        favIcon.setAttribute('icon', 'lucide:heart');
                        favIcon.className = 'text-red-500';
                    }
                    favText.textContent = 'Save to My Words';
                    favBtn.classList.remove('bg-red-50', 'border-red-200');
                }
            });
        })();

            // Social Share button handler
            document.getElementById('share-image-btn')?.addEventListener('click', async () => {
            const btn = document.getElementById('share-image-btn');
            const originalHtml = btn.innerHTML;
            btn.innerHTML = '<iconify-icon icon="lucide:loader-2" class="animate-spin"></iconify-icon> Generating...';
            btn.disabled = true;

            try {
                const dataUrl = await window.socialCardGenerator.generate({
                    title: "${jsEscapedWord}",
                    subtitle: "${jsEscapedPrimaryMeaning}",
                    category: "${entry.category || 'general'}"
                });
                window.socialCardGenerator.download(dataUrl, "chokepidgin-${slug}.png");
            } catch (e) {
                console.error('Share error:', e);
                alert('Aloha! Could not generate share image. Try again!');
            } finally {
                btn.innerHTML = originalHtml;
                btn.disabled = false;
            }
            });
            </script>
</body>
</html>`;

    return html;
}

// Generate lightweight redirect page for spelling variants
function generateVariantRedirectPage({ variant, canonicalHeadword, targetPath, canonicalUrl }) {
    const capitalizedVariant = variant.charAt(0).toUpperCase() + variant.slice(1);
    const capitalizedWord = canonicalHeadword.charAt(0).toUpperCase() + canonicalHeadword.slice(1);
    const pageTitle = `${capitalizedVariant} (${capitalizedWord}) Meaning: Definition & Pronunciation | ChokePidgin`;
    const metaDescription = `What does '${variant}' mean? '${variant}' is a spelling variant of '${canonicalHeadword}' in Hawaiian Pidgin. Discover the definition, examples, and pronunciation.`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(pageTitle)}</title>
    <meta name="description" content="${escapeHtml(metaDescription)}">
    <meta name="robots" content="noindex, follow">
    <link rel="canonical" href="${canonicalUrl}">
    <meta http-equiv="refresh" content="0; url=${targetPath}">
    <script>window.location.replace('${targetPath}');</script>
    <link rel="stylesheet" href="/css/tailwind.css">
</head>
<body class="bg-gray-50 flex items-center justify-center min-h-screen p-4 text-center">
    <div class="max-w-md bg-white p-8 rounded-2xl shadow-lg border border-gray-100">
        <h1 class="text-2xl font-bold text-gray-800 mb-2">${escapeHtml(capitalizedVariant)}</h1>
        <p class="text-gray-600 mb-4">Spelling variant of <strong class="text-purple-600">${escapeHtml(canonicalHeadword)}</strong></p>
        <p class="text-sm text-gray-500 mb-6">Redirecting to full definition and pronunciation...</p>
        <a href="${targetPath}" class="inline-block bg-purple-600 text-white font-medium px-6 py-2.5 rounded-xl hover:bg-purple-700 transition">
            View ${escapeHtml(canonicalHeadword)}
        </a>
    </div>
</body>
</html>`;
}

// Main execution
async function main() {
    console.log('🏗️  Generating individual dictionary entry pages...\n');

    try {
        // Ensure directories exist
        if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
        if (!fs.existsSync(ogOutputDir)) fs.mkdirSync(ogOutputDir, { recursive: true });

        // Fetch entries from Supabase
        console.log('🔄 Fetching dictionary entries from Supabase...');
        const entries = await fetchFromSupabase('dictionary_entries', '*', 'pidgin.asc');
        console.log(`✅ Fetched ${entries.length} entries from Supabase\n`);

        if (entries.length === 0) {
            throw new Error('No dictionary entries found in Supabase');
        }

        // Load shared navigation and footer templates
        const { navigation, footer } = getNavAndFooter();

        let generatedCount = 0;
        let skippedCount = 0;

        // Phase 1: assign slugs sequentially to preserve the deterministic
        // duplicate-suffix behavior (-2, -3, ...) without cross-worker races.
        const jobs = assignSlugs(entries);

        // Phase 2: OG rasterization + HTML write run with bounded concurrency.
        await parallelForEach(jobs, 8, async ({ entry, slug }) => {
            try {
                const relatedTerms = findRelatedTerms(entry, entries);

                await generateOgImage({
                    title: entry.pidgin,
                    subtitle: Array.isArray(entry.english) ? entry.english[0] : entry.english,
                    category: entry.category || 'general',
                    outputDir: ogOutputDir,
                    filename: `${slug}.webp`
                });

                const html = generateEntryPage(entry, relatedTerms, navigation, footer);
                fs.writeFileSync(path.join(outputDir, `${slug}.html`), html, 'utf8');

                generatedCount++;
                if (generatedCount % 50 === 0) {
                    console.log(`✅ Generated ${generatedCount} pages...`);
                }
            } catch (error) {
                console.error(`❌ Error generating page for "${entry.pidgin}":`, error.message);
                skippedCount++;
            }
        });

        // Phase 3: generate redirect stubs for spelling_variants so variant URLs never 404
        let variantCount = 0;
        const seenVariantSlugs = new Set();
        const headwordSlugs = new Set(jobs.map(j => j.slug));
        for (const { entry, slug } of jobs) {
            if (!Array.isArray(entry.spelling_variants) || entry.spelling_variants.length === 0) continue;

            const premiumPage = getPremiumPage(entry.pidgin);
            const targetPath = premiumPage ? `/${premiumPage}` : `/word/${slug}.html`;
            const canonicalUrl = premiumPage ? `${SITE_URL}/${premiumPage}` : `${SITE_URL}/word/${slug}.html`;

            for (const variant of entry.spelling_variants) {
                if (!variant || typeof variant !== 'string') continue;
                const trimmed = variant.trim();
                const variantSlug = createSlug(trimmed);
                if (!variantSlug) continue;

                // Never overwrite a canonical headword page or duplicate variant slug
                if (headwordSlugs.has(variantSlug) || seenVariantSlugs.has(variantSlug)) continue;
                seenVariantSlugs.add(variantSlug);

                try {
                    const redirectHtml = generateVariantRedirectPage({
                        variant: trimmed,
                        canonicalHeadword: entry.pidgin,
                        targetPath,
                        canonicalUrl
                    });
                    fs.writeFileSync(path.join(outputDir, `${variantSlug}.html`), redirectHtml, 'utf8');
                    variantCount++;
                } catch (err) {
                    console.error(`❌ Error writing variant redirect for "${variant}":`, err.message);
                }
            }
        }
        console.log(`📄 Generated: ${variantCount} spelling variant redirect pages`);

        console.log('\n✨ Generation complete!');
        console.log(`📄 Generated: ${generatedCount} pages`);
        console.log(`⚠️  Skipped: ${skippedCount} entries`);
        console.log(`📂 Output directory: ${outputDir}`);
        console.log(`\n🔗 Example URLs:`);
        console.log(`   - /word/aloha.html`);
        console.log(`   - /word/da-kine.html`);
        console.log(`   - /word/howzit.html`);

    } catch (error) {
        console.error('❌ Fatal error:', error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}

module.exports = { SNIPPET_OVERRIDES, META_DESCRIPTION_MAX, wordSnippet, answerFirstSnippet };
