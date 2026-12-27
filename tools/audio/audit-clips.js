#!/usr/bin/env node
/**
 * Listens to the stored word and short-phrase clips and lists the ones that sound wrong.
 *
 * The voice reads the same respelling slightly differently each time, and whichever take came
 * first is stored for good. "da kine" was served as "dah ky-nee" that way, with a correct map.
 * Neither the map tests nor the drift check can see this; only the recording shows it.
 *
 * READ-ONLY: it selects from translation_cache and downloads from storage, nothing else.
 * Clips are transcribed on this machine. It produces a list to listen to, not a verdict: it
 * cannot judge stress or whether a reading sounds local.
 *
 *   python3 -m venv ~/.cache/pidgin-clip-audit/venv
 *   ~/.cache/pidgin-clip-audit/venv/bin/pip install -r tools/audio/clip-audit-requirements.txt
 *   railway run -p 3ef8ad40-f6d4-4db3-a037-7a759c2193ac -e production -s ispeakpidgin \
 *     npm run audio:audit-clips
 *
 * Options:
 *   --term <text>      only this term (repeatable)
 *   --max-words <n>    longest phrase to check (default 4; longer text is spoken as a sentence)
 *   --workdir <dir>    model, clips and reports (default ~/.cache/pidgin-clip-audit)
 *   --python <path>    Python with the requirements installed (default <workdir>/venv/bin/python)
 *
 * The first run downloads a 318 MB model. About 2,000 clips take a few minutes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');
require('dotenv').config({ quiet: true });
const { createClient } = require('@supabase/supabase-js');
const { fetchAllRows } = require('../../services/fetch-all-rows');
const { loadPronunciationGuides } = require('../../services/pronunciation');
const { SITE_URL, resolveKeyPath, credentialAttempts, getAuthClient } = require('../../services/search-gaps');
const redirects = require('../../services/word-redirects');
const { createSlug } = require('../generators/shared-utils');
const { applyPronunciationCorrections } = require('../../src/components/speech/elevenlabs-speech.js');
const { scoreClip, classify, PHONEME_CLASSES } = require('./clip-scoring');

const BUCKET = 'audio-assets';
const DEMAND_DAYS = 90;
const DOWNLOADS = 16;
const WORKERS = 2;
const THREADS = Math.max(1, Math.min(4, Math.floor(os.cpus().length / 3)));

function parseArgs(argv) {
    const opts = { terms: [], maxWords: 4, workdir: path.join(os.homedir(), '.cache/pidgin-clip-audit'), python: null };
    for (let i = 0; i < argv.length; i++) {
        const value = () => {
            if (argv[i + 1] === undefined) throw new Error(`${argv[i]} needs a value`);
            return argv[++i];
        };
        if (argv[i] === '--term') opts.terms.push(value().trim().toLowerCase());
        else if (argv[i] === '--max-words') opts.maxWords = Number(value());
        else if (argv[i] === '--workdir') opts.workdir = path.resolve(value());
        else if (argv[i] === '--python') opts.python = value();
        else throw new Error(`Unknown option: ${argv[i]}`);
    }
    if (!(opts.maxWords > 0)) throw new Error('--max-words must be a positive number');
    opts.python = opts.python || path.join(opts.workdir, 'venv/bin/python');
    return opts;
}

const unescapeHtml = text => text.replace(/&#0*39;|&#x0*27;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/&amp;/gi, '&');
const wordCount = text => text.trim().split(/\s+/).length;

/** One entry per recording: spellings such as "da kine" and "dakine" can share a file. */
function groupByFile(rows) {
    const clips = new Map();
    for (const row of rows) {
        if (!row.audio_filename) continue;
        const clip = clips.get(row.audio_filename) || { file: row.audio_filename, voice: row.voice_id, terms: [], recordedFrom: row.translated_text };
        clip.terms.push(row.original_text.trim());
        clips.set(row.audio_filename, clip);
    }
    for (const clip of clips.values()) {
        // The spelling with spaces is the real term; the run-together one is a search alias.
        clip.terms = [...new Set(clip.terms)].sort((a, b) => wordCount(b) - wordCount(a));
    }
    return [...clips.values()];
}

