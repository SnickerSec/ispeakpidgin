#!/usr/bin/env node
/**
 * Tests for the stored-clip audit (tools/audio/audit-clips.js). No model, network or database:
 * the phonemes and margins below are what the recogniser reported for real clips.
 */
const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const { scoreClip, classify } = require('../audio/clip-scoring.js');
const { parseArgs, groupByFile, demandBySlug, demandFor, unescapeHtml } = require('../audio/audit-clips.js');

const KINE = 'd ɑː k aɪ n';
const verdict = (expected, heard, margin) => classify(scoreClip(expected.split(' '), heard.split(' ')), margin);

// The clip that was live until 2026-12-27, reported by a user as "ky-nee".
assert.equal(verdict(KINE, 't a k aɪ n i', 4.31), 'likely');
assert.deepEqual(scoreClip(KINE.split(' '), 't a k aɪ n i'.split(' ')).problems, ['extra syllable "i"']);
assert.equal(verdict(KINE, 't a k i n', 6.75), 'likely', 'a wrong vowel is as bad as an extra one');
assert.equal(verdict('n eɪ n eɪ', 'n aɪ n aɪ', 7.72), 'likely');

// Good clips: exact, a near vowel, a dropped consonant, a voicing swap.
assert.equal(verdict(KINE, 't a k aɪ n', 0), 'ok');
assert.equal(verdict('f ʌ n i k aɪ n', 'f o n i k aɪ n', 2.33), 'ok');
assert.equal(verdict('f æ s t k aɪ n', 'f a s k aɪ n', 1.67), 'ok');
assert.equal(verdict('b ɪ ɡ', 'p i k', 9), 'ok');
// The recogniser was in two minds, so there is nothing to report.
assert.equal(verdict(KINE, 't a k aɪ n i', 1), 'ok');
// A diphthong and its halves are one sound, and "ju" is two symbols.
assert.equal(verdict('m ɑː k aɪ', 'm a k a i', 9), 'ok');
assert.equal(verdict('ju', 'j u', 9), 'ok');
// One odd vowel in a phrase is running speech; in a word it is a mistake.
assert.equal(verdict('w a t j u l aɪ k t u t eɪ', 'w a t j i l aɪ k t u t eɪ', 9), 'ok');
assert.equal(verdict('h uː', 'h a', 9), 'likely');
assert.equal(verdict('h uː', '', 9), 'likely', 'a silent clip');

const row = (original_text, audio_filename) => ({ original_text, audio_filename, translated_text: 'dah kyne', voice_id: 'v' });
const clips = groupByFile([row('dakine', 'a.mp3'), row('da kine', 'a.mp3'), row('pau', 'b.mp3'), row('x', null)]);
assert.deepEqual(clips.map(c => c.terms), [['da kine', 'dakine'], ['pau']]);

// /word/da-kine redirects to the what-does page, so both count for the term.
const demand = demandBySlug([
    { page: 'https://chokepidgin.com/word/da-kine.html', impressions: 5, clicks: 1 },
    { page: 'https://chokepidgin.com/what-does-da-kine-mean.html', impressions: 100, clicks: 2 },
    { page: 'https://chokepidgin.com/translator.html', impressions: 999, clicks: 9 }
]);
assert.deepEqual(demandFor(['da kine', 'dakine'], demand), { impressions: 105, clicks: 3 });
assert.deepEqual(demandFor(['pau'], demand), { impressions: 0, clicks: 0 });

assert.equal(unescapeHtml('a&#039;u'), "a'u");
assert.throws(() => parseArgs(['--frobnicate']), /Unknown option/);
assert.throws(() => parseArgs(['--term']), /needs a value/);

// The audit runs with the service key, so nothing in it may write to Supabase.
const source = fs.readFileSync(path.join(__dirname, '../audio/audit-clips.js'), 'utf8');
assert.doesNotMatch(source, /\.(?:insert|upsert|update|delete|upload|remove|move|copy|rpc)\(/);

console.log('✅ Clip audit scoring and grouping');
