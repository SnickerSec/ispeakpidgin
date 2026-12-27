#!/usr/bin/env node

/**
 * Unified Test Runner for ChokePidgin
 * 
 * Runs all validation and integrity tests:
 * 1. Master Translator Validation (run-validation.js)
 * 2. Phase 2 & 3 Grammar/Stories (validate-phase-2-3.js)
 * 3. Phrase-level Accuracy (validate-phrase-translator.js)
 * 4. Sentence Chunking (validate-sentence-improvements.js)
 * 5. Phonetics/Pronunciation Audit (pronunciation-audit.js)
 * 6. Site Link & SEO Integrity (audit-site.js) - runs a quick build first if needed
 * 7. Runtime Dependency & Image File Set (check-runtime-deps.js)
 * 8. Word Links & Redirect Map (check-word-links.js)
 */

const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('============================================================');
console.log('🌺 ChokePidgin Unified Test Suite');
console.log('============================================================\n');

const testSuites = [
    {
        // Deploy-blocking, so it runs first: a runtime require() of a devDependency (or of a
        // file the Dockerfile runtime stage never COPYs) resolves fine here but is absent from
        // the production image, exiting the server on boot and 502-ing the entire site.
        name: 'Runtime Dependency & Image File Set',
        script: 'check-runtime-deps.js',
        requiredEnv: false
    },
    {
        name: 'Mock Supabase client validation',
        script: 'test-mock-supabase.js',
        requiredEnv: false
    },
    {
        name: 'Master Translator Validation',
        script: 'run-validation.js',
        requiredEnv: false
    },
    {
        name: 'Phase 2 & 3 (Grammar & Stories)',
        script: 'validate-phase-2-3.js',
        requiredEnv: false
    },
    {
        name: 'Phrase Translator Accuracy',
        script: 'validate-phrase-translator.js',
        requiredEnv: false
    },
    {
        name: 'Sentence Translation Improvements',
        script: 'validate-sentence-improvements.js',
        requiredEnv: false
    },
    {
        // Deterministic assertions on the transform itself. The audit below measures coverage
        // against whatever content it can reach and reported "Problematic: 0" while 'aina was
        // being sent to ElevenLabs with its macron intact -- coverage is not correctness.
        name: 'Phonetic Transform Regression',
        script: 'phonetics-regression.js',
        requiredEnv: false
    },
    {
        // Static guard + contract: every route/tool that builds ElevenLabs input loads the
        // dictionary guides through services/pronunciation.js. Forgetting is silent otherwise.
        name: 'Pronunciation Guide Loader',
        script: 'test-pronunciation-loader.js',
        requiredEnv: false
    },
    {
        // The pop-up shows escaped text but must speak the raw text ("'ono", not "&#039;ono").
        name: 'Dictionary Pop-up Speech',
        script: 'test-dictionary-modal.js',
        requiredEnv: false
    },
    {
        // Tells "ky-nee" from "kine" in what the recogniser heard, and keeps the audit read-only.
        name: 'Clip Audit Scoring',
        script: 'test-clip-audit.js',
        requiredEnv: false
    },
    {
        // Sentence clips recorded from outdated text are re-recorded, and still play if that fails.
        name: 'TTS Sentence Cache',
        script: 'test-tts-sentence-cache.js',
        requiredEnv: false
    },
    {
        // keyproxy: vendor URLs come from services/ai-upstreams.js, or the proxy tokens 401.
        name: 'AI Vendor URLs via keyproxy',
        script: 'test-vendor-urls.js',
        requiredEnv: false
    },
    {
        name: 'Pronunciation / Phonetics Audit',
        script: 'pronunciation-audit.js',
        requiredEnv: false
    },
    {
        name: 'SEO Feedback Loop & Offline Intake',
        script: 'test-seo-feedback-loop.js',
        requiredEnv: false
    },
    {
        name: 'Audio Cache Invalidation & Orthography',
        script: 'test-audio-invalidate.js',
        requiredEnv: false
    },
    {
        name: 'Context Tracker & Paragraph Translation',
        script: 'test-context-tracker.js',
        requiredEnv: false
    },
    {
        // 413 regression: RAG context must stay under server.js's 10kb JSON body limit.
        name: 'AI Translate Payload Size',
        script: 'test-translate-payload.js',
        requiredEnv: false
    },
    {
        name: 'AI Translate Cache & CWV Head Invariants',
        script: 'test-translate-cache.js',
        requiredEnv: false
    },
    {
        // ?v= CSS/JS gets `immutable` only when v equals the file's real md5 prefix; a forged
        // or deploy-race v must never pin stale bytes at Cloudflare for a year.
        name: 'Static Asset ?v= Cache-Control',
        script: 'test-static-cache-control.js',
        requiredEnv: false
    },
    {
        // A foreign Origin must get a quiet 403, not a 500 + logged stack trace.
        name: 'CORS Policy (disallowed origin → 403)',
        script: 'test-cors-policy.js',
        requiredEnv: false
    },
    {
        name: 'AI Talk-Story Persona & Tone Consistency',
        script: 'test-ai-personas.js',
        requiredEnv: false
    },
    {
        name: 'Dictionary Search (kahakō/ʻokina)',
        script: 'test-dictionary-search.js',
        requiredEnv: false
    },
    {
        name: '/word/ Snippet Overrides',
        script: 'test-word-snippets.js',
        requiredEnv: false
    },
    {
        name: 'Daily Games, Phrase Cache & Speech',
        script: 'test-games-and-phrases.js',
        requiredEnv: false
    },
    {
        name: 'Live Translator (Supabase data)',
        script: 'test-translator-live.js',
        requiredEnv: true
    },
    {
        // Needs no build, so it fails fast and names the fix. Run it with --migration before
        // applying any migration that deletes or renames dictionary entries.
        name: 'Word Links & Redirect Map (live)',
        script: 'check-word-links.js',
        requiredEnv: true
    },
    {
        name: 'Site Integrity & SEO Link Audit',
        script: 'audit-site.js',
        preRunBuild: true
    }
];