/** Impressions per page slug, following redirects. A stand-in for plays, which GA4 holds but the service account cannot read. */
function demandBySlug(pages) {
    const demand = new Map();
    for (const { page, impressions, clicks } of pages) {
        const match = page.match(/\/(?:(?:word|phrase)\/([^/]+?)|(what-does-[^/]+-mean))(?:\.html)?$/);
        if (!match) continue;
        const target = redirects[match[1]] || match[1] || match[2];
        const slug = target.replace(/^what-does-(.+)-mean$/, '$1');
        const total = demand.get(slug) || { impressions: 0, clicks: 0 };
        total.impressions += impressions;
        total.clicks += clicks;
        demand.set(slug, total);
    }
    return demand;
}

function demandFor(terms, demand) {
    const slugs = new Set(terms.map(createSlug).map(s => (redirects[s] || s).replace(/^what-does-(.+)-mean$/, '$1')));
    const total = { impressions: 0, clicks: 0 };
    for (const slug of slugs) {
        total.impressions += demand.get(slug)?.impressions || 0;
        total.clicks += demand.get(slug)?.clicks || 0;
    }
    return total;
}

async function fetchPageDemand() {
    const day = ago => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
    for (const { source, label } of credentialAttempts(resolveKeyPath())) {
        try {
            const client = await (await getAuthClient(source)).getClient();
            const { data } = await client.request({
                url: `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE_URL)}/searchAnalytics/query`,
                method: 'POST',
                data: { startDate: day(DEMAND_DAYS), endDate: day(1), dimensions: ['page'], rowLimit: 25000 }
            });
            return (data.rows || []).map(r => ({ page: r.keys[0], impressions: r.impressions, clicks: r.clicks }));
        } catch (error) {
            console.warn(`   Search Console via ${label}: ${error.message.split('\n')[0]}`);
        }
    }
    return null;
}

/** Runs `task` over `items`, `size` at a time. */
async function pool(items, size, task) {
    let next = 0;
    await Promise.all(Array.from({ length: size }, async () => {
        while (next < items.length) await task(items[next++]);
    }));
}

/** Fresh every run: a filename keeps its name when the clip behind it is replaced. */
async function downloadClips(db, clips, dir) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    await pool(clips, DOWNLOADS, async clip => {
        let failure;
        for (let attempt = 0; attempt < 3; attempt++) {
            const { data, error } = await db.storage.from(BUCKET).download(clip.file);
            if (data) {
                clip.path = path.join(dir, path.basename(clip.file));
                fs.writeFileSync(clip.path, Buffer.from(await data.arrayBuffer()));
                return;
            }
            failure = error;
        }
        clip.error = `download failed: ${failure?.message || 'no data'}`;
    });
}

function listen(python, modelDir, clips, onClip) {
    const byFile = new Map(clips.map(c => [c.file, c]));
    return new Promise((resolve, reject) => {
        const child = spawn(python, [path.join(__dirname, 'clip_phonemes.py'), modelDir, String(THREADS)],
            { stdio: ['pipe', 'pipe', 'inherit'] });
        child.on('error', reject);
        child.stdin.on('error', () => {}); // the exit code reports it
        readline.createInterface({ input: child.stdout }).on('line', line => {
            const { file, ...result } = JSON.parse(line);
            Object.assign(byFile.get(file), result);
            onClip();
        });
        child.on('close', code => (code ? reject(new Error(`clip_phonemes.py exited ${code}`)) : resolve()));
        child.stdin.end(JSON.stringify({ classes: PHONEME_CLASSES }) + '\n' + clips.map(c => JSON.stringify({ file: c.file, path: c.path, spoken: c.spoken })).join('\n') + '\n');
    });
}

const TIERS = ['error', 'likely', 'possible'];
const rank = (a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) ||
    b.demand.impressions - a.demand.impressions || (b.margin || 0) - (a.margin || 0);

