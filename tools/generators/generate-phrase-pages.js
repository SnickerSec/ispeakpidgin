#!/usr/bin/env node

/**
 * Generate Individual Phrase Pages
 * Creates SEO-optimized pages for each phrase from Supabase
 * Uses shared utilities for consistent styling and data fetching
 */

const fs = require('fs');
const path = require('path');
const {
    createSlug,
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
const outputDir = path.join(__dirname, '../../public/phrase');
const ogOutputDir = path.join(__dirname, '../../public/assets/og/phrases');

// Create output directory
if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
}

/**
 * Find related phrases by category, tags, and difficulty
 * Scoring: same category +3, each shared tag +1, same difficulty +1
 */
function findRelatedPhrases(phrase, allPhrases, limit = 6) {
    const related = allPhrases
        .filter(p => p.id !== phrase.id)
        .map(p => {
            let score = 0;
            // Same category
            if (p.category === phrase.category) score += 3;
            // Shared tags
            const phraseTags = phrase.tags || [];
            const pTags = p.tags || [];
            const sharedTags = phraseTags.filter(t => pTags.includes(t));
            score += sharedTags.length;
            // Same difficulty
            if (p.difficulty === phrase.difficulty) score += 1;
            return { phrase: p, score };
        })
        .filter(r => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(r => r.phrase);

    return related;
}

/**
 * Internal Linker: Finds dictionary terms in a phrase and wraps them in links
 */
function internalLinker(text, dictionary) {
    if (!text || !dictionary || dictionary.length === 0) return text;
    
    let linkedText = text;
    const placeholders = [];
    
    // Sort dictionary by length descending to match longest terms first
    const sortedDict = [...dictionary].sort((a, b) => b.pidgin.length - a.pidgin.length);
    
    for (const term of sortedDict) {
        const pidgin = term.pidgin.toLowerCase();
        // Skip very short words to avoid over-linking common small words
        if (pidgin.length < 3) continue;
        
        // Escape special characters for regex
        const escapedPidgin = pidgin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        
        // Match whole word only, case insensitive
        const regex = new RegExp(`\\b(${escapedPidgin})\\b`, 'gi');
        
        // Replace matches with unique placeholders to avoid matching inside HTML
        let match;
        while ((match = regex.exec(linkedText)) !== null) {
            const start = match.index;
            const length = match[0].length;
            const fullMatch = match[0];
            
            // Check if we are already inside an existing placeholder
            const preceding = linkedText.substring(0, start);
            const placeholderOpenCount = (preceding.match(/__LINK_/g) || []).length;
            const placeholderCloseCount = (preceding.match(/__/g) || []).length / 2 - placeholderOpenCount;
            
            if (placeholderOpenCount > placeholderCloseCount) {
                // We're inside a placeholder, skip
                continue;
            }

            const slug = createSlug(pidgin);
            const placeholder = `__LINK_${placeholders.length}__`;
            const premiumPage = getPremiumPage(pidgin);
            const href = premiumPage ? `/${premiumPage}` : `/word/${slug}.html`;
            placeholders.push(`<a href="${href}" class="text-purple-600 hover:underline font-medium">${fullMatch}</a>`);
            
            linkedText = linkedText.substring(0, start) + placeholder + linkedText.substring(start + length);
            
            // Reset regex lastIndex because the string length changed
            regex.lastIndex = start + placeholder.length;
        }
    }
    
    // Restore placeholders
    for (let i = 0; i < placeholders.length; i++) {
        linkedText = linkedText.replace(`__LINK_${i}__`, placeholders[i]);
    }
    
    return linkedText;
}

/**
 * Generate HTML page for a single phrase
 */
function generatePhrasePage(phrase, relatedPhrases, navigation, footer, dictionary) {
    const slug = createSlug(phrase.pidgin);
    
    // Check if this phrase has a premium landing page
    const cleanedPidgin = phrase.pidgin.replace(/[!?.]$/, '');
    const premiumPage = getPremiumPage(cleanedPidgin);
    const premiumLink = premiumPage ? `${SITE_URL}/${premiumPage}` : null;
    
    // Apply internal linking to the phrase itself and notes
    const linkedPhrase = internalLinker(phrase.pidgin, dictionary);
    const linkedNotes = internalLinker(phrase.notes || '', dictionary);
    
    const escapedPhrase = escapeHtml(phrase.pidgin);
    const escapedEnglish = escapeHtml(phrase.english);
    const escapedCategory = escapeHtml(phrase.category || 'general');
    const escapedPronunciation = escapeHtml(phrase.pronunciation || '');
    const escapedNotes = escapeHtml(phrase.notes || '');
    const escapedDifficulty = escapeHtml(phrase.difficulty || '');

    const canonicalUrl = premiumLink || `${SITE_URL}/phrase/${slug}.html`;

    // Answer-first hybrid title & meta description (matching generate-entry-pages.js):
    // putting the English meaning directly in the SERP snippet answers "wassup brah" /
    // "bumbai you learn" queries instead of generic clickbait boilerplate.
    const rawPidgin = String(phrase.pidgin || '').trim();
    const rawEnglish = String(phrase.english || '').trim().replace(/[.]+$/, '');
    const rawPron = String(phrase.pronunciation || '').trim();
    const foldAlpha = t => String(t || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
    const saidHint = rawPron && foldAlpha(rawPron) !== foldAlpha(rawPidgin) ? ` (said "${rawPron}")` : '';
    const pageTitle = rawEnglish && rawEnglish.length <= 32
        ? `"${rawPidgin}" Meaning: "${rawEnglish}" in Hawaiian Pidgin + Audio | ${SITE_NAME}`
        : `"${rawPidgin}" Meaning in Hawaiian Pidgin: Translation & Audio | ${SITE_NAME}`;

    const baseSentence = rawEnglish
        ? `"${rawPidgin}"${saidHint} means "${rawEnglish}" in Hawaiian Pidgin.`
        : `"${rawPidgin}"${saidHint} is a Hawaiian Pidgin phrase.`;
    const trimmedNote = String(phrase.notes || '').trim().replace(/\s+/g, ' ');
    const cleanNote = trimmedNote && !/[.!?]$/.test(trimmedNote) ? `${trimmedNote}.` : trimmedNote;
    const closeCta = 'Hear how locals say it.';
    let metaDescription = `${baseSentence} ${closeCta}`;
    if (cleanNote && `${baseSentence} ${cleanNote} ${closeCta}`.length <= 160) {
        metaDescription = `${baseSentence} ${cleanNote} ${closeCta}`;
    } else if (metaDescription.length > 160) {
        metaDescription = baseSentence.length <= 160 ? baseSentence : `${baseSentence.slice(0, 157).trimEnd()}...`;
    }

    // Keywords
    const keywords = `${phrase.pidgin}, hawaiian slang, hawaiian pidgin, ${phrase.english}, pidgin phrases, hawaii language`;

    const ogImage = `${SITE_URL}/assets/og/phrases/${slug}.webp`;

    // Common head content
    const headContent = getCommonHead({
        title: pageTitle,
        metaDescription,
        keywords,
        canonicalUrl,
        ogType: 'article',
        ogTitle: pageTitle,
        ogDescription: metaDescription,
        ogImage
    });

    // DefinedTerm structured data
    const definedTermSchema = {
        "@context": "https://schema.org",
        "@type": "DefinedTerm",
        "name": phrase.pidgin,
        "description": phrase.english,
        "inDefinedTermSet": {
            "@type": "DefinedTermSet",
            "name": "Hawaiian Pidgin Phrases",
            "url": `${SITE_URL}/phrases.html`
        },
        "termCode": phrase.id
    };

    if (phrase.pronunciation) {
        definedTermSchema.pronunciation = phrase.pronunciation;
    }

    // FAQ structured data (3 questions)
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": `What does "${phrase.pidgin}" mean in Hawaiian Pidgin?`,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": `"${phrase.pidgin}" means "${phrase.english}" in Hawaiian Pidgin.${phrase.notes ? ' ' + phrase.notes : ''}`
                }
            },
            {
                "@type": "Question",
                "name": `How do you pronounce "${phrase.pidgin}"?`,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": phrase.pronunciation
                        ? `"${phrase.pidgin}" is pronounced "${phrase.pronunciation}".`
                        : `"${phrase.pidgin}" is pronounced phonetically as it appears.`
                }
            },
            {
                "@type": "Question",
                "name": `When do locals use "${phrase.pidgin}"?`,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": phrase.notes
                        ? phrase.notes
                        : `"${phrase.pidgin}" is a ${phrase.category || 'common'} expression used in everyday Hawaiian Pidgin conversation.`
                }
            }
        ]
    };

    // Breadcrumb structured data
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": 1,
                "name": "Home",
                "item": `${SITE_URL}/`
            },
            {
                "@type": "ListItem",
                "position": 2,
                "name": "Phrases",
                "item": `${SITE_URL}/phrases.html`
            },
            {
                "@type": "ListItem",
                "position": 3,
                "name": phrase.pidgin,
                "item": canonicalUrl
            }
        ]
    };

    // Build related phrases HTML
    const relatedHtml = relatedPhrases.length > 0 ? `
        <section class="mt-12 bg-white dark:bg-slate-800 rounded-2xl p-8 shadow-xl border border-gray-100 dark:border-slate-700">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-6 flex items-center gap-2">
                <iconify-icon icon="lucide:link"></iconify-icon> Related Pidgin Phrases
            </h2>
            <div class="grid grid-cols-2 md:grid-cols-3 gap-4">
                ${relatedPhrases.map(related => `
                    <a href="/phrase/${createSlug(related.pidgin)}.html"
                       class="bg-gradient-to-br from-gray-50 to-blue-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-4 hover:shadow-lg transition-shadow border border-gray-100 dark:border-slate-600">
                        <h3 class="font-bold text-lg text-purple-600 dark:text-purple-400 mb-1">${escapeHtml(related.pidgin)}</h3>
                        <p class="text-sm text-gray-600 dark:text-slate-400">${escapeHtml(related.english)}</p>
                    </a>
                `).join('')}
            </div>
        </section>
    ` : '';

    // Quick actions
    const quickActionsHtml = getQuickActionsHtml(phrase.pidgin);

    // Game links
    const gameLinksHtml = getGameLinksHtml();

    // Mini quiz
    const miniQuizHtml = getMiniQuizHtml();

    // Tags HTML
    const tagsArray = Array.isArray(phrase.tags) ? phrase.tags : [];
    const tagsHtml = tagsArray.length > 0 ? `
            <div class="flex flex-wrap gap-2 mt-4">
                ${tagsArray.map(tag => `
                    <span class="inline-block bg-white/60 dark:bg-slate-800/60 backdrop-blur-sm text-gray-700 dark:text-slate-300 rounded-full px-4 py-1 text-sm font-medium border dark:border-slate-700">
                        <iconify-icon icon="lucide:tag"></iconify-icon> ${escapeHtml(tag)}
                    </span>
                `).join('')}
            </div>
    ` : '';

    // Escaped phrase for JS string literal
    const jsEscapedPhrase = phrase.pidgin.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