const results = [];
let overallPassed = true;
const SKIP_EXIT_CODE = 78;

// Parse CLI flags
const isQuick = process.argv.includes('--quick') || process.argv.includes('-q');

// Ensure public directory is built for the site audit
const publicDir = path.join(__dirname, '../../public');

for (const suite of testSuites) {
    console.log(`\n🏃 Running: ${suite.name} (${suite.script})...`);
    console.log('-'.repeat(50));

    if (suite.preRunBuild) {
        const isComplete = fs.existsSync(publicDir) &&
            fs.existsSync(path.join(publicDir, 'sitemap.xml')) &&
            fs.existsSync(path.join(publicDir, 'word'));
        const hasDir = fs.existsSync(publicDir);

        if (!hasDir || (!isQuick && !isComplete)) {
            const buildArgs = isQuick ? ['--quick'] : [];
            const buildDesc = isQuick ? 'quick build' : 'full build';
            console.log(`🏗️  ${!hasDir ? 'Public directory not found' : 'Incomplete public build detected'}. Triggering ${buildDesc} first...`);
            const buildResult = spawnSync('node', [path.join(__dirname, '../../build.js'), ...buildArgs], {
                stdio: 'inherit',
                cwd: path.join(__dirname, '../..')
            });
            if (buildResult.status !== 0) {
                console.error(`❌ ${buildDesc} failed! Skipping site audit.`);
                results.push({ name: suite.name, status: 'SKIPPED (Build Failed)', code: buildResult.status });
                overallPassed = false;
                continue;
            }
        }
    }

    const scriptPath = path.join(__dirname, suite.script);
    const start = Date.now();
    const args = (isQuick && suite.script === 'audit-site.js') ? ['--quick'] : [];
    const processResult = spawnSync('node', [scriptPath, ...args], {
        stdio: 'inherit',
        cwd: __dirname
    });
    const duration = ((Date.now() - start) / 1000).toFixed(2);

    // Exit 78 (EX_CONFIG): the suite could not measure anything here (e.g. no credentials).
    // Report it as skipped, never as a pass.
    const skipped = processResult.status === SKIP_EXIT_CODE;
    const passed = processResult.status === 0;
    if (!passed && !skipped) {
        overallPassed = false;
    }

    results.push({
        name: suite.name,
        status: skipped ? 'SKIPPED ⚪' : passed ? 'PASSED ✅' : 'FAILED ❌',
        code: processResult.status,
        duration: `${duration}s`
    });
    console.log('-'.repeat(50));
}

console.log('\n============================================================');
console.log('📊 OVERALL TEST RUN SUMMARY');
console.log('============================================================');
console.log(`Date: ${new Date().toLocaleString()}`);
console.log('-'.repeat(60));
console.log(`${'Test Suite'.padEnd(35)} | ${'Status'.padEnd(10)} | Duration`);
console.log('-'.repeat(60));

for (const res of results) {
    console.log(`${res.name.padEnd(35)} | ${res.status.padEnd(10)} | ${res.duration || 'N/A'}`);
}
console.log('-'.repeat(60));

const skippedCount = results.filter(r => r.status.startsWith('SKIPPED ⚪')).length;
if (overallPassed && skippedCount) {
    console.log(`\n🎉 All measured suites passed — ${skippedCount} skipped (nothing measured; see above). 🌺\n`);
    process.exit(0);
} else if (overallPassed) {
    console.log('\n🎉 ALL TEST SUITES PASSED SUCCESSFULLY! 🌺\n');
    process.exit(0);
} else {
    console.error('\n❌ SOME TEST SUITES FAILED. Please review the output above.\n');
    process.exit(1);
}