function toMarkdown(suspects, escaped, total, hasDemand) {
    const cell = text => String(text).replace(/[\\|]/g, '\\$&');
    const lines = [`# Clips to listen to`, '', `${suspects.length} of ${total} clips flagged. ${hasDemand
        ? `Ordered by Google Search impressions of the word's own page over ${DEMAND_DAYS} days, a stand-in for plays.`
        : 'No demand data was available, so they are ordered by score only.'}`];
    for (const tier of TIERS) {
        const rows = suspects.filter(c => c.tier === tier);
        if (!rows.length) continue;
        lines.push('', `## ${tier} (${rows.length})`, '', '| Term | Impressions | Sent to voice | Heard | Problem | Clip |', '|---|---|---|---|---|---|');
        rows.forEach(c => lines.push(`| ${[c.terms.join(', '), c.demand.impressions, c.spoken + (c.stale ? ` (recorded from "${c.recordedFrom}")` : ''),
            (c.heard || []).join(' '), c.error || c.problems.join('; '), c.file].map(cell).join(' | ')} |`));
    }
    if (escaped.length) {
        lines.push('', `## Text stored with HTML codes in it (${escaped.length})`, '',
            'The voice was sent these characters, so check that it does not read them out.', '');
        escaped.forEach(c => lines.push(`- \`${c.terms[0]}\` (${c.file})`));
    }
    return lines.join('\n') + '\n';
}

async function main() {
    const opts = parseArgs(process.argv.slice(2));
    const key = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!process.env.SUPABASE_URL || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY, or use railway run (see the top of this file)');
    if (!fs.existsSync(opts.python)) throw new Error(`No Python at ${opts.python}; see the setup steps at the top of this file`);

    const db = createClient(process.env.SUPABASE_URL, key);
    const [rows, pages] = await Promise.all([
        fetchAllRows(db, 'translation_cache', 'id, original_text, translated_text, voice_id, audio_filename',
            { filter: q => q.eq('direction', 'tts') }),
        fetchPageDemand(),
        loadPronunciationGuides(db, { required: true })
    ]);
    const demand = demandBySlug(pages || []);
    const clips = groupByFile(rows.filter(r => wordCount(r.original_text) <= opts.maxWords))
        .filter(c => !opts.terms.length || c.terms.some(t => opts.terms.includes(t.toLowerCase())));
    if (!clips.length) throw new Error('No stored clips match');
    for (const clip of clips) {
        clip.spoken = applyPronunciationCorrections(unescapeHtml(clip.terms[0]));
        clip.escaped = unescapeHtml(clip.terms[0]) !== clip.terms[0];
        clip.stale = clip.recordedFrom !== clip.spoken;
        clip.demand = demandFor(clip.terms, demand);
    }

    console.log(`⬇️  Downloading ${clips.length} clips...`);
    await downloadClips(db, clips, path.join(opts.workdir, 'downloaded-clips'));
    const playable = clips.filter(c => c.path);

    console.log(`👂 Listening (${WORKERS} workers x ${THREADS} threads)...`);
    let done = 0;
    const progress = () => { if (++done % 250 === 0) console.log(`   ${done}/${playable.length}`); };
    const modelDir = path.join(opts.workdir, 'model');
    // The first clip alone, so the workers never race to download the model.
    await listen(opts.python, modelDir, playable.slice(0, 1), progress);
    const rest = playable.slice(1);
    await Promise.all(Array.from({ length: WORKERS }, (_, n) =>
        listen(opts.python, modelDir, rest.filter((_, i) => i % WORKERS === n), progress)));

    for (const clip of clips) {
        if (!clip.error && !clip.heard) clip.error = 'no result from the recogniser';
        const result = clip.error ? { vowelCost: 0, vowels: 1, problems: [] } : scoreClip(clip.expected, clip.heard);
        Object.assign(clip, result, { tier: clip.error ? 'error' : classify(result, clip.margin) });
    }
    const suspects = clips.filter(c => c.tier !== 'ok').sort(rank);
    const report = path.join(opts.workdir, 'report.md');
    fs.writeFileSync(report, toMarkdown(suspects, clips.filter(c => c.escaped), clips.length, Boolean(pages)));
    fs.writeFileSync(path.join(opts.workdir, 'report.json'), JSON.stringify(clips.sort(rank), null, 1));

    const count = tier => clips.filter(c => c.tier === tier).length;
    console.log(`\n${count('ok')} ok, ${count('likely')} likely wrong, ${count('possible')} possible, ${count('error')} unreadable`);
    suspects.slice(0, 20).forEach(c => console.log(`   ${c.tier.padEnd(8)} ${c.terms[0]}: ${c.error || c.problems.join('; ')}`));
    console.log(`\n📋 ${report}`);
}

if (require.main === module) {
    main().catch(error => {
        console.error(`❌ ${error.message}`);
        process.exit(1);
    });
}

module.exports = { parseArgs, groupByFile, demandBySlug, demandFor, unescapeHtml };