${headContent}

    <!-- Structured Data -->
    <script type="application/ld+json">
    ${JSON.stringify(definedTermSchema, null, 2)}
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
<body class="min-h-screen bg-gray-50 dark:bg-slate-900 transition-colors duration-300 text-gray-800 dark:text-slate-100">
    ${navigation}

    <!-- Back to Phrases Button -->
    <div role="navigation" aria-label="Breadcrumb" class="bg-white dark:bg-slate-800 border-b dark:border-slate-700 transition-colors">
        <div class="container mx-auto px-4 py-4">
            <a href="/phrases.html" class="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-full hover:from-purple-700 hover:to-blue-700 transition-all shadow-lg hover:shadow-xl font-semibold">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path>
                </svg>
                Back to Phrases
            </a>
        </div>
    </div>

    <main class="container mx-auto px-4 py-8 max-w-4xl">
        ${premiumLink ? `
        <!-- Premium Landing Page Callout -->
        <div class="mb-8 bg-gradient-to-r from-orange-500 to-red-500 rounded-2xl p-1 shadow-lg">
            <div class="bg-white dark:bg-slate-800 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
                <div class="flex items-center gap-4">
                    <div class="text-4xl">📖</div>
                    <div>
                        <h2 class="text-xl font-bold text-gray-800 dark:text-white">Deep Dive Guide</h2>
                        <p class="text-gray-600 dark:text-slate-400">We have a complete cultural guide for this topic!</p>
                    </div>
                </div>
                <a href="${premiumLink}" class="whitespace-nowrap px-6 py-3 bg-orange-500 text-white rounded-xl font-bold hover:bg-orange-600 transition-all shadow-md">
                    Read Full Guide <iconify-icon icon="lucide:arrow-right"></iconify-icon>
                </a>
            </div>
        </div>
        ` : ''}

        <!-- Phrase Header -->
        <div class="bg-gradient-to-br from-blue-100 via-purple-100 to-pink-100 dark:from-indigo-900 dark:via-slate-900 dark:to-purple-900 rounded-3xl p-8 mb-8 shadow-2xl border-2 border-purple-200 dark:border-indigo-500/30">
            <h1 class="text-4xl md:text-5xl font-bold text-gray-800 dark:text-white mb-2">${linkedPhrase}</h1>
            <p class="text-xl text-gray-600 dark:text-slate-300 mb-4">Meaning: <span class="font-semibold text-purple-700 dark:text-purple-400">${escapedEnglish}</span></p>

            ${phrase.pronunciation ? `
            <div class="mb-4">
                <span class="inline-block bg-white/80 dark:bg-white/10 rounded-full px-6 py-2 text-lg text-gray-700 dark:text-slate-200 border border-transparent dark:border-white/10">
                    <iconify-icon icon="lucide:megaphone"></iconify-icon> <strong>Pronunciation:</strong> ${escapedPronunciation}
                </span>
            </div>
            ` : ''}

            <div class="mb-4 flex flex-wrap items-center gap-2">
                <span class="bg-white/80 dark:bg-white/10 text-gray-800 dark:text-slate-100 rounded-full px-4 py-1 text-base font-semibold">
                    ${escapedCategory}
                </span>
                ${phrase.difficulty ? `
                <span class="bg-white/80 dark:bg-white/10 text-gray-800 dark:text-slate-100 rounded-full px-4 py-1 text-base font-semibold">
                    ${escapedDifficulty}
                </span>
                ` : ''}
            </div>

            ${tagsHtml}

            <div class="flex flex-wrap gap-4 mt-4">
                <button id="speak-phrase" class="bg-gradient-to-r from-blue-500 to-teal-500 text-white px-8 py-3 rounded-full hover:scale-105 transition-transform font-bold shadow-lg">
                    <iconify-icon icon="lucide:volume-2"></iconify-icon> Hear Pronunciation
                </button>
                <button id="download-audio" class="bg-gradient-to-r from-purple-500 to-blue-500 text-white px-8 py-3 rounded-full hover:scale-105 transition-transform font-bold shadow-lg">
                    <iconify-icon icon="lucide:download"></iconify-icon> Download MP3
                </button>
            </div>
        </div>

        <!-- Meaning Section -->
        <section class="bg-white dark:bg-slate-800 rounded-2xl p-8 mb-8 shadow-xl border dark:border-slate-700">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-4"><iconify-icon icon="lucide:book-open"></iconify-icon> Meaning</h2>
            <div class="space-y-3">
                <div class="flex items-start">
                    <span class="text-green-500 mr-2 text-xl">&bull;</span>
                    <span class="text-xl text-gray-700 dark:text-slate-200">${escapedEnglish}</span>
                </div>
            </div>

            ${phrase.notes ? `
            <div class="mt-6 bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border-l-4 border-blue-500">
                <p class="text-gray-700 dark:text-slate-300"><strong>Usage Notes:</strong> ${linkedNotes}</p>
            </div>
            ` : ''}
        </section>

        <!-- Mini Quiz for Engagement -->
        ${miniQuizHtml}

        <!-- FAQ Section -->
        <section class="bg-white dark:bg-slate-800 rounded-2xl p-8 mb-8 shadow-xl border dark:border-slate-700">
            <h2 class="text-2xl font-bold text-gray-800 dark:text-white mb-6"><iconify-icon icon="lucide:help-circle"></iconify-icon> Frequently Asked Questions</h2>
            <div class="space-y-4">
                <div class="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-5 border-l-4 border-blue-500">
                    <h3 class="font-bold text-lg text-gray-800 dark:text-white mb-2">What does "${escapedPhrase}" mean in Hawaiian Pidgin?</h3>
                    <p class="text-gray-700 dark:text-slate-300">"${escapedPhrase}" means "${escapedEnglish}" in Hawaiian Pidgin.${phrase.notes ? ' ' + escapedNotes : ''}</p>
                </div>
                <div class="bg-gradient-to-r from-green-50 to-teal-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-5 border-l-4 border-green-500">
                    <h3 class="font-bold text-lg text-gray-800 dark:text-white mb-2">How do you pronounce "${escapedPhrase}"?</h3>
                    <p class="text-gray-700 dark:text-slate-300">${phrase.pronunciation ? `"${escapedPhrase}" is pronounced "${escapedPronunciation}". Click the "Hear Pronunciation" button above to listen!` : `"${escapedPhrase}" is pronounced phonetically as it appears. Click the "Hear Pronunciation" button above to listen!`}</p>
                </div>
                <div class="bg-gradient-to-r from-purple-50 to-pink-50 dark:from-slate-700 dark:to-slate-800 rounded-xl p-5 border-l-4 border-purple-500">
                    <h3 class="font-bold text-lg text-gray-800 dark:text-white mb-2">When do locals use "${escapedPhrase}"?</h3>
                    <p class="text-gray-700 dark:text-slate-300">${phrase.notes ? escapedNotes : `"${escapedPhrase}" is a ${escapedCategory} expression used in everyday Hawaiian Pidgin conversation.`}</p>
                </div>
            </div>
        </section>

        <!-- Related Phrases -->
        ${relatedHtml}

        <!-- Quick Actions -->
        ${quickActionsHtml}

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
                    Want to learn more? Check out our <a href="/learning-hub.html" class="text-blue-500 dark:text-blue-400 font-bold hover:underline">Learning Hub</a> or <a href="/talk-story.html" class="text-purple-500 dark:text-purple-400 font-bold hover:underline">Talk Story with Kimo</a>!
                </p>
            </div>
        </section>

        <!-- Practice with Games -->
        ${getGameLinksHtml(phrase.pidgin)}
    </main>

    ${footer}

    <script src="/js/components/supabase-api-loader.js"></script>
    <script src="/js/components/mini-quiz.js"></script>
    <script src="/js/components/elevenlabs-speech.js"></script>
    <script src="/js/components/speech.js"></script>
    <script>
        // TTS button handler
        document.getElementById('speak-phrase')?.addEventListener('click', async () => {
            const text = "${jsEscapedPhrase}";
            if (window.pidginSpeech) {
                await window.pidginSpeech.speak(text);
            }
        });

        // Download button handler
        document.getElementById('download-audio')?.addEventListener('click', async () => {
            const text = "${jsEscapedPhrase}";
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
    </script>
</body>
</html>`;

    return html;
}

// Main execution
async function main() {
    console.log('🏗️  Generating individual phrase pages...\n');

    try {
        // Ensure directories exist
        if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
        if (!fs.existsSync(ogOutputDir)) fs.mkdirSync(ogOutputDir, { recursive: true });

        // Fetch phrases and dictionary from Supabase
        console.log('🔄 Fetching data from Supabase...');
        const [phrases, dictionary] = await Promise.all([
            fetchFromSupabase('phrases', '*', 'pidgin.asc'),
            fetchFromSupabase('dictionary_entries', 'pidgin', 'pidgin.asc')
        ]);
        
        console.log(`✅ Fetched ${phrases.length} total phrases and ${dictionary.length} dictionary terms\n`);

        if (phrases.length === 0) {
            throw new Error('No phrases found in Supabase');
        }

        // Load shared navigation and footer
        const { navigation, footer } = getNavAndFooter();

        let generatedCount = 0;
        let skippedCount = 0;
        // Phase 1: assign slugs sequentially to preserve deterministic dedup.
        const slugMap = new Map();
        const jobs = phrases.map(phrase => {
            let slug = createSlug(phrase.pidgin);
            let counter = 1;
            let finalSlug = slug;
            while (slugMap.has(finalSlug)) {
                counter++;
                finalSlug = `${slug}-${counter}`;
            }
            slugMap.set(finalSlug, phrase);
            return { phrase, slug: finalSlug };
        });

        // Phase 2: OG rasterization + HTML write run with bounded concurrency.
        await parallelForEach(jobs, 8, async ({ phrase, slug }) => {
            try {
                const relatedPhrases = findRelatedPhrases(phrase, phrases);

                await generateOgImage({
                    title: phrase.pidgin,
                    subtitle: phrase.english,
                    category: phrase.category || 'general',
                    outputDir: ogOutputDir,
                    filename: `${slug}.webp`
                });

                const html = generatePhrasePage(phrase, relatedPhrases, navigation, footer, dictionary);
                fs.writeFileSync(path.join(outputDir, `${slug}.html`), html, 'utf8');

                generatedCount++;
                if (generatedCount % 50 === 0) {
                    console.log(`✅ Generated ${generatedCount} pages...`);
                }
            } catch (error) {
                console.error(`❌ Error generating page for "${phrase.pidgin}":`, error.message);
                skippedCount++;
            }
        });

        console.log('\n✨ Generation complete!');
        console.log(`📄 Generated: ${generatedCount} pages`);
        console.log(`⚠️  Skipped: ${skippedCount} entries`);
        console.log(`📂 Output directory: ${outputDir}`);
        console.log(`\n🔗 Example URLs:`);
        console.log(`   - /phrase/howzit.html`);
        console.log(`   - /phrase/da-kine.html`);
        console.log(`   - /phrase/no-worry.html`);

    } catch (error) {
        console.error('❌ Fatal error:', error.message);
        process.exit(1);
    }
}

main();
