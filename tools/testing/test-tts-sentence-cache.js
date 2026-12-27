#!/usr/bin/env node
/**
 * /api/text-to-speech sentence cache behaviour, with ElevenLabs and Supabase stubbed.
 *
 * Clips are cached under the raw text, so a change to the sentence transform would otherwise
 * keep serving the old recording forever. Also guards the talk-story scenario allowlist: the
 * page offered a Poke Counter scenario the API answered with 400.
 */
const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const express = require('express');

process.env.ELEVENLABS_API_KEY = 'test';
const ttsRoutes = require('../../routes/tts');
const { applyPronunciationCorrections } = require('../../src/components/speech/elevenlabs-speech.js');

const SENTENCE = 'We go holoholo mauka side after pau hana.';

function fakeDb(translatedText) {
    const query = {
        select: () => query, eq: () => query, not: () => query, order: () => query,
        range: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: { audio_filename: 'old.mp3', translated_text: translatedText } }),
        upsert: async () => ({ error: null })
    };
    return {
        from: () => query,
        storage: { from: () => ({
            download: async () => ({ data: new Blob(['old']), error: null }),
            upload: async () => ({ error: null })
        }) }
    };
}

async function request(text, translatedText, vendor) {
    const app = express();
    app.use(express.json());
    app.use('/api', ttsRoutes((req, res, next) => next(), fakeDb(translatedText)));
    const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
    const realFetch = global.fetch;
    let sent = null;
    global.fetch = async (url, options) => {
        if (!String(url).includes('/v1/text-to-speech/')) return realFetch(url, options);
        sent = JSON.parse(options.body).text;
        return vendor();
    };
    try {
        const res = await realFetch(`http://127.0.0.1:${server.address().port}/api/text-to-speech`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });
        return { status: res.status, cache: res.headers.get('x-cache'), body: await res.text(), sent };
    } finally {
        global.fetch = realFetch;
        server.close();
    }
}

(async () => {
    const ok = () => new Response('new');
    const quiet = { log: console.log, warn: console.warn };
    console.log = console.warn = () => {};
    try {
        let r = await request(SENTENCE, applyPronunciationCorrections(SENTENCE), ok);
        assert.deepEqual([r.cache, r.body, r.sent], ['HIT', 'old', null], 'current clip is served from cache');

        r = await request(SENTENCE, 'we go hoh-low-hoh-low mow-kah side', ok);
        assert.deepEqual([r.cache, r.body], ['MISS', 'new'], 'outdated sentence clip is re-recorded');
        assert.equal(r.sent, 'We go holoholo mauka side after pow hana.');

        r = await request(SENTENCE, 'outdated', () => new Response('quota', { status: 401 }));
        assert.deepEqual([r.status, r.cache, r.body], [200, 'STALE', 'old'], 'vendor error falls back to the old clip');

        r = await request(SENTENCE, 'outdated', () => { throw new Error('offline'); });
        assert.deepEqual([r.status, r.cache, r.body], [200, 'STALE', 'old'], 'network error falls back to the old clip');

        r = await request('pau hana', 'outdated', ok);
        assert.deepEqual([r.cache, r.sent], ['HIT', null], 'word clips are left to audio:sync-map');
    } finally {
        Object.assign(console, quiet);
    }

    const page = fs.readFileSync(path.join(__dirname, '../../src/pages/talk-story.html'), 'utf8');
    const allowlist = fs.readFileSync(path.join(__dirname, '../../routes/ai.js'), 'utf8')
        .match(/body\('scenario'\)[^\n]*isIn\(\[([^\]]*)\]/)[1];
    const offered = [...page.matchAll(/data-scenario="([^"]+)"/g)].map(m => m[1]);
    assert.ok(offered.length > 5, 'found the scenario buttons');
    assert.deepEqual(offered.filter(s => !allowlist.includes(`'${s}'`)), [], 'every scenario button is accepted by the API');

    console.log('✅ TTS sentence cache checks passed');
})().catch(err => { console.error('❌', err.message); process.exit(1); });
